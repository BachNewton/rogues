/** The full-screen map: rooms, corridors and pieces, panned and zoomed by every input. */
import { type CellId, connections, type Option } from "@rogues/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGame } from "../game/store.ts";
import { isModal } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { EnemyPeek } from "./Card.tsx";
import {
  type Bounds,
  CELL_H,
  CELL_W,
  cellCenter,
  cellPos,
  fitZoom,
  focusOn,
  panBy,
  worldBounds,
  zoomAt,
} from "./geometry.ts";
import { RoguePeekView, roguePeekData } from "./RoguePeek.tsx";
import { choiceTargets, Room, type RoomPiece, roomData } from "./Room.tsx";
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

export function MapView() {
  const scene = useScene();
  const { state } = scene;
  const world = useWorld();
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
  const dropping = useUi((s) => s.dragging?.zone === "play");
  const ref = useRef<HTMLDivElement>(null);
  // The rogue's or enemy's token under the pointer, and where it is on screen.
  const [peek, setPeek] = useState<{ piece: RoomPiece; at: DOMRect } | null>(null);
  // It's placed by where the token was, so it goes when the map moves under it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: clears on any camera change
  useEffect(() => setPeek(null), [camera]);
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

  // Fit the map on first show.
  useEffect(() => {
    if (camera || viewport.width === 0) return;
    const rogue = state.rogues.find((r) => r.id === state.activeRogue);
    const focus = rogue?.location
      ? cellCenter(rogue.location)
      : { x: world.width / 2, y: world.height / 2 };
    useUi.getState().setCamera(focusOn(focus, fitZoom(world, viewport)));
  }, [camera, viewport, world, state.activeRogue, state.rogues]);

  // Follow the active rogue when the turn changes.
  const activeRogue = state.activeRogue;
  useEffect(() => {
    const ui = useUi.getState();
    const rogue = useGame.getState().state.rogues.find((r) => r.id === activeRogue);
    if (!ui.camera || !rogue?.location) return;
    ui.setCamera(focusOn(cellCenter(rogue.location), ui.camera.zoom));
    ui.setCursor({ zone: "map", cell: rogue.location }, ui.cursorVisible);
  }, [activeRogue]);

  const links = useMemo(() => corridors(connections(state)), [state]);
  const targets = useMemo(() => choiceTargets(state), [state]);

  if (!camera) return <div className="r-map" ref={ref} />;

  const transform = `translate(${viewport.width / 2 - camera.x * camera.zoom}px, ${viewport.height / 2 - camera.y * camera.zoom}px) scale(${camera.zoom})`;

  const onPointerDown = (e: React.PointerEvent) => {
    setPeek(null);
    useUi.getState().setDevice(e.pointerType === "touch" ? "touch" : "mouse");
    drag.current.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current.start = { x: e.clientX, y: e.clientY };
    drag.current.moved = false;
    drag.current.pinch = null;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const prev = d.pointers.get(e.pointerId);
    if (!prev) return;
    const ui = useUi.getState();
    if (!ui.camera) return;
    d.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (d.pointers.size === 2) {
      const [a, b] = [...d.pointers.values()] as [
        { x: number; y: number },
        { x: number; y: number },
      ];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (d.pinch !== null && dist > 0) {
        const rect = ref.current?.getBoundingClientRect();
        const mid = {
          x: (a.x + b.x) / 2 - (rect?.left ?? 0),
          y: (a.y + b.y) / 2 - (rect?.top ?? 0),
        };
        ui.setCamera(zoomAt(ui.camera, dist / d.pinch, mid, ui.viewport, world));
      }
      d.pinch = dist;
      d.moved = true;
      return;
    }
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (!d.moved) {
      const start = d.start ?? prev;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return;
      d.moved = true;
      // Capture only once it's a drag, so plain clicks still reach the rooms.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    ref.current?.setAttribute("data-dragging", "true");
    ui.setCamera(panBy(ui.camera, dx, dy, world));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    drag.current.pointers.delete(e.pointerId);
    if (drag.current.pointers.size < 2) drag.current.pinch = null;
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
    const ui = useUi.getState();
    if (!ui.camera) return;
    const rect = ref.current?.getBoundingClientRect();
    const point = { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
    ui.setCamera(zoomAt(ui.camera, Math.exp(-e.deltaY * 0.0015), point, ui.viewport, world));
  };

  const openCell = (cell: CellId) => {
    const answer = targets.cells.get(cell);
    if (answer) {
      useGame.getState().choose(answer);
      return;
    }
    const ui = useUi.getState();
    ui.setCursor({ zone: "map", cell }, ui.cursorVisible);
    // While a window, test or choice waits, a room has no menu: the panel is answered first.
    if (isModal(useGame.getState().state)) return;
    // Clicking the room whose menu is open closes it again.
    if (ui.menu?.kind === "cell" && ui.menu.cell === cell) ui.closeMenu();
    else ui.openMenu({ kind: "cell", cell });
  };
  /** Answers a choice by clicking the enemy or rogue it picks. */
  const answerPiece = (option: Option) => useGame.getState().choose(option);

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
      <div className="r-world" style={{ width: world.width, height: world.height, transform }}>
        {links.map((l) => (
          <div
            key={l.key}
            className="r-link"
            style={{ left: l.x, top: l.y, width: l.w, height: l.h }}
          />
        ))}
        {state.locations.map((l) => {
          const p = cellPos(l.cell);
          return (
            <Room
              key={l.cell}
              room={roomData(scene, l.cell)}
              style={{ left: p.x, top: p.y, width: CELL_W, height: CELL_H }}
              onClick={() => openCell(l.cell)}
              onAnswer={answerPiece}
              onPeek={setPeek}
            />
          );
        })}
      </div>
      {peek?.piece.enemy && (
        <EnemyPeek
          enemy={peek.piece.enemy}
          count={peek.piece.count}
          at={peek.at}
          viewport={viewport}
        />
      )}
      {peek?.piece.rogue && (
        <RoguePeekView
          peek={roguePeekData(scene, peek.piece.rogue)}
          at={peek.at}
          viewport={viewport}
        />
      )}
    </div>
  );
}
