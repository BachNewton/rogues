/** The roll's bar: what fills it, in which order, and where it stops. */
import type { TestTerm } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { barEnd, barParts, rollNumbers, withWeighed } from "./roll.ts";

const dexterity: TestTerm = { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" };
const skillful: TestTerm = { kind: "boost", label: "Skillful", value: 3 };
const rescue: TestTerm = {
  kind: "boost",
  label: "All According to Plan",
  value: 2,
  afterRoll: true,
};

const waiting = (terms: TestTerm[], target = 8) =>
  rollNumbers(1, { target, terms, total: 2, chance: 0.72, result: null });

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
    const less = (value: number): TestTerm => ({ kind: "round", label: "Round bonus", value });
    expect(barParts([dexterity, less(0)], null)).toHaveLength(1);
    expect(barParts([dexterity, less(-1)], null)).toEqual([
      { kind: "mine", amount: 1, label: "+1" },
    ]);
    expect(barParts([dexterity, less(-3)], null)).toEqual([]);
  });

  it("shows how far the dice can take it: from their least to their most past what is brought", () => {
    expect(waiting([dexterity, skillful]).bar.reach).toEqual({ from: 7, to: 17 });
  });

  it("shows what is weighed on the end of the fill, the dice's reach starting from there before the roll", () => {
    const { bar, words, weighed } = withWeighed(waiting([dexterity]), 3, "72% now, 97% with this");
    expect(bar.ghost).toMatchObject({ kind: "mine", amount: 3, label: "+3" });
    expect(bar.reach).toEqual({ from: 7, to: 17 });
    expect(bar.parts).toHaveLength(1);
    expect({ words, weighed }).toEqual({ words: "72% now, 97% with this", weighed: true });
    expect(withWeighed(waiting([dexterity]), 0, "").bar.ghost).toBeNull();
  });
});
