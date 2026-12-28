/** The throw: the dice end where they lie, with what they rolled facing up, and never jump on the way. */
import { describe, expect, it } from "vitest";
import { by, dot, pose, SIDES } from "./diceThrow.ts";

const DIE = 46;
const FROM = { x: 150, y: 170 };
const VALUES = [1, 2, 3, 4, 5, 6];

describe("a die's throw", () => {
  it("ends in its place, flat, with its number up", () => {
    for (const value of VALUES) {
      for (const n of [0, 1]) {
        const p = pose(value, n, 1, DIE, FROM);
        expect([p.x, p.y, p.h, p.size]).toEqual([0, 0, 0, DIE]);
        const up = SIDES.find(([, normal]) => by(p.turn, normal)[2] > 0.999);
        expect(up?.[0]).toBe(value);
      }
    }
  });

  it("has opposite sides that add up to seven", () => {
    for (const [value, normal] of SIDES) {
      const facing = SIDES.find(([, other]) => dot(other, normal) === -1);
      expect(value + (facing?.[0] ?? 0)).toBe(7);
    }
  });

  it("moves smoothly: never far from one frame to the next, and hardly at all at the end", () => {
    const frame = 1 / 60;
    for (const n of [0, 1]) {
      // Once it is out of the hand.
      for (let t = 0.2; t < 1; t += frame) {
        const [a, b] = [pose(5, n, t, DIE, FROM), pose(5, n, Math.min(1, t + frame), DIE, FROM)];
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(DIE / 3);
        expect(Math.abs(b.size - a.size)).toBeLessThan(3);
      }
      const last = pose(5, n, 1 - frame, DIE, FROM);
      expect(Math.hypot(last.x, last.y)).toBeLessThan(0.1);
    }
  });
});
