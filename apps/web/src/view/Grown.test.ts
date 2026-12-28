/** How a card's neighbours make room as it grows into the full card. */
import { describe, expect, it } from "vitest";
import { pushes, stands } from "./Grown.tsx";

const WIDTH = 98;
const FULL = 200;
/** A hand of `n` cards between the actions and the plate, `step` apart. */
const hand = (n: number, step: number, first = 352) =>
  Array.from({ length: n }, (_, i) => first + i * step);
const within = { left: 340, right: 1022 };

/** Where each card is once they have moved. */
function moved(lefts: number[], at: number) {
  const from = stands(lefts, at, WIDTH, within);
  const by = pushes(lefts, at, WIDTH, from, within);
  return { from, by, now: lefts.map((left, i) => left + (by[i] ?? 0)) };
}

describe("a grown card's neighbours", () => {
  it("leave every cost in sight, whichever card grows and however many there are", () => {
    for (const [n, step] of [
      [2, 118],
      [5, 118],
      [8, 81],
      [11, 52],
      [14, 40],
    ] as const) {
      for (let at = 0; at < n; at++) {
        const { from, now } = moved(hand(n, step), at);
        for (let i = 0; i < n; i++) {
          if (i === at) continue;
          const x = now[i] ?? 0;
          // Its cost is on its top left corner: clear of the card that covers it, and of the one it follows.
          const next = i === at - 1 ? from : (now[i + 1] ?? Number.POSITIVE_INFINITY);
          expect(next - x, `${n} cards, ${at} grown, card ${i}`).toBeGreaterThanOrEqual(18);
          if (i > at) expect(x).toBeGreaterThanOrEqual(from + FULL);
        }
      }
    }
  });

  it("move away from it, never towards it, and it stays where it is", () => {
    const { by } = moved(hand(8, 81), 3);
    expect(by[3]).toBe(0);
    expect(by.slice(0, 3).every((x) => x <= 0)).toBe(true);
    expect(by.slice(4).every((x) => x >= 0)).toBe(true);
  });

  it("leave it over the card it grew from", () => {
    for (let at = 0; at < 11; at++) {
      const lefts = hand(11, 52);
      const { from } = moved(lefts, at);
      const middle = (lefts[at] ?? 0) + WIDTH / 2;
      expect(middle).toBeGreaterThan(from);
      expect(middle).toBeLessThan(from + FULL);
    }
  });

  it("stay between the actions and the plate", () => {
    for (let at = 0; at < 11; at++) {
      const { now } = moved(hand(11, 52), at);
      expect(Math.min(...now)).toBeGreaterThanOrEqual(within.left);
      expect(Math.max(...now) + WIDTH).toBeLessThanOrEqual(within.right);
    }
  });
});
