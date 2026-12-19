import { describe, expect, it } from "vitest";
import { evaluate, newTest } from "./engine/skillTest.ts";
import { Game } from "./game.ts";
import {
  endTurn,
  inHand,
  locks,
  newGame,
  optionIds,
  passWindows,
  pending,
  rogue,
} from "./testing.ts";
import { HIDDEN_CARD, viewFor } from "./view.ts";

describe("setup", () => {
  it("deals 30-card decks, opening hands and gear, then refreshes into round 1", () => {
    const game = newGame();
    for (const id of ["spider", "lydia"]) {
      const r = rogue(game, id);
      expect(r.deck.length + r.hand.length).toBe(30);
      // 5 opening cards + the round 1 refresh draw; 5 gear + 1.
      expect(r.hand).toHaveLength(6);
      expect(r.gear).toBe(6);
      expect(r.location).toBe("B1");
    }
    expect(game.state.round).toBe(1);
    expect(game.state.activeRogue).toBe("spider");
    expect(pending(game).kind).toBe("action");
  });

  it("builds the Jailbreak map with locks scaled to two rogues", () => {
    const game = newGame();
    expect(locks(game, "B1")).toBe(4); // Cell Block A, 2P
    expect(locks(game, "D2")).toBe(4); // Cell Block Gate, 2P
    expect(locks(game, "A4")).toBe(4); // Escape, 2P
    expect(locks(game, "B4")).toBe(2); // Front Office back, 1P
    expect(locks(game, "A1")).toBe(2); // Prison Cell back, 1P
    expect(locks(game, "E4")).toBe(0); // Barracks back
    expect(locks(game, "B2")).toBe(0); // passage back
    const b2 = game.state.locations.find((l) => l.cell === "B2");
    expect(b2?.revealed).toBe(false);
    expect(game.state.encounterDeck).toHaveLength(23);
    expect(game.state.setAside.map((u) => game.state.cards[u]?.defId)).toEqual(["varick"]);
  });

  it("is deterministic for a seed and differs between seeds", () => {
    const a = new Game({ seed: 7, rogues: ["spider", "lydia"] });
    const b = new Game({ seed: 7, rogues: ["spider", "lydia"] });
    const c = new Game({ seed: 8, rogues: ["spider", "lydia"] });
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.snapshot()).not.toEqual(c.snapshot());
  });
});

describe("skill tests and basic actions", () => {
  it("picks a lock: 2d6 + Dexterity meeting the location's Defense", () => {
    const game = newGame();
    game.debug({ op: "forceDice", values: [3, 3] }); // 6 + Dex 2 = 8 vs Defense 8: meets it
    game.choose("spider", "pickLock:B1");
    expect(locks(game, "B1")).toBe(3);
    expect(rogue(game, "spider").actionsLeft).toBe(3);

    game.debug({ op: "forceDice", values: [2, 3] }); // 7 < 8
    game.choose("spider", "pickLock:B1");
    expect(locks(game, "B1")).toBe(3);
  });

  it("fails on double 1s and succeeds on double 6s whatever the total", () => {
    const game = newGame();
    const spider = rogue(game, "spider");
    const test = newTest(game.state, spider, { stat: "might", target: 30, label: "test" });
    test.dice = [6, 6];
    expect(evaluate(game.state, spider, test).success).toBe(true);
    test.target = 2;
    test.dice = [1, 1];
    expect(evaluate(game.state, spider, test).success).toBe(false);
  });

  it("can't move through locks; moving reveals and triggers the location", () => {
    const game = newGame();
    expect(optionIds(game, "spider").some((id) => id.startsWith("move:"))).toBe(false);
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    expect(optionIds(game, "spider")).toContain("move:B2");
    expect(optionIds(game, "spider")).not.toContain("move:A1"); // Prison Cell is locked

    game.debug({ op: "forceDice", values: [1, 2] }); // Trapped Hallway: 3 + Agi 1 < 8
    game.choose("spider", "move:B2");
    const b2 = game.state.locations.find((l) => l.cell === "B2");
    expect(b2?.revealed).toBe(true);
    expect(b2?.front).toBe("trapped-hallway");
    expect(game.state.alarm).toBe(1);
    expect(b2?.disabled).toContain("onEnter");
  });

  it("scraps a card for 2 gear and draws as an action", () => {
    const game = newGame();
    const shiv = inHand(game, "spider", "shiv");
    game.choose("spider", `scrap:${shiv}`);
    expect(rogue(game, "spider").gear).toBe(8);
    game.choose("spider", "draw");
    expect(rogue(game, "spider").hand).toHaveLength(6);
    expect(rogue(game, "spider").actionsLeft).toBe(2);
  });

  it("ends the turn after four actions and passes to the next rogue", () => {
    const game = newGame();
    for (let i = 0; i < 4; i++) game.choose("spider", "draw");
    expect(game.state.activeRogue).toBe("lydia");
  });

  it("puts items into play and uses their charges", () => {
    const game = newGame();
    game.choose("spider", `play:${inHand(game, "spider", "lockpicks")}`);
    const lockpicks = rogue(game, "spider").inPlay[0];
    expect(lockpicks?.usesLeft).toBe(4);
    expect(rogue(game, "spider").gear).toBe(4);
    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + Dex 2 + 2 = 8
    game.choose("spider", `ability:${lockpicks?.uid}:pick`);
    expect(optionIds(game)).toEqual(["choice:A1", "choice:B1", "choice:C1"]);
    game.choose("spider", "choice:B1");
    expect(locks(game, "B1")).toBe(3);
    expect(lockpicks?.usesLeft).toBe(3);
  });
});

describe("rogue abilities", () => {
  it("Spider: the first event each round costs 1 less", () => {
    const game = newGame();
    game.choose("spider", `play:${inHand(game, "spider", "hidden-cache")}`); // costs 0
    expect(rogue(game, "spider").gear).toBe(10);
    game.choose("spider", `play:${inHand(game, "spider", "smash-in-the-door")}`); // full 4
    game.choose("spider", "choice:A1");
    expect(rogue(game, "spider").gear).toBe(6);
    expect(locks(game, "A1")).toBe(0);
  });

  it("Lydia: removing the last lock lets her move there for free", () => {
    const game = newGame();
    endTurn(game);
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "setLocks", cell: "A1", locks: 1 });
    game.debug({ op: "forceDice", values: [4, 4] }); // 8 + Dex 3 = 11 vs 10
    game.choose("lydia", "pickLock:A1");
    expect(pending(game).kind).toBe("choice");
    game.choose("lydia", "choice:yes");
    const lydia = rogue(game, "lydia");
    expect(lydia.location).toBe("A1");
    expect(lydia.actionsLeft).toBe(3);
    expect(game.state.locations.find((l) => l.cell === "A1")?.front).toBe("barlos-cell");
  });
});

describe("reaction windows", () => {
  it("Skillful: played before the roll for +3", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    game.debug({ op: "forceDice", values: [1, 3] }); // 4 + 2 + 3 = 9
    game.choose("spider", "pickLock:B1");
    expect(pending(game).kind).toBe("window");
    game.choose("spider", `play:${inHand(game, "spider", "skillful")}`);
    expect(locks(game, "B1")).toBe(3);
    expect(rogue(game, "spider").gear).toBe(6); // Spider's discount: 1 - 1
  });

  it("passing a window resolves the test without the card", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    game.debug({ op: "forceDice", values: [1, 3] }); // 4 + 2 = 6
    game.choose("spider", "pickLock:B1");
    passWindows(game);
    expect(locks(game, "B1")).toBe(4);
  });

  it("Sleight of Hand: turns a rolled 1 into a 6", () => {
    const game = newGame();
    endTurn(game);
    game.debug({ op: "giveCard", rogue: "lydia", defId: "sleight-of-hand" });
    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + 3 = 6, then 8 + 3 = 11
    game.choose("lydia", "pickLock:B1");
    game.choose("lydia", `play:${inHand(game, "lydia", "sleight-of-hand")}`);
    expect(locks(game, "B1")).toBe(3);
  });

  it("All According to Plan: another rogue at the location saves a failing test", () => {
    const game = newGame();
    endTurn(game);
    game.debug({ op: "giveCard", rogue: "spider", defId: "all-according-to-plan" });
    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + 3 = 7, +2 = 9
    game.choose("lydia", "pickLock:B1");
    expect(pending(game).players).toEqual(["spider"]);
    game.choose("spider", `play:${inHand(game, "spider", "all-according-to-plan")}`);
    expect(locks(game, "B1")).toBe(3);
  });

  it("Dodge: prevents an enemy's damage", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    // The guard attacks Spider (no reaction), then Lydia.
    expect(pending(game).players).toEqual(["lydia"]);
    game.choose("lydia", `play:${inHand(game, "lydia", "dodge")}`);
    expect(rogue(game, "spider").health).toBe(7);
    expect(rogue(game, "lydia").health).toBe(6);
  });

  it("Not Today: cancels an encounter card and draws another", () => {
    const game = newGame({
      encounters: ["heightened-security", "raise-the-alarm", "heightened-security"],
    });
    game.debug({ op: "giveCard", rogue: "spider", defId: "not-today" });
    endTurn(game);
    endTurn(game);
    expect(pending(game).trigger?.kind).toBe("encounterDrawn");
    game.debug({ op: "forceDice", values: [6, 6] }); // Raise the Alarm, drawn next, passes
    game.choose("spider", `play:${inHand(game, "spider", "not-today")}`);
    passWindows(game);
    // Alarm rose by 1 for the round only; Lydia's Heightened Security added 2 locks to B1.
    expect(game.state.alarm).toBe(1);
    expect(locks(game, "B1")).toBe(6);
    expect(game.state.round).toBe(2);
  });
});

describe("enemies and the threat phase", () => {
  it("enemies attack every rogue they see; the alarm rises; each rogue draws an encounter", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    expect(rogue(game, "spider").health).toBe(7);
    expect(rogue(game, "lydia").health).toBe(5);
    expect(game.state.alarm).toBe(1);
    expect(locks(game, "B1")).toBe(8); // two Heightened Security on the nearest locked location
    expect(game.state.round).toBe(2);
  });

  it("hidden rogues are ignored, until the next round starts", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    game.debug({ op: "forceDice", values: [3, 3] }); // 6 + Agi 2 = 8 vs Awareness 8
    game.choose("lydia", "hide");
    expect(rogue(game, "lydia").hidden).toBe(true);
    endTurn(game);
    expect(rogue(game, "lydia").health).toBe(6);
    expect(rogue(game, "spider").health).toBe(7);
    expect(rogue(game, "lydia").hidden).toBe(false);
  });

  it("enemies move from an adjacent location into a rogue's", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    endTurn(game);
    endTurn(game);
    expect(game.state.enemies[0]?.location).toBe("B1");
    expect(rogue(game, "spider").health).toBe(7);
  });

  it("Varick hunts from afar, retaliates, and pins rogues at his location", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "E4" });
    endTurn(game);
    endTurn(game);
    expect(game.state.enemies[0]?.location).toBe("D4");

    game.debug({ op: "spawnEnemy", defId: "imperial-official", cell: "C1" });
    const varick = game.state.enemies[0];
    if (!varick) throw new Error("no Varick");
    varick.location = "B1";
    game.debug({ op: "setAlarm", value: 1 });
    expect(optionIds(game, "spider").some((id) => id.startsWith("pickLock:"))).toBe(false);
    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + Might 3 < 8
    game.choose("spider", `attack:${varick.uid}`);
    expect(rogue(game, "spider").health).toBe(6); // Retaliate: 2 damage
  });

  it("defeats enemies and counts human kills", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" });
    const official = game.state.enemies[0];
    game.debug({ op: "forceDice", values: [4, 4] }); // 8 + 3 vs 6
    game.choose("spider", `attack:${official?.uid}`);
    expect(game.state.enemies).toHaveLength(0);
    expect(game.state.humansKilled).toBe(1);
  });

  it("Chokehold can spare the enemy it defeats", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "forceDice", values: [4, 4] }); // 8 + 3 + 2 = 13 vs 8; 2 damage
    game.choose("spider", `play:${inHand(game, "spider", "chokehold")}`);
    expect(pending(game).message).toMatch(/Spare/);
    game.choose("spider", "choice:yes");
    expect(game.state.enemies).toHaveLength(0);
    expect(game.state.humansKilled).toBe(0);
  });
});

describe("locations", () => {
  it("Front Office brings Varick in when revealed", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C4" });
    game.debug({ op: "setLocks", cell: "B4", locks: 0 });
    game.choose("spider", "move:B4");
    expect(game.state.enemies.map((e) => e.defId)).toEqual(["varick"]);
    expect(game.state.setAside).toHaveLength(0);
    expect(optionIds(game, "spider").some((id) => id.startsWith("move:"))).toBe(false);
  });

  it("Sudden Portcullis locks the rogue in", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    game.choose("spider", "move:C4");
    expect(locks(game, "C4")).toBe(2);
  });

  it("Barracks calls up two guards when none are in play", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    game.debug({ op: "reveal", cell: "D4" });
    game.choose("spider", "move:E4");
    expect(game.state.enemies.map((e) => e.defId)).toEqual(["imperial-guard", "imperial-guard"]);
    expect(game.state.enemies.every((e) => e.location === "E4")).toBe(true);
  });
});

describe("the end of the game", () => {
  it("ends when every rogue has escaped, and scores the objectives", () => {
    const game = newGame();
    for (const id of ["spider", "lydia"]) game.debug({ op: "placeRogue", rogue: id, cell: "B4" });
    game.debug({ op: "reveal", cell: "B4" });
    game.debug({ op: "setLocks", cell: "B4", locks: 0 });
    game.debug({ op: "setLocks", cell: "A4", locks: 0 });
    game.choose("spider", "move:A4");
    expect(rogue(game, "spider").status).toBe("escaped");
    expect(game.state.activeRogue).toBe("lydia");
    game.choose("lydia", "move:A4");
    expect(game.over).toBe(true);
    expect(game.state.pending).toBeNull();
    expect(game.state.result?.escaped).toEqual(["spider", "lydia"]);
    expect(game.state.result?.xp).toBe(6); // escape 2 + all escape 2 + Value of Life 2
  });

  it("ends when every rogue has died", () => {
    const game = newGame();
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.debug({ op: "setHealth", rogue: "lydia", value: 1 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    expect(game.over).toBe(true);
    expect(game.state.result?.dead).toEqual(["spider", "lydia"]);
  });

  it("an empty deck deals 1 damage per draw", () => {
    const game = newGame();
    rogue(game, "spider").deck = [];
    game.debug({ op: "setAlarm", value: 0 });
    game.choose("spider", "draw");
    expect(rogue(game, "spider").health).toBe(7);
  });
});

describe("replay and views", () => {
  it("replaying the commands rebuilds the same game", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "forceDice", values: [3, 3] });
    game.choose("spider", "pickLock:B1");
    game.choose("spider", "draw");
    endTurn(game);
    game.choose("lydia", "draw");
    endTurn(game);
    const replayed = Game.replay(game.setup, game.commands);
    expect(replayed.snapshot()).toEqual(game.snapshot());
  });

  it("player views hide deck contents, the seed and unrevealed locations", () => {
    const game = newGame();
    const view = viewFor(game.state, "spider");
    expect(view.rng).toBe(0);
    expect(view.rogues[0]?.deck.every((uid) => uid === HIDDEN_CARD)).toBe(true);
    expect(view.encounterDeck.every((uid) => uid === HIDDEN_CARD)).toBe(true);
    expect(view.locations.find((l) => l.cell === "A1")?.front).toBe("");
    expect(view.rogues[0]?.hand).toEqual(game.state.rogues[0]?.hand);
  });
});
