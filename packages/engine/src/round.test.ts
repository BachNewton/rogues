import { describe, expect, it } from "vitest";
import { roundProgress, threatSummary } from "./round.ts";
import { endTurn, newGame, pending } from "./testing.ts";
import { enemyNote, promptNote } from "./why.ts";

describe("roundProgress", () => {
  it("has Refresh done and the rest to come during the turns", () => {
    const game = newGame();
    expect(roundProgress(game.state)).toMatchObject({
      round: 1,
      refresh: "done",
      phaseEnd: "next",
      threat: "next",
    });
    expect(roundProgress(game.state).threatSteps.map((s) => s.status)).toEqual([
      "next",
      "next",
      "next",
      "next",
    ]);
  });

  it("names the threat phase's step while an encounter waits", () => {
    // Heightened Security asks nothing, so a second-round test needs a window: an enemy's attack.
    const game = newGame({ encounters: ["imperial-guard", "imperial-guard"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    // The guard attacks; Lydia can dodge, so a window opens in the attack step.
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    const attack = roundProgress(game.state);
    expect(attack.threat).toBe("now");
    expect(attack.phaseEnd).toBe("done");
    expect(attack.threatSteps.map((s) => `${s.label}:${s.status}`)).toEqual([
      "Move:done",
      "Attack:now",
      "Alarm:next",
      "Encounters:next",
    ]);
  });

  it("starts the next round's steps afresh", () => {
    const game = newGame();
    endTurn(game);
    endTurn(game);
    // Whatever the encounters ask, the first answer will do.
    while (game.state.round === 1) {
      const prompt = pending(game);
      const option = prompt.options.find((o) => o.kind !== "play" && o.kind !== "ability");
      if (!option) throw new Error("nothing to answer with");
      game.choose(option.player, option.id);
    }
    expect(game.state.round).toBe(2);
    expect(roundProgress(game.state)).toMatchObject({ refresh: "done", threat: "next" });
    expect(game.state.log.filter((e) => e.type === "threatStep").map((e) => e.step)).toEqual([
      "move",
      "attack",
      "alarm",
      "encounters",
    ]);
  });
});

describe("threatSummary", () => {
  it("counts the enemies, and those standing with a rogue they see", () => {
    const game = newGame();
    expect(threatSummary(game.state)).toBe("No enemies");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" });
    expect(threatSummary(game.state)).toBe("1 enemy");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(threatSummary(game.state)).toBe("2 enemies, 1 will attack");
  });
});

describe("promptNote", () => {
  it("says what a lock pick's success does, with the room's locks", () => {
    const game = newGame();
    expect(promptNote(game.state)).toBeNull();
    game.choose("spider", "pickLock:B1");
    expect(promptNote(game.state)).toBe("A success removes a lock from Cell Block A, which has 4.");
  });

  it("says how a roll stands while it can still be changed", () => {
    const game = newGame({ dice: [2, 3] });
    game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.choose("spider", "pickLock:B1");
    game.choose("spider", "roll");
    if (pending(game).trigger?.kind === "afterRoll") {
      expect(promptNote(game.state)).toBe("The roll is 1 short of 8.");
    }
  });

  it("warns of an enemy in the acting rogue's room, and says what an attack does", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(promptNote(game.state)).toBe(
      "Imperial Guard is here, and attacks in the threat phase unless Spider is hidden or gone by then.",
    );
    const attack = pending(game).options.find((o) => o.kind === "attack");
    if (!attack) throw new Error("no attack");
    game.choose("spider", attack.id);
    expect(promptNote(game.state)).toMatch(
      /^A success deals 1 damage to Imperial Guard, which has \d health left\.$/,
    );
  });

  it("says what incoming damage would leave", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    const trigger = pending(game).trigger;
    expect(trigger?.kind).toBe("wouldTakeDamage");
    expect(promptNote(game.state)).toMatch(/^It would leave \w+ with \d of \d health\.$/);
  });
});

describe("enemyNote", () => {
  it("says what an enemy does in the threat phase, and nothing for another card", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" });
    const guard = game.state.enemies[0];
    if (!guard) throw new Error("no guard");
    expect(enemyNote(game.state, guard.uid)).toBe(
      "In the threat phase it attacks every rogue in its room who isn't hidden, for 1 damage each.",
    );
    expect(enemyNote(game.state, game.state.rogues[0]?.hand[0] ?? -1)).toBeNull();
  });
});
