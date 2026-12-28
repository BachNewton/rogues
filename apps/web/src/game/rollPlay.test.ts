/** How a roll is told: dice first, then their sum, each bonus in turn, and the outcome last. */
import { describe, expect, it } from "vitest";
import { ROLL_MS, rollAt, rolled, rollTimes, UNROLLED } from "./rollPlay.ts";

describe("a roll as it is told", () => {
  it("says nothing about the dice until they have landed and been seen", () => {
    const { landed, summed } = rollTimes(2);
    expect(rollAt(2, -1)).toEqual(UNROLLED);
    expect(rollAt(2, landed - 1)).toEqual({ ...UNROLLED, thrown: true });
    expect(rollAt(2, summed - 1)).toEqual({ ...UNROLLED, thrown: true, landed: true });
    expect(summed - landed).toBe(ROLL_MS.see);
  });

  it("adds each bonus after the one before, and the outcome comes last", () => {
    for (const n of [0, 1, 3, 7]) {
      const { summed, added, outcome } = rollTimes(n);
      const marks = [summed, ...added, outcome];
      expect(marks).toEqual([...marks].sort((a, b) => a - b));
      expect(new Set(marks).size).toBe(n + 2);
      added.forEach((at, i) => {
        expect(rollAt(n, at).added).toBe(i + 1);
        expect(rollAt(n, at).settled).toBe(false);
      });
      expect(rollAt(n, outcome)).toEqual(rolled(n));
    }
  });

  it("never waits longer for many bonuses than it allows them all", () => {
    const least = rollTimes(0).outcome;
    expect(rollTimes(7).outcome - least).toBeCloseTo(ROLL_MS.adds);
    expect(rollTimes(20).outcome - least).toBeCloseTo(ROLL_MS.adds);
    expect(rollTimes(2).outcome - least).toBeCloseTo(2 * ROLL_MS.add);
  });
});
