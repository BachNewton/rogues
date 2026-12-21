/**
 * The map's free area: the part of the screen the HUD leaves clear, under the
 * round strip, left of the "now" column and above the band. The map is centred
 * there, and what opens over the map (a room's menu, a token's hover card)
 * keeps inside it where it can.
 *
 * The HUD's regions have fixed places, set in the stylesheets, so this asks
 * the page where they are rather than repeating their sizes. With no page (a
 * test), or before the HUD is drawn, the free area is the whole viewport.
 */
import type { Area, Bounds } from "../view/geometry.ts";

function rectOf(selector: string): DOMRect | null {
  if (typeof document === "undefined") return null;
  return document.querySelector?.(selector)?.getBoundingClientRect() ?? null;
}

export function freeArea(viewport: Bounds): Area {
  const map = rectOf(".r-map");
  const ox = map?.left ?? 0;
  const oy = map?.top ?? 0;
  const strip = rectOf(".r-strip");
  const side = rectOf(".r-side");
  const band = rectOf(".r-band");
  // A region counts only where the desktop layout puts it: along the top, at the right, along the bottom.
  const top = strip && strip.bottom - oy < viewport.height / 2 ? strip.bottom - oy : 0;
  const right = side && side.left - ox > viewport.width / 2 ? side.left - ox : viewport.width;
  const bottom = band && band.top - oy > viewport.height / 2 ? band.top - oy : viewport.height;
  return { x: 0, y: top, width: Math.max(0, right), height: Math.max(0, bottom - top) };
}
