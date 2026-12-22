/** Which attack is on screen, for marking the enemy attacking and the rogue it attacks. */
import { describe, expect, it } from "vitest";
import { endTurn, newGame, pending } from "../../../../packages/engine/src/testing.ts";
import { attackOn } from "./attack.ts";
import { moments } from "./moments.ts";

describe("the attack on screen", () => {
  it("is the one in the step shown, with the damage it did", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.record = true;
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const enemy = game.state.enemies[0]?.uid;
    endTurn(game);
    endTurn(game);
    const attacks = moments(game).filter((m) => m.events.some((e) => e.type === "enemyAttacked"));
    expect(attacks.map((m) => attackOn(m.state, m.events))).toEqual([
      { enemy, rogue: "spider", amount: 1 },
      { enemy, rogue: "lydia", amount: 1 },
    ]);
  });

  it("is the one a window on its damage answers, while the window waits", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const enemy = game.state.enemies[0]?.uid;
    endTurn(game);
    game.choose("lydia", "endTurn");
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(attackOn(game.state, null)).toEqual({ enemy, rogue: "lydia", amount: 1 });
    game.choose("lydia", "pass:lydia");
    expect(attackOn(game.state, null)).toBeNull();
  });

  it("is none on a turn", () => {
    expect(attackOn(newGame().state, null)).toBeNull();
  });
});
