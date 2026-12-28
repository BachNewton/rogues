/** The roll's bar: what fills it, in which order, and where it stops. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { TestTerm } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { barEnd, barParts, placeParts, rollNumbers, withWeighed } from "./roll.ts";

const dexterity: TestTerm = { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" };
const skillful: TestTerm = { kind: "boost", label: "Skillful", value: 3 };
const rescue: TestTerm = {
  kind: "boost",
  label: "All According to Plan",
  value: 2,
  afterRoll: true,
};

const waiting = (terms: TestTerm[], target = 8) =>
  rollNumbers(1, {
    target,
    terms,
    total: terms.reduce((sum, t) => sum + t.value, 0),
    chance: 0.72,
    result: null,
  });

describe("the roll's bar", () => {
  it("has its scale from the target alone, with room for a good roll past the mark", () => {
    expect(barEnd(8)).toBe(18);
    expect(waiting([dexterity, skillful]).bar.end).toBe(waiting([dexterity]).bar.end);
    expect(barEnd(16)).toBe(20);
  });

  it("is filled with each thing the rogue brings, then the dice, then what came after them", () => {
    expect(barParts([dexterity, skillful, rescue], [2, 2])).toEqual([
      { kind: "mine", amount: 2, label: "+2" },
      { kind: "mine", amount: 3, label: "+3" },
      { kind: "dice", amount: 4, label: "4" },
      { kind: "mine", amount: 2, label: "+2" },
    ]);
  });

  it("adds nothing for a zero, and is shortened by what takes away", () => {
    const less = (value: number): TestTerm => ({ kind: "round", label: "Masterstroke", value });
    expect(barParts([dexterity, less(0)], null)).toHaveLength(1);
    expect(barParts([dexterity, less(-1)], null)).toEqual([
      { kind: "mine", amount: 1, label: "+1" },
    ]);
    expect(barParts([dexterity, less(-3)], null)).toEqual([]);
  });

  it("shows what is weighed on the end of the fill, and in words", () => {
    const { bar, words, weighed } = withWeighed(waiting([dexterity]), 3, "97% with Skillful");
    expect(bar.ghost).toMatchObject({ kind: "mine", amount: 3, label: "+3" });
    expect(bar.parts).toHaveLength(1);
    expect({ words, weighed }).toEqual({ words: "97% with Skillful", weighed: true });
    expect(withWeighed(waiting([dexterity]), 0, "").bar.ghost).toBeNull();
  });
});

describe("the numbers on the bar's stretches", () => {
  const boost = (value: number): TestTerm => ({ kind: "boost", label: "Good Luck Charm", value });
  const place = (values: number[], target = 8) =>
    placeParts(waiting(values.map(boost), target).bar, target);

  it("are in the middle of them, and of their longer side where the mark would cross", () => {
    expect(place([2, 3]).map((p) => p.x * 18)).toEqual([1, 3.5]);
    // From 6 to 9 with the mark at 8, and from 2 to 14, whose middle is the mark's.
    expect((place([6, 3]).at(-1)?.x ?? 0) * 18).toBeCloseTo(7, 0);
    expect((place([2, 12]).at(-1)?.x ?? 0) * 18).toBeGreaterThan(10);
  });

  /** The bar's width in a window this tall: the "now" box's, less its padding and its edge. */
  function barWidth(height: number): number {
    const css = readFileSync(join(import.meta.dirname, "../styles/base/app.css"), "utf8");
    const [, beside] = /--r-now-w: calc\((\d+)px \+ var\(--r-card-max\)\)/.exec(css) ?? [];
    const [, least, share, most] =
      /--r-card-max: round\(nearest, clamp\((\d+)px, ([\d.]+)vh, (\d+)px\), 2px\)/.exec(css) ?? [];
    const wide = Math.min(Math.max(Number(least), (Number(share) * height) / 100), Number(most));
    const card = Math.round(wide / 2) * 2;
    return Number(beside) + card - 2 * 12 - 2 * 1;
  }

  it.each([720, 768, 1080])("fit on a single point, in a window %i pixels tall", (height) => {
    // As drawn: "+1", and half the mark's line with its edge.
    const NUMBER = 14.1;
    const LINE = 2.5;
    const AIR = 1.5;
    const width = barWidth(height);
    expect(width).toBeGreaterThan(300);
    // Every target in the game, with four +1s after anything else brought.
    for (let target = 6; target <= 14; target++) {
      const mark = (target / barEnd(target)) * width;
      for (let before = 0; before <= 14; before++) {
        for (const p of place([...(before ? [before] : []), 1, 1, 1, 1], target)) {
          const [left, right] = [p.x * width - NUMBER / 2, p.x * width + NUMBER / 2];
          expect(left - p.from * width).toBeGreaterThanOrEqual(AIR);
          expect(p.to * width - right).toBeGreaterThanOrEqual(AIR);
          if (p.amount > 1) continue;
          expect(Math.max(left - mark, mark - right)).toBeGreaterThanOrEqual(LINE + AIR);
        }
      }
    }
  });

  it("are left out for what is past the end of the scale", () => {
    const placed = placeParts(waiting([boost(17), boost(3), boost(2)]).bar, 8);
    expect(placed.map((p) => [p.from, p.to])).toEqual([
      [0, 17 / 18],
      [17 / 18, 1],
    ]);
  });
});
