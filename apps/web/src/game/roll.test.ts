/** A roll's numbers as the box counts them out: the dice, then each thing added. */
import type { TestTerm } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { rollNumbers, scaleEnd, termName, totalSoFar } from "./roll.ts";

const dexterity: TestTerm = { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" };
const rescue: TestTerm = {
  kind: "boost",
  label: "All According to Plan",
  value: 2,
  afterRoll: true,
};
const skillful: TestTerm = { kind: "boost", label: "Skillful", value: 3 };

const numbers = (terms: TestTerm[], dice: [number, number] | null, target = 8) => {
  const total = terms.reduce((sum, t) => sum + t.value, dice ? dice[0] + dice[1] : 0);
  const success = total >= target;
  const result = dice && { dice, total, target, success, margin: total - target, roundBonuses: [] };
  return rollNumbers(1, { target, terms, total, chance: 0.72, result });
};

describe("a roll's numbers", () => {
  it("are counted out from the dice, one thing added at a time, to the engine's total", () => {
    const roll = numbers([dexterity, skillful], [2, 3]);
    expect([0, 1, 2].map((added) => totalSoFar(roll, added))).toEqual([5, 7, 10]);
    expect(roll.success).toBe(true);
  });

  it("have what came after the dice last, wherever the engine lists it", () => {
    expect(numbers([rescue, dexterity], [2, 2]).terms).toEqual([dexterity, rescue]);
  });

  it("have no outcome before the dice, and a key of their own once they are thrown", () => {
    const before = numbers([dexterity], null);
    expect(before.success).toBeNull();
    expect(numbers([dexterity], [2, 3]).rollKey).not.toBe(before.rollKey);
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
