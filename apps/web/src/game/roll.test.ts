/** A roll's numbers as the box counts them out: the dice, then each thing added. */
import type { TestTerm } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { rollNumbers, scaleEnd, termName } from "./roll.ts";

const dexterity: TestTerm = { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" };
const skillful: TestTerm = { kind: "boost", label: "Skillful", value: 3 };

describe("a roll's numbers", () => {
  const status = { target: 8, terms: [dexterity, skillful], total: 10, chance: 0.72 };

  it("are the engine's, with the outcome once there are dice", () => {
    const result = { total: 10, target: 8, success: true, margin: 2, standingBonuses: [] };
    const totals = [5, 7, 10];
    expect(rollNumbers({ ...status, totals, result: { ...result, dice: [2, 3] } })).toMatchObject({
      terms: [dexterity, skillful],
      totals,
      dice: [2, 3],
      success: true,
    });
  });

  it("have no outcome before the dice", () => {
    const { dice, success } = rollNumbers({ ...status, totals: [0, 2, 5], result: null });
    expect([dice, success]).toEqual([null, null]);
  });
});

describe("the scale a roll fills", () => {
  it("is the same for most rolls, with room past the mark, and never stops short of the total", () => {
    expect(scaleEnd({ target: 8, total: 13 })).toBe(18);
    expect(scaleEnd({ target: 16, total: 0 })).toBe(20);
    expect(scaleEnd({ target: 8, total: 26 })).toBe(26);
  });
});

describe("what is added", () => {
  it("is named, with the card that lends a stat", () => {
    expect(termName(dexterity)).toBe("Dexterity");
    expect(termName({ ...dexterity, label: "Might", lentBy: "Crowbar" })).toBe("Might (Crowbar)");
  });
});
