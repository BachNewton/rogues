/** The full-screen map: rooms, corridors and pieces, panned and zoomed by every input. */
import {
  type CellId,
  connections,
  defenseAt,
  type GameState,
  getCardDef,
  getRogueDef,
  type Option,
} from "@rogues/engine";
import { useEffect, useMemo, useRef } from "react";
import { location, shownSide } from "../game/describe.ts";
import { activeCells } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { isModal } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { Glyph } from "./Glyph.tsx";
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

const DRAG_THRESHOLD = 6;

/** A choice's answers by what they pick on the map, so clicking that thing answers. */
function choiceTargets(state: GameState) {
  const prompt = state.pending;
  const options = prompt?.kind === "choice" ? prompt.options : [];
  const cells = new Map<CellId, Option>();
  const enemies = new Map<number, Option>();
  const rogues = new Map<string, Option>();
  for (const o of options) {
    if (o.cell !== undefined) cells.set(o.cell, o);
    if (o.enemy !== undefined) enemies.set(o.enemy, o);
    if (o.rogue !== undefined) rogues.set(o.rogue, o);
  }
  return { cells, enemies, rogues, options };
}

/** The room where what's being resolved happens: the test's room, or the rogue the window is about. */
function spotCell(state: GameState): CellId | null {
  const trigger = state.pending?.trigger;
  if (trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll") return trigger.test.cell;
  if (trigger && "rogue" in trigger) {
    return state.rogues.find((r) => r.id === trigger.rogue)?.location ?? null;
  }
  return null;
}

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
  const state = useGame((s) => s.state);
  const world = useWorld();
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
  const menu = useUi((s) => s.menu);
  const menuIndex = useUi((s) => s.menuIndex);
  const cursor = useUi((s) => s.cursor);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const dropping = useUi((s) => s.dragging?.zone === "play");
  const lastResult = useGame((s) => s.lastResult);
  const ref = useRef<HTMLDivElement>(null);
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

  const active = useMemo(() => activeCells(state, state.pending), [state]);
  const links = useMemo(() => corridors(connections(state)), [state]);
  const targets = useMemo(() => choiceTargets(state), [state]);
  const focusedTarget = targets.options[menuIndex];
  const spot =
    spotCell(state) ??
    (state.pending?.kind === "action" && !menu ? (lastResult?.test.cell ?? null) : null);

  if (!camera) return <div className="r-map" ref={ref} />;

  const transform = `translate(${viewport.width / 2 - camera.x * camera.zoom}px, ${viewport.height / 2 - camera.y * camera.zoom}px) scale(${camera.zoom})`;

  const onPointerDown = (e: React.PointerEvent) => {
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
  const answerWith = (option: Option | undefined) => (e: React.MouseEvent) => {
    if (!option) return;
    e.stopPropagation();
    useGame.getState().choose(option);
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
        // Anywhere on the map that isn't a room or a control closes the menu, gaps between rooms included.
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
          const side = shownSide(location(state, l.cell));
          const p = cellPos(l.cell);
          const rogues = state.rogues.filter((r) => r.status === "active" && r.location === l.cell);
          const enemies = state.enemies.filter((e) => e.location === l.cell);
          const here = rogues.some((r) => r.id === state.activeRogue);
          const defense = defenseAt(state, l.cell);
          const target =
            targets.cells.has(l.cell) ||
            rogues.some((r) => targets.rogues.has(r.id)) ||
            enemies.some((e) => targets.enemies.has(e.uid));
          const focused =
            focusedTarget !== undefined &&
            (focusedTarget.cell === l.cell ||
              rogues.some((r) => r.id === focusedTarget.rogue) ||
              enemies.some((e) => e.uid === focusedTarget.enemy));
          return (
            <button
              type="button"
              key={l.cell}
              className="r-room"
              style={{ left: p.x, top: p.y, width: CELL_W, height: CELL_H }}
              data-shown={l.revealed || l.back === null ? "up" : "down"}
              data-active={active.has(l.cell)}
              data-here={here}
              data-cursor={cursorVisible && cursor.zone === "map" && cursor.cell === l.cell}
              data-selected={menu?.kind === "cell" && menu.cell === l.cell}
              data-target={target}
              data-target-focused={focused}
              data-spot={spot === l.cell}
              onClick={() => openCell(l.cell)}
              aria-label={`${side.name}, Defense ${defense}${l.locks ? `, ${l.locks} locks` : ""}`}
            >
              <span className="r-room-name">
                {l.revealed || l.back === null ? side.name : `${side.name} ?`}
              </span>
              <span className="r-room-meta">
                {side.type}
                {l.attachments.length > 0 ? " · shadows" : ""}
              </span>
              {l.locks > 0 && (
                // Keyed by the count, so a change of locks shows where it happens.
                <span key={l.locks} className="r-locks" aria-hidden="true">
                  {Array.from({ length: Math.min(l.locks, 8) }, (_, n) => n).map((i) => (
                    <span key={i} className="r-lock" />
                  ))}
                  {l.locks > 8 && <span className="r-room-meta">+{l.locks - 8}</span>}
                </span>
              )}
              <span className="r-room-pieces">
                {rogues.map((r) => {
                  const def = getRogueDef(r.defId);
                  const answer = targets.rogues.get(r.id);
                  return (
                    // biome-ignore lint/a11y/noStaticElementInteractions: the choice's buttons in the Resolution panel answer it by keyboard
                    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
                    <span
                      key={r.id}
                      className="r-token"
                      data-kind="rogue"
                      data-hidden={r.hidden}
                      data-target={answer !== undefined}
                      data-target-focused={answer !== undefined && answer === focusedTarget}
                      onClick={answerWith(answer)}
                      title={def.name}
                      style={
                        {
                          "--r-k1": `var(--r-class-${def.classes[0]})`,
                          "--r-k2": `var(--r-class-${def.classes[1]})`,
                        } as React.CSSProperties
                      }
                    >
                      {def.name[0]}
                    </span>
                  );
                })}
                {enemies.map((e) => {
                  const answer = targets.enemies.get(e.uid);
                  return (
                    // biome-ignore lint/a11y/noStaticElementInteractions: the choice's buttons in the Resolution panel answer it by keyboard
                    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
                    <span
                      key={e.uid}
                      className="r-token"
                      data-kind="enemy"
                      data-target={answer !== undefined}
                      data-target-focused={answer !== undefined && answer === focusedTarget}
                      onClick={answerWith(answer)}
                      title={getCardDef(e.defId).name}
                    >
                      {getCardDef(e.defId).name[0]}
                    </span>
                  );
                })}
              </span>
              <span className="r-defense" title={`Defense ${defense}`} aria-hidden="true">
                <Glyph name="defense" />
                {defense}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
