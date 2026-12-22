/**
 * Where things that float over the map go: a room's or a card's menu, a
 * rogue's menu, a details card. Each is measured, not told its size, and each
 * keeps inside the map's free area (`ui/freeArea.ts`), so none covers the
 * "now" box, the band or the strip while there is room not to.
 */
import type { Area } from "./geometry.ts";

/** A rectangle on screen. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far everything that floats keeps from the free area's edges. */
const MARGIN = 8;
/** How far a details card keeps from its thing, and a menu from its room. */
const GAP = 10;
const MENU_GAP = 12;
/** The least height a menu is given before it gives up keeping clear of the band. */
const MENU_MIN_H = 220;

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, Math.max(lo, hi)));
}

/**
 * The left edge of something hung from a thing on screen (a rogue's menu, from
 * their frame): level with the thing's, or as much further left as keeps all of
 * it inside the area.
 */
export function hangWithin(left: number, width: number, area: Area): number {
  return clamp(left, area.x + MARGIN, area.x + area.width - MARGIN - width);
}

/**
 * A room's menu: beside the room, on whichever side the area has room, level
 * with its top. A menu taller than the room left for it scrolls.
 */
export function placeBeside(
  room: { left: number; right: number; top: number },
  width: number,
  area: Area,
): { left: number; top: number; maxHeight: number } {
  const bottom = area.y + area.height;
  const after = room.right + MENU_GAP;
  const fits = after + width <= area.x + area.width - MARGIN;
  const top = Math.max(area.y + MARGIN, Math.min(room.top - 10, bottom - MENU_MIN_H));
  return {
    left: hangWithin(fits ? after : room.left - MENU_GAP - width, width, area),
    top,
    maxHeight: Math.max(MENU_MIN_H, bottom - top - MARGIN),
  };
}

/** A card's menu: in the middle of the area, on the band (the stylesheet has its foot). */
export function placeAboveBand(width: number, area: Area): { left: number; maxHeight: number } {
  return {
    left: hangWithin(area.x + area.width / 2 - width / 2, width, area),
    maxHeight: Math.max(MENU_MIN_H, area.height - 2 * MARGIN),
  };
}

/**
 * Where a details card goes: beside its thing, inside the map's free area, so
 * it never covers the "now" box, the band or the strip. A thing in one of
 * those (a card in hand, a frame, the "now" box's card) counts as reaching the
 * free area's edge, so its card stands just outside its region, on the side
 * facing the map. Otherwise it tries the thing's right, left, top and bottom.
 * Each side is tried centred on the thing, then slid clear of each thing in
 * `avoid` (what the game is asking the player to click, an open menu); it takes
 * the first place that covers none of them, failing that the one that covers
 * least.
 */
export function placeDetails(
  anchor: Box,
  size: { width: number; height: number },
  within: Area,
  avoid: readonly Box[] = [],
): { left: number; top: number } {
  const lo = { x: within.x + MARGIN, y: within.y + MARGIN };
  const hi = {
    x: within.x + within.width - MARGIN - size.width,
    y: within.y + within.height - MARGIN - size.height,
  };
  // A thing outside the free area reaches its edge.
  const a: Box = {
    left: Math.min(anchor.left, within.x + within.width),
    right: Math.max(anchor.right, within.x),
    top: Math.min(anchor.top, within.y + within.height),
    bottom: Math.max(anchor.bottom, within.y),
  };
  const cx = (a.left + a.right) / 2 - size.width / 2;
  const cy = (a.top + a.bottom) / 2 - size.height / 2;
  // Along each side: centred on the thing, then clear of each thing to avoid.
  const along = (centre: number, edges: number[], min: number, max: number) =>
    [centre, ...edges].map((v) => clamp(v, min, max));
  const xs = along(
    cx,
    avoid.flatMap((b) => [b.left - GAP - size.width, b.right + GAP]),
    lo.x,
    hi.x,
  );
  const ys = along(
    cy,
    avoid.flatMap((b) => [b.top - GAP - size.height, b.bottom + GAP]),
    lo.y,
    hi.y,
  );
  const right = ys.map((top) => ({ left: a.right + GAP, top }));
  const left = ys.map((top) => ({ left: a.left - GAP - size.width, top }));
  const above = xs.map((left) => ({ left, top: a.top - GAP - size.height }));
  const below = xs.map((left) => ({ left, top: a.bottom + GAP }));
  // A thing in the band, the strip or the "now" column has its card on the side facing the map.
  const sides = (
    anchor.top >= within.y + within.height
      ? [above, right, left, below]
      : anchor.bottom <= within.y
        ? [below, right, left, above]
        : anchor.left >= within.x + within.width
          ? [left, above, below, right]
          : [right, left, above, below]
  ).flat();
  let best: { left: number; top: number } | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const p of sides) {
    // It fits the free area along this side, or it isn't a place at all.
    if (p.left < lo.x - 0.5 || p.left > hi.x + 0.5 || p.top < lo.y - 0.5 || p.top > hi.y + 0.5)
      continue;
    const box = { ...p, right: p.left + size.width, bottom: p.top + size.height };
    const covered = avoid.reduce((sum, b) => sum + overlap(box, b), 0);
    if (covered === 0) return p;
    if (covered < least) [best, least] = [p, covered];
  }
  return best ?? { left: clamp(a.right + GAP, lo.x, hi.x), top: clamp(cy, lo.y, hi.y) };
}
