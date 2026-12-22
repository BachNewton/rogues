/**
 * The full-screen map: rooms, corridors and pieces, panned and zoomed by every
 * input. Where the map sits is the camera controller's (`ui/camera.ts`): it
 * writes the map layer's transform itself, so moving the map renders nothing
 * here, and a room is drawn again only when its own data changes.
 */
import { type CellId, connections, type Option } from "@rogues/engine";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGame } from "../game/store.ts";
import {
  attachMapLayer,
  cameraMoving,
  cameraNow,
  dragCamera,
  onCameraMove,
  pinchCamera,
  placeCamera,
  releaseCamera,
  zoomCamera,
} from "../ui/camera.ts";
import { freeArea } from "../ui/freeArea.ts";
import { isModal } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { EnemyPeek } from "./Card.tsx";
import { type Bounds, CELL_H, CELL_W, cellPos, worldBounds } from "./geometry.ts";
import { arriveFrom } from "./motion.ts";
import { RoguePeekView, roguePeekData } from "./RoguePeek.tsx";
import { choiceTargets, Room, type RoomData, type RoomPiece, roomData } from "./Room.tsx";
import { sameData } from "./sameData.ts";
import { useScene } from "./useScene.ts";

const DRAG_THRESHOLD = 6;

function useWorld(): Bounds {
  const locations = useGame((s) => s.state.locations);
  return useMemo(() => worldBounds(locations.map((l) => l.cell)), [locations]);
}

type Segment = { key: string; x: number; y: number; w: number; h: number };

/** A corridor for each connection: a straight line between room edges, or an elbow when the rooms share no row or column. */
function corridors(links: readonly (readonly [CellId, CellId])[]): Segment[] {
  const out: Segment[] = [];
  for (const [a, b] of links) {
    const key = `${a}-${b}`;
    // Left to right, or top to bottom when they share a column.
    const [p, q] = [cellPos(a), cellPos(b)].sort((u, v) => u.x - v.x || u.y - v.y) as [
      { x: number; y: number },
      { x: number; y: number },
    ];
    if (p.y === q.y) {
      out.push({ key, x: p.x + CELL_W, y: p.y + CELL_H / 2 - 2, w: q.x - p.x - CELL_W, h: 4 });
    } else if (p.x === q.x) {
      out.push({ key, x: p.x + CELL_W / 2 - 2, y: p.y + CELL_H, w: 4, h: q.y - p.y - CELL_H });
    } else {
      // Across from the left room's side to above or below the right room, then into it.
      const y = p.y + CELL_H / 2 - 2;
      const x = q.x + CELL_W / 2 - 2;
      out.push({ key: `${key}-h`, x: p.x + CELL_W, y, w: x + 4 - p.x - CELL_W, h: 4 });
      out.push(
        q.y > p.y
          ? { key: `${key}-v`, x, y, w: 4, h: q.y - y }
          : { key: `${key}-v`, x, y: q.y + CELL_H, w: 4, h: y + 4 - q.y - CELL_H },
      );
    }
  }
  return out;
}

/** The corridors between rooms. Drawn again only when the connections change. */
const Links = memo(
  function Links({ links }: { links: Segment[] }) {
    return links.map((l) => (
      <div
        key={l.key}
        className="r-link"
        style={{ left: l.x, top: l.y, width: l.w, height: l.h }}
      />
    ));
  },
  (a, b) => sameData(a.links, b.links),
);

type Peek = { piece: RoomPiece; at: DOMRect };

/**
 * A room where it sits on the map, in world coordinates. Drawn again only when
 * its own data changes: a change anywhere else in the game, or in the UI,
 * leaves it as it is.
 */
const MapRoom = memo(
  function MapRoom({ room, onPeek }: { room: RoomData; onPeek: (peek: Peek | null) => void }) {
    const p = cellPos(room.cell);
    const cell = room.cell;
    // What the pointer rests on, for the other players: the room, or an enemy in it.
    const peek = useCallback(
      (next: Peek | null) => {
        onPeek(next);
        const enemy = next?.piece.enemy;
        useUi
          .getState()
          .setHover(
            enemy ? { kind: "enemy", cell, defId: enemy.defId } : { kind: "location", cell },
          );
      },
      [onPeek, cell],
    );
    const hover = useCallback(
      (on: boolean) => {
        const ui = useUi.getState();
        if (on) ui.setHover({ kind: "location", cell });
        else if (ui.hover && "cell" in ui.hover && ui.hover.cell === cell) ui.setHover(null);
      },
      [cell],
    );
    return (
      <Room
        room={room}
        style={{ left: p.x, top: p.y, width: CELL_W, height: CELL_H }}
        onClick={() => openCell(room.cell)}
        onAnswer={answer}
        onPeek={peek}
        onHover={hover}
      />
    );
  },
  (a, b) => a.onPeek === b.onPeek && sameData(a.room, b.room),
);

/** A click on a room: answers the choice that picks it, or opens (or closes) its menu. */
function openCell(cell: CellId): void {
  const { state } = useGame.getState();
  const picks = choiceTargets(state).cells.get(cell);
  if (picks) {
    useGame.getState().choose(picks);
    return;
  }
  const ui = useUi.getState();
  ui.setCursor({ zone: "map", cell }, ui.cursorVisible);
  // While a window, test or choice waits, a room has no menu: the panel is answered first.
  if (isModal(state)) return;
  // Clicking the room whose menu is open closes it again.
  if (ui.menu?.kind === "cell" && ui.menu.cell === cell) ui.closeMenu();
  else ui.openMenu({ kind: "cell", cell });
}

/** Answers a choice by clicking the enemy it picks, or takes a room's own action. */
function answer(option: Option): void {
  useGame.getState().choose(option);
}

export function MapView() {
  const scene = useScene();
  const { state } = scene;
  const world = useWorld();
  // Whether the camera has been placed: until then there is no map layer to show.
  const placed = useUi((s) => s.camera !== null);
  const viewport = useUi((s) => s.viewport);
  const dropping = useUi((s) => s.dragging?.zones.includes("play") ?? false);
  const ref = useRef<HTMLDivElement>(null);
  // The rogue's or enemy's token under the pointer, and where it is on screen.
  const [peek, setPeek] = useState<Peek | null>(null);
  // It's placed by where the token was, so it goes when the map moves under it,
  // and a token passing under the pointer while the map moves shows none.
  useEffect(() => onCameraMove(() => setPeek(null)), []);
  const onPeek = useCallback((next: Peek | null) => {
    if (next === null || !cameraMoving()) setPeek(next);
  }, []);
  const drag = useRef<{
    pointers: Map<number, { x: number; y: number }>;
    start: { x: number; y: number } | null;
    moved: boolean;
    pinch: number | null;
  }>({ pointers: new Map(), start: null, moved: false, pinch: null });

  // Track the viewport size.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      useUi.getState().setViewport({ width: el.clientWidth, height: el.clientHeight });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Where the camera starts, for a game not shown before. Nothing else here moves it: it's the player's.
  const setup = useGame((s) => s.game.setup);
  // biome-ignore lint/correctness/useExhaustiveDependencies: for each game shown, once the map has a size
  useLayoutEffect(placeCamera, [setup, viewport]);

  const links = useMemo(() => corridors(connections(state)), [state]);

  // A piece that changed rooms is seen going: its token slides from where it
  // was to where it is. Where each token was is kept in the map's own
  // coordinates, so panning or zooming in between makes nothing slide.
  const places = useRef(new Map<string, { x: number; y: number; w: number; h: number }>());
  // biome-ignore lint/correctness/useExhaustiveDependencies: after every change to the game
  useLayoutEffect(() => {
    const layer = ref.current?.querySelector<HTMLElement>(".r-world");
    const zoom = cameraNow()?.zoom;
    if (!layer || !zoom) return;
    const origin = layer.getBoundingClientRect();
    const now = new Map<string, { x: number; y: number; w: number; h: number }>();
    for (const token of layer.querySelectorAll<HTMLElement>(".r-token[data-piece]")) {
      const key = token.dataset.piece ?? "";
      const at = token.getBoundingClientRect();
      const here = {
        x: (at.left - origin.left) / zoom,
        y: (at.top - origin.top) / zoom,
        w: at.width / zoom,
        h: at.height / zoom,
      };
      now.set(key, here);
      const was = places.current.get(key);
      // Only a move between rooms: a token shuffling along its own row slides nowhere.
      if (!was || Math.hypot(was.x - here.x, was.y - here.y) < CELL_H / 2) continue;
      arriveFrom(
        token,
        new DOMRect(
          origin.left + was.x * zoom,
          origin.top + was.y * zoom,
          was.w * zoom,
          was.h * zoom,
        ),
      );
    }
    places.current = now;
  }, [state, placed]);

  if (!placed) return <div className="r-map" ref={ref} />;

  /** A point on screen, measured from the map's corner. */
  const onMap = (x: number, y: number) => {
    const rect = ref.current?.getBoundingClientRect();
    return { x: x - (rect?.left ?? 0), y: y - (rect?.top ?? 0) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    setPeek(null);
    useUi.getState().setDevice(e.pointerType === "touch" ? "touch" : "mouse");
    const d = drag.current;
    d.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    d.start = { x: e.clientX, y: e.clientY };
    d.moved = false;
    // A second finger starts a pinch, measured from how far apart they are now.
    const [a, b] = [...d.pointers.values()];
    d.pinch = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : null;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const prev = d.pointers.get(e.pointerId);
    if (!prev) return;
    d.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (d.pointers.size === 2) {
      const [a, b] = [...d.pointers.values()] as [
        { x: number; y: number },
        { x: number; y: number },
      ];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (d.pinch !== null && dist > 0) {
        pinchCamera(dist / d.pinch, onMap((a.x + b.x) / 2, (a.y + b.y) / 2));
      }
      d.pinch = dist;
      d.moved = true;
      return;
    }
    if (!d.moved) {
      const start = d.start ?? prev;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return;
      d.moved = true;
      // Capture only once it's a drag, so plain clicks still reach the rooms.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      ref.current?.setAttribute("data-dragging", "true");
    }
    dragCamera(e.clientX - prev.x, e.clientY - prev.y);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    d.pointers.delete(e.pointerId);
    if (d.pointers.size < 2) d.pinch = null;
    if (d.pointers.size > 0) return;
    releaseCamera();
    ref.current?.setAttribute("data-dragging", "false");
  };

  const onClickCapture = (e: React.MouseEvent) => {
    if (drag.current.moved) {
      e.stopPropagation();
      e.preventDefault();
      drag.current.moved = false;
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    zoomCamera(Math.exp(-e.deltaY * 0.0015), onMap(e.clientX, e.clientY));
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pan surface; keyboard and gamepad pan through the global handlers
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backspace closes menus through the global keyboard handler
    <div
      className="r-map"
      ref={ref}
      data-drop={dropping}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
      onWheel={onWheel}
      onClick={(e) => {
        // Anywhere on the map that isn't a room or a control closes the menu, gaps
        // between rooms included.
        if (!(e.target as Element).closest(".r-room, button")) useUi.getState().closeMenu();
      }}
    >
      {/* The camera controller writes this layer's transform; pieces sit in it in world coordinates. */}
      <div
        className="r-world"
        ref={attachMapLayer}
        style={{ width: world.width, height: world.height }}
      >
        <Links links={links} />
        {state.locations.map((l) => (
          <MapRoom key={l.cell} room={roomData(scene, l.cell)} onPeek={onPeek} />
        ))}
      </div>
      {peek?.piece.enemy && (
        <EnemyPeek
          enemy={peek.piece.enemy}
          count={peek.piece.count}
          at={peek.at}
          within={freeArea(viewport)}
        />
      )}
      {peek?.piece.rogue && (
        <RoguePeekView
          peek={roguePeekData(scene, peek.piece.rogue)}
          at={peek.at}
          within={freeArea(viewport)}
          viewport={viewport}
        />
      )}
    </div>
  );
}
