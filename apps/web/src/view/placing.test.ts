import { describe, expect, it } from "vitest";
import { type Box, hangWithin, placeAboveBand, placeBeside, placeDetails } from "./placing.ts";

describe("hangWithin", () => {
  // Under each of four rogues' steps, in a menu's width, at the sizes the HUD has in each window.
  const menu = 342;

  it("hangs a menu from its step's left edge while the free area has room", () => {
    const small = { x: 0, y: 78, width: 880, height: 464 };
    const large = { x: 0, y: 78, width: 1520, height: 784 };
    expect([212, 388].map((left) => hangWithin(left, menu, small))).toEqual([212, 388]);
    expect([464, 720, 976].map((left) => hangWithin(left, menu, large))).toEqual([464, 720, 976]);
  });

  it("moves a menu left where it would reach the now column", () => {
    const small = { x: 0, y: 78, width: 880, height: 464 };
    const large = { x: 0, y: 78, width: 1520, height: 784 };
    for (const left of [563, 738]) expect(hangWithin(left, menu, small)).toBe(880 - 8 - menu);
    expect(hangWithin(1232, menu, large)).toBe(1520 - 8 - menu);
  });

  it("keeps a menu wider than the area at its left edge", () => {
    expect(hangWithin(200, menu, { x: 0, y: 0, width: 300, height: 400 })).toBe(8);
  });
});

describe("a room's or a card's menu", () => {
  // A 1280 × 720 window's free area, and a menu's width.
  const area = { x: 0, y: 80, width: 880, height: 465 };
  const width = 424;

  it("is at the room's right while it fits there, else at its left", () => {
    expect(placeBeside({ left: 60, right: 380, top: 200 }, width, area)).toEqual({
      left: 392,
      top: 190,
      maxHeight: 545 - 190 - 8,
    });
    expect(placeBeside({ left: 500, right: 820, top: 200 }, width, area).left).toBe(64);
  });

  it("keeps inside the free area, whatever the zoom does to the room", () => {
    // A room wider than the area, one off its left, and one under the band.
    const rooms = [
      { left: -200, right: 1080, top: 100 },
      { left: -900, right: -580, top: -400 },
      { left: 300, right: 420, top: 900 },
    ];
    for (const room of rooms) {
      const at = placeBeside(room, width, area);
      expect(at.left).toBeGreaterThanOrEqual(8);
      expect(at.left + width).toBeLessThanOrEqual(872);
      expect(at.top).toBeGreaterThanOrEqual(88);
      expect(at.top + at.maxHeight).toBeLessThanOrEqual(545);
    }
  });

  it("is in the middle, above the band, for a card", () => {
    expect(placeAboveBand(630, area)).toEqual({ left: 125, maxHeight: 449 });
  });
});

describe("placeDetails", () => {
  // A 1280 × 720 window: the strip's foot at 80, the "now" column from 880, the band from 545.
  const within = { x: 0, y: 80, width: 880, height: 465 };
  const card = { width: 190, height: 300 };
  const box = (left: number, top: number, w: number, h: number): Box => ({
    left,
    top,
    right: left + w,
    bottom: top + h,
  });
  const inside = (p: { left: number; top: number }) =>
    p.left >= within.x &&
    p.top >= within.y &&
    p.left + card.width <= within.x + within.width &&
    p.top + card.height <= within.y + within.height;

  it("puts a card in the band's above it, inside the free area", () => {
    const p = placeDetails(box(400, 570, 96, 130), card, within);
    expect(inside(p)).toBe(true);
    expect(p.top + card.height).toBeLessThanOrEqual(545);
    expect(p.left + card.width / 2).toBeCloseTo(448, 0);
  });

  it("puts a frame's under the strip, and the now box's card's left of the column", () => {
    const frame = placeDetails(box(560, 10, 170, 56), card, within);
    expect(frame.top).toBeGreaterThanOrEqual(80);
    const stage = placeDetails(box(893, 233, 84, 117), card, within);
    expect(stage.left + card.width).toBeLessThanOrEqual(880);
    expect(inside(stage)).toBe(true);
  });

  it("puts a room's thing beside it, and never over what the game asks to click", () => {
    const room = box(300, 200, 306, 230);
    expect(placeDetails(room, card, within).left).toBeGreaterThanOrEqual(room.right);
    const target = box(80, 230, 200, 150);
    const p = placeDetails(box(330, 570, 96, 130), card, within, [target]);
    const placed = box(p.left, p.top, card.width, card.height);
    const overlaps =
      placed.left < target.right &&
      placed.right > target.left &&
      placed.top < target.bottom &&
      placed.bottom > target.top;
    expect(overlaps).toBe(false);
    expect(inside(p)).toBe(true);
  });
});
