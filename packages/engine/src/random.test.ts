import { describe, expect, it } from "vitest";
import { nextInt, type RandomState, rollD6 } from "./random.ts";

function rolls(seed: RandomState, count: number): number[] {
  const out: number[] = [];
  let state = seed;
  for (let i = 0; i < count; i++) {
    const [value, next] = rollD6(state);
    out.push(value);
    state = next;
  }
  return out;
}

describe("rollD6", () => {
  it("gives the same rolls for the same seed", () => {
    expect(rolls(42, 50)).toEqual(rolls(42, 50));
  });

  it("gives different rolls for different seeds", () => {
    expect(rolls(1, 50)).not.toEqual(rolls(2, 50));
  });

  it("rolls every face from 1 to 6, roughly evenly", () => {
    const counts = [0, 0, 0, 0, 0, 0];
    for (const value of rolls(7, 60_000)) {
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(6);
      counts[value - 1] = (counts[value - 1] ?? 0) + 1;
    }
    for (const count of counts) {
      expect(count).toBeGreaterThan(9_000);
      expect(count).toBeLessThan(11_000);
    }
  });
});

describe("nextInt", () => {
  it("returns a state that differs from the input", () => {
    const [, next] = nextInt(123, 10);
    expect(next).not.toBe(123);
  });
});
