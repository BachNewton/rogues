/** Where map cells sit in world space, and the camera that views them. */
import type { CellId } from "@rogues/engine";

/** A room: its location card, in the 4:3 shape of the engravings it shows. */
export const CELL_W = 320;
export const CELL_H = 240;
export const PITCH_X = 384;
export const PITCH_Y = 304;
/** Empty world margin around the map, so edge rooms can be panned to the middle. */
export const MARGIN = 120;

export function cellRowCol(cell: CellId): [row: number, col: number] {
  return [cell.charCodeAt(0) - 65, Number(cell.slice(1)) - 1];
}

/** Top-left corner of a cell in world space. */
export function cellPos(cell: CellId): { x: number; y: number } {
  const [row, col] = cellRowCol(cell);
  return { x: MARGIN + col * PITCH_X, y: MARGIN + row * PITCH_Y };
}

export function cellCenter(cell: CellId): { x: number; y: number } {
  const p = cellPos(cell);
  return { x: p.x + CELL_W / 2, y: p.y + CELL_H / 2 };
}

/** A side of a room, which a corridor leaves it by. */
export type Side = "up" | "down" | "left" | "right";

/**
 * The side of room `from` that the corridor to the connected room `to` leaves
 * by, as `corridors` in `MapView.tsx` draws it: straight across or along when
 * they share a row or column; otherwise an elbow, which leaves the room on the
 * left by its side and the room on the right by its top or bottom.
 */
export function sideToward(from: CellId, to: CellId): Side {
  const [r1, c1] = cellRowCol(from);
  const [r2, c2] = cellRowCol(to);
  if (r1 === r2) return c2 > c1 ? "right" : "left";
  if (c1 === c2 || c2 < c1) return r2 > r1 ? "down" : "up";
  return "right";
}

export interface Bounds {
  width: number;
  height: number;
}

export function worldBounds(cells: CellId[]): Bounds {
  let rows = 0;
  let cols = 0;
  for (const cell of cells) {
    const [r, c] = cellRowCol(cell);
    rows = Math.max(rows, r + 1);
    cols = Math.max(cols, c + 1);
  }
  return {
    width: MARGIN * 2 + (cols - 1) * PITCH_X + CELL_W,
    height: MARGIN * 2 + (rows - 1) * PITCH_Y + CELL_H,
  };
}

/** The camera: the world point at the centre of the screen, and the zoom. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.35;
/**
 * Close enough that, on a 1920×1080 screen, one room fills the map's free
 * area (under the round strip, left of the "now" column and above the band)
 * with no HUD over it.
 */
export const MAX_ZOOM = 4;

export function clampCamera(camera: Camera, world: Bounds): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom));
  return {
    zoom,
    x: Math.min(world.width, Math.max(0, camera.x)),
    y: Math.min(world.height, Math.max(0, camera.y)),
  };
}

/** Pans by a distance in screen pixels. */
export function panBy(camera: Camera, dx: number, dy: number, world: Bounds): Camera {
  return clampCamera(
    { ...camera, x: camera.x - dx / camera.zoom, y: camera.y - dy / camera.zoom },
    world,
  );
}

/** Zooms by a factor, keeping the world point under a screen point fixed. */
export function zoomAt(
  camera: Camera,
  factor: number,
  screen: { x: number; y: number },
  viewport: Bounds,
  world: Bounds,
): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor));
  const wx = camera.x + (screen.x - viewport.width / 2) / camera.zoom;
  const wy = camera.y + (screen.y - viewport.height / 2) / camera.zoom;
  return clampCamera(
    {
      zoom,
      x: wx - (screen.x - viewport.width / 2) / zoom,
      y: wy - (screen.y - viewport.height / 2) / zoom,
    },
    world,
  );
}

/** Screen position of a world point. */
export function toScreen(camera: Camera, viewport: Bounds, p: { x: number; y: number }) {
  return {
    x: (p.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (p.y - camera.y) * camera.zoom + viewport.height / 2,
  };
}

/** A part of the screen, measured from the map's corner. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The middle of an area of the screen. */
export function areaCentre(area: Area): { x: number; y: number } {
  return { x: area.x + area.width / 2, y: area.y + area.height / 2 };
}

/**
 * The left edge of something hung from a thing on screen (a rogue's menu, from
 * their frame): level with the thing's, or as much further left as keeps all of
 * it inside the area, clear of the area's edges by `margin`.
 */
export function hangWithin(left: number, width: number, area: Area, margin = 8): number {
  const most = area.x + area.width - margin - width;
  return Math.max(area.x + margin, Math.min(left, most));
}

/**
 * The zoom a game opens at: one room, with half of the room above it and half
 * of the room below in view, the corridors between included. It follows the
 * free area's height, so every screen opens on that much of the map; a free
 * area too narrow for a room and its corridors on either side is fitted by its
 * width instead.
 */
export function openingZoom(free: Area): number {
  const z = Math.min(free.height / (2 * PITCH_Y), free.width / PITCH_X);
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

/**
 * A camera that shows a world point in the middle of the free area: the part
 * of the screen the HUD leaves clear, which is not the middle of the screen.
 */
export function focusOn(
  p: { x: number; y: number },
  zoom: number,
  viewport: Bounds,
  free: Area,
): Camera {
  const centre = areaCentre(free);
  return {
    x: p.x - (centre.x - viewport.width / 2) / zoom,
    y: p.y - (centre.y - viewport.height / 2) / zoom,
    zoom,
  };
}

/** The nearest cell from `from` in a direction, for keyboard and gamepad cursors. */
export function cellInDirection(
  cells: CellId[],
  from: CellId,
  dir: "up" | "down" | "left" | "right",
): CellId {
  const [fr, fc] = cellRowCol(from);
  let best: CellId = from;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const cell of cells) {
    if (cell === from) continue;
    const [r, c] = cellRowCol(cell);
    const dr = r - fr;
    const dc = c - fc;
    const along = dir === "up" ? -dr : dir === "down" ? dr : dir === "left" ? -dc : dc;
    const across = dir === "up" || dir === "down" ? Math.abs(dc) : Math.abs(dr);
    if (along <= 0) continue;
    const score = along + across * 2;
    if (score < bestScore) {
      best = cell;
      bestScore = score;
    }
  }
  return best;
}
