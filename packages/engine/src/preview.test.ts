import { describe, expect, it } from "vitest";
import { previewOption, successChance } from "./preview.ts";
import { newGame, pending } from "./testing.ts";

describe("successChance", () => {
  it("counts double 1s as failure and double 6s as success", () => {
    expect(successChance(100, 2)).toBeCloseTo(35 / 36);
    expect(successChance(-100, 30)).toBeCloseTo(1 / 36);
  });

  it("matches 2d6 odds in between", () => {
    // 2d6 >= 7: 21 of 36 outcomes.
    expect(successChance(0, 7)).toBeCloseTo(21 / 36);
  });
});

describe("previewOption", () => {
  it("previews a lock pick against the location's Defense", () => {
    const game = newGame();
    const option = pending(game).options.find((o) => o.id === "pickLock:B1");
    if (!option) throw new Error("no pickLock option");
    const p = previewOption(game.state, option);
    expect(p).toMatchObject({ stat: "dexterity", target: 8, modifier: 2 });
    expect(p?.chance).toBeCloseTo(successChance(2, 8));
  });

  it("returns null for options that roll nothing", () => {
    const game = newGame();
    const option = pending(game).options.find((o) => o.id === "draw");
    if (!option) throw new Error("no draw option");
    expect(previewOption(game.state, option)).toBeNull();
  });
});
