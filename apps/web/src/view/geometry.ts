/** Where map cells sit in world space, and the camera that views them. */
import type { CellId } from "@rogues/engine";

export const CELL_W = 280;
export const CELL_H = 210;
export const PITCH_X = 344;
export const PITCH_Y = 274;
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
 * Close enough that, on a 1920×1080 screen, one room fills the map's clear
 * area (between the side panels and above the hand) with no HUD over it.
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

/** A zoom that fits the whole map in the viewport, with room for the HUD. */
export function fitZoom(world: Bounds, viewport: Bounds): number {
  const z = Math.min(viewport.width / world.width, (viewport.height * 0.8) / world.height);
  return Math.min(1, Math.max(0.7, z));
}

/** Screen pixels the bottom HUD covers; the camera aims this much above centre so the focus isn't hidden. */
export const HUD_BIAS = 110;

/** A camera that shows a world point in the open part of the screen. */
export function focusOn(p: { x: number; y: number }, zoom: number): Camera {
  return { x: p.x, y: p.y + HUD_BIAS / zoom, zoom };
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
