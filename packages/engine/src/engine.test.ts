import { describe, expect, it } from "vitest";
import { actionStops } from "./actionStops.ts";
import { backOut, heldCosts } from "./backOut.ts";
import { type CardState, cardStates } from "./cardStates.ts";
import { rogueActions } from "./engine/actions.ts";
import { discardFromDeck, raiseAlarm } from "./engine/effects.ts";
import { enemyHealth } from "./engine/enemies.ts";
import { runSync } from "./engine/prompt.ts";
import { evaluate, newTest } from "./engine/skillTest.ts";
import {
  connections,
  defOf,
  isUnseen,
  locationDefense,
  neighbours,
  playerDefOf,
  rogueDef,
} from "./engine/state.ts";
import {
  cardsIn,
  deckOf,
  discardOf,
  ENCOUNTER_DECK,
  ENCOUNTER_DISCARD,
  handOf,
  inPlayOf,
  moveCard,
  topOf,
  zoneOf,
} from "./engine/zones.ts";
import { Game } from "./game.ts";
import { cardKeywords } from "./keywords.ts";
import { deckContents, deckCount, discardCount, discardPile } from "./piles.ts";
import { injuriesOf, nextRogue, turnState } from "./preview.ts";
import { parseReplay, rebuildGame, toReplay } from "./replay.ts";
import { enemyForecast, enemyKeywords, heldEnemies } from "./sight.ts";
import {
  checkMoves,
  endTurn,
  inHand,
  locks,
  misplacedCard,
  newGame,
  onlyAnswer,
  optionIds,
  passWindows,
  pending,
  rogue,
  roll,
} from "./testing.ts";
import type { GameEvent, LocationState } from "./types.ts";
import { HIDDEN_CARD, seesMove, viewFor } from "./view.ts";
import { cantMoveTo, rogueNotes, roomNotes, turnLeft } from "./why.ts";

/** The def ids of this many guards. */
const guardIds = (count: number) => Array.from({ length: count }, () => "imperial-guard");
/** The def ids of the cards set aside. */
const setAsideIds = (game: Game) => game.state.setAside.map((u) => game.state.cards[u]?.defId);

describe("setup", () => {
  it("deals 30-card decks, opening hands and gear, and starts round 1 with no Refresh", () => {
    const game = newGame();
    for (const id of ["spider", "lydia"]) {
      const r = rogue(game, id);
      expect(r.deck.length + r.hand.length).toBe(30);
      // Round 1 has no Refresh: no draw, no gear.
      expect(r.hand).toHaveLength(5);
      expect(r.gear).toBe(5);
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
    expect(locks(game, "B4")).toBe(4); // Front Office back, 2P
    expect(locks(game, "A1")).toBe(2); // Prison Cell back, 1P
    expect(locks(game, "E4")).toBe(0); // Barracks back
    expect(locks(game, "B2")).toBe(0); // passage back
    const b2 = game.state.locations.find((l) => l.cell === "B2");
    expect(b2?.revealed).toBe(false);
    expect(game.state.encounterDeck).toHaveLength(23);
    // Varick, a guard for each of the two Patrol Routes, and two for the Barracks, and Barlo.
    expect(setAsideIds(game)).toEqual(["varick", ...guardIds(4), "barlo"]);
  });

  it("is deterministic for a seed and differs between seeds", () => {
    const a = new Game({ seed: 7, rogues: ["spider", "lydia"] });
    const b = new Game({ seed: 7, rogues: ["spider", "lydia"] });
    const c = new Game({ seed: 8, rogues: ["spider", "lydia"] });
    expect(a.snapshot()).toEqual(b.snapshot());
    expect(a.snapshot()).not.toEqual(c.snapshot());
  });

  it("sets up Zara and Falo with their decks, health and the map scaled to two rogues", () => {
    const game = newGame({ rogues: ["zara", "falo"] });
    const classCounts = (id: string) => {
      const r = rogue(game, id);
      const counts: Record<string, number> = {};
      for (const uid of [...r.deck, ...r.hand]) {
        expect(game.state.cards[uid]?.owner).toBe(id);
        const cardClass = playerDefOf(game.state, uid).cardClass;
        counts[cardClass] = (counts[cardClass] ?? 0) + 1;
      }
      return counts;
    };
    expect(classCounts("zara")).toEqual({ brute: 10, burglar: 10, neutral: 10 });
    expect(classCounts("falo")).toEqual({ grifter: 10, mastermind: 10, neutral: 10 });
    for (const [id, health] of [
      ["zara", 7],
      ["falo", 6],
    ] as const) {
      const r = rogue(game, id);
      expect(r.health).toBe(health);
      expect(r.maxHealth).toBe(health);
      expect(r.hand).toHaveLength(5);
      expect(r.gear).toBe(5);
      expect(r.location).toBe("B1");
    }
    expect(locks(game, "B1")).toBe(4);
    expect(locks(game, "A4")).toBe(4);
    expect(game.state.startingRogues).toBe(2);
    expect(game.state.activeRogue).toBe("zara");
    expect(pending(game)).toMatchObject({ kind: "action", players: ["zara"] });
  });

  it("scales the map's locks to one, three or four rogues", () => {
    const all = ["spider", "lydia", "zara", "falo"];
    for (const n of [1, 3, 4]) {
      const game = newGame({ rogues: all.slice(0, n) });
      expect(game.state.startingRogues).toBe(n);
      expect(locks(game, "B1")).toBe(2 * n); // Cell Block A, 2P
      expect(locks(game, "D2")).toBe(2 * n); // Cell Block Gate, 2P
      expect(locks(game, "A4")).toBe(2 * n); // Escape, 2P
      expect(locks(game, "B4")).toBe(2 * n); // Front Office back, 2P
    }
  });

  it("offers the turns in seat order with three rogues", () => {
    const game = newGame({ rogues: ["falo", "zara", "spider"] });
    expect(game.state.activeRogue).toBe("falo");
    endTurn(game);
    expect(game.state.activeRogue).toBe("zara");
    endTurn(game);
    expect(game.state.activeRogue).toBe("spider");
  });

  it("refuses a game with no rogue, with more than four, or with a rogue in it twice", () => {
    expect(() => new Game({ seed: 1, rogues: [] })).toThrow(/at least one rogue/);
    expect(
      () => new Game({ seed: 1, rogues: ["spider", "lydia", "zara", "falo", "grav"] }),
    ).toThrow(/at most 4/);
    expect(() => new Game({ seed: 1, rogues: ["spider", "lydia", "spider"] })).toThrow(/twice/);
    expect(() => new Game({ seed: 1, rogues: ["barlo"] })).toThrow();
  });
});

describe("map connections", () => {
  it("connects each Jailbreak cell only to the hallway on its right", () => {
    const game = newGame();
    expect(neighbours(game.state, "B1")).toEqual(["B2"]);
    expect(neighbours(game.state, "A1")).toEqual(["A2"]);
    expect(neighbours(game.state, "C1")).toEqual(["C2"]);
    expect(neighbours(game.state, "B2").sort()).toEqual(["A2", "B1", "C2"]);
  });

  it("lists every connection once, between two cells that hold locations", () => {
    const game = newGame();
    const cells = new Set(game.state.locations.map((l) => l.cell));
    const pairs = connections(game.state).map(([a, b]) => [a, b].sort().join("-"));
    expect(new Set(pairs).size).toBe(pairs.length);
    for (const [a, b] of connections(game.state)) {
      expect(cells.has(a) && cells.has(b) && a !== b).toBe(true);
    }
  });

  it("offers no move or lock pick from B1 to the cells beside it, only to B2", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    const ids = optionIds(game, "spider");
    expect(ids).toContain("move:B2");
    for (const cell of ["A1", "C1"]) {
      expect(locks(game, cell)).toBeGreaterThan(0);
      expect(ids).not.toContain(`move:${cell}`);
      expect(ids).not.toContain(`pickLock:${cell}`);
    }
    game.debug({ op: "setLocks", cell: "B2", locks: 1 });
    expect(optionIds(game, "spider")).toContain("pickLock:B2");
    game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    game.debug({ op: "setLocks", cell: "C1", locks: 0 });
    game.debug({ op: "setLocks", cell: "B2", locks: 0 });
    const unlocked = optionIds(game, "spider").filter((id) => id.startsWith("move:"));
    expect(unlocked).toEqual(["move:B2"]);
  });

  it("doesn't count an enemy in A1 as nearby for hiding in B1", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    expect(optionIds(game, "spider")).not.toContain("sneak");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    expect(optionIds(game, "spider")).toContain("sneak");
  });
});

describe("skill tests and basic actions", () => {
  it("picks a lock: 2d6 + Dexterity meeting the location's Defense", () => {
    const game = newGame();
    game.debug({ op: "forceDice", values: [3, 3] }); // 6 + Dex 2 = 8 vs Defense 8: meets it
    game.choose("spider", "pickLock:B1");
    roll(game);
    expect(locks(game, "B1")).toBe(3);
    expect(rogue(game, "spider").actionsLeft).toBe(3);

    game.debug({ op: "forceDice", values: [2, 3] }); // 7 < 8
    game.choose("spider", "pickLock:B1");
    roll(game);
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
    game.debug({ op: "setLocks", cell: "B2", locks: 1 });
    expect(optionIds(game, "spider")).not.toContain("move:B2");
    game.debug({ op: "setLocks", cell: "B2", locks: 0 });
    expect(optionIds(game, "spider")).toContain("move:B2");

    game.debug({ op: "forceDice", values: [1, 2] }); // Trapped Hallway: 3 + Agi 1 < 8
    game.choose("spider", "move:B2");
    roll(game);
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
    expect(rogue(game, "spider").gear).toBe(7);
    game.choose("spider", "draw");
    expect(rogue(game, "spider").hand).toHaveLength(5);
    expect(rogue(game, "spider").actionsLeft).toBe(2);
  });

  it("leaves the turn to its rogue to end, with nothing else left once four actions are spent", () => {
    const game = newGame();
    for (let i = 0; i < 4; i++) game.choose("spider", "draw");
    expect(game.state.activeRogue).toBe("spider");
    expect(optionIds(game)).toEqual(["endTurn"]);
    game.choose("spider", "endTurn");
    expect(game.state.activeRogue).toBe("lydia");
  });

  it("puts items into play and uses their charges", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    game.choose("spider", `play:${inHand(game, "spider", "lockpicks")}`);
    const lockpicks = rogue(game, "spider").inPlay[0];
    expect(lockpicks?.usesLeft).toBe(4);
    expect(rogue(game, "spider").gear).toBe(3);
    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + Dex 2 + 2 = 8
    game.choose("spider", `ability:${lockpicks?.uid}:pick`);
    expect(optionIds(game)).toEqual(["choice:B1", "choice:B2"]);
    game.choose("spider", "choice:B1");
    roll(game);
    expect(locks(game, "B1")).toBe(3);
    expect(lockpicks?.usesLeft).toBe(3);
  });
});

describe("rogue abilities", () => {
  it("Spider: the first event each round costs 1 less", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    game.choose("spider", `play:${inHand(game, "spider", "hidden-cache")}`); // costs 0
    expect(rogue(game, "spider").gear).toBe(9);
    game.choose("spider", `play:${inHand(game, "spider", "smash-in-the-door")}`); // full 4
    game.choose("spider", "choice:B2");
    expect(rogue(game, "spider").gear).toBe(5);
    expect(locks(game, "B2")).toBe(0);
  });

  describe("Lydia: removing a location's last lock makes her next move that turn free", () => {
    /** Lydia first, in A2 (Empty Hall) with no locks, beside A1 with this many. */
    function besideA1(count: number): Game {
      const game = newGame({ rogues: ["lydia", "spider"] });
      game.debug({ op: "placeRogue", rogue: "lydia", cell: "A2" });
      game.debug({ op: "reveal", cell: "A1" });
      game.debug({ op: "setLocks", cell: "B1", locks: 0 });
      game.debug({ op: "setLocks", cell: "A1", locks: count });
      return game;
    }
    function picks(game: Game): void {
      game.debug({ op: "forceDice", values: [4, 4] }); // 8 + Dex 3 = 11 vs 10
      game.choose("lydia", "pickLock:A1");
      roll(game);
    }
    const moveCosts = (game: Game) =>
      Object.fromEntries(
        pending(game).options.flatMap((o) => (o.kind === "move" ? [[o.cell, o.actionCost]] : [])),
      );
    const freeMoves = (game: Game) =>
      game.state.log.flatMap((e) => (e.type === "freeMove" ? [[e.rogue, e.waiting]] : []));

    it("asks nothing, and frees a move anywhere she can go, once", () => {
      const game = besideA1(1);
      expect(moveCosts(game)).toEqual({ B2: 1 });
      picks(game);
      expect(pending(game).kind).toBe("action");
      expect(rogue(game, "lydia").freeMove).toBe(true);
      expect(moveCosts(game)).toEqual({ A1: 0, B2: 0 });
      game.choose("lydia", "move:A1");
      expect(rogue(game, "lydia")).toMatchObject({
        location: "A1",
        actionsLeft: 3,
        freeMove: false,
      });
      expect(moveCosts(game)).toEqual({ A2: 1 });
      expect(freeMoves(game)).toEqual([
        ["lydia", true],
        ["lydia", false],
      ]);
    });

    it("needs the last lock, and her", () => {
      const game = besideA1(2);
      picks(game);
      expect(rogue(game, "lydia").freeMove).toBe(false);
      picks(game);
      expect(rogue(game, "lydia").freeMove).toBe(true);

      const spider = newGame();
      spider.debug({ op: "setLocks", cell: "B1", locks: 1 });
      spider.debug({ op: "forceDice", values: [6, 6] });
      spider.choose("spider", "pickLock:B1");
      roll(spider);
      expect(locks(spider, "B1")).toBe(0);
      expect(freeMoves(spider)).toEqual([]);
    });

    it("comes from a card that removes locks too, and is there with no actions left", () => {
      const game = besideA1(2);
      game.debug({ op: "giveCard", rogue: "lydia", defId: "smash-in-the-door" });
      for (let i = 0; i < 3; i++) game.choose("lydia", "draw");
      game.choose("lydia", `play:${inHand(game, "lydia", "smash-in-the-door")}`);
      onlyAnswer(game);
      expect(rogue(game, "lydia").actionsLeft).toBe(0);
      expect(moveCosts(game)).toEqual({ A1: 0, B2: 0 });
      game.choose("lydia", "move:A1");
      expect(moveCosts(game)).toEqual({});
    });

    it("frees one move, however many locations she opens before it", () => {
      const game = besideA1(1);
      game.debug({ op: "setLocks", cell: "B2", locks: 1 });
      picks(game);
      game.debug({ op: "forceDice", values: [6, 6] });
      game.choose("lydia", "pickLock:B2");
      roll(game);
      expect(freeMoves(game)).toEqual([["lydia", true]]);
      game.choose("lydia", "move:A1");
      expect(moveCosts(game)).toEqual({ A2: 1 });
    });

    it("costs nothing with a Sprained Ankle either", () => {
      const game = besideA1(1);
      game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
      expect(moveCosts(game)).toEqual({ B2: 2 });
      picks(game);
      expect(moveCosts(game)).toEqual({ A1: 0, B2: 0 });
      game.choose("lydia", "move:A1");
      expect(moveCosts(game)).toEqual({ A2: 2 });
    });

    it("is used up by the next move, a card's included", () => {
      const game = besideA1(1);
      game.debug({ op: "giveCard", rogue: "lydia", defId: "quick" });
      picks(game);
      game.choose("lydia", `play:${inHand(game, "lydia", "quick")}`);
      game.choose("lydia", "choice:A1");
      expect(rogue(game, "lydia")).toMatchObject({ actionsLeft: 3, freeMove: false });
      expect(moveCosts(game)).toEqual({ A2: 1 });
    });

    it("ends with the turn", () => {
      const game = besideA1(1);
      picks(game);
      endTurn(game);
      expect(rogue(game, "lydia").freeMove).toBe(false);
      expect(freeMoves(game).at(-1)).toEqual(["lydia", false]);
    });
  });

  /** Zara and Falo, with an Imperial Guard (Defense 8, Awareness 8) at the start. */
  function zaraWithGuard(): { game: Game; guard: number } {
    const game = newGame({ rogues: ["zara", "falo"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    return { game, guard: game.state.enemies[0]?.uid as number };
  }

  function zaraHides(game: Game): void {
    game.debug({ op: "forceDice", values: [3, 2] }); // 5 + Agi 3 = 8 vs Awareness 8
    game.choose("zara", "sneak");
    roll(game);
    expect(rogue(game, "zara").hidden).toBe(true);
  }

  const lastHit = (game: Game) => game.state.log.findLast((e) => e.type === "enemyDamaged");

  it("Zara: an attack while hidden deals +1 damage", () => {
    const { game, guard } = zaraWithGuard();
    zaraHides(game);
    game.debug({ op: "forceDice", values: [3, 3] }); // 6 + Might 2 = 8 vs Defense 8
    game.choose("zara", `attack:${guard}`);
    expect(pending(game).trigger).toMatchObject({
      kind: "beforeTest",
      test: {
        bonusDamage: 1,
        boosts: [{ card: null, rogueAbility: "zara", amount: 0, bonusDamage: 1 }],
      },
    });
    roll(game);
    expect(lastHit(game)).toMatchObject({ enemy: guard, amount: 2 });
    expect(game.state.defeated).toContain(guard);
    expect(rogue(game, "zara").hidden).toBe(false);
  });

  it("Zara: an attack while not hidden deals no extra damage", () => {
    const { game, guard } = zaraWithGuard();
    game.debug({ op: "forceDice", values: [3, 3] });
    game.choose("zara", `attack:${guard}`);
    expect(pending(game).trigger).toMatchObject({ test: { bonusDamage: 0, boosts: [] } });
    roll(game);
    expect(lastHit(game)).toMatchObject({ enemy: guard, amount: 1 });
  });

  it("Zara: the bonus applies to weapon attacks too", () => {
    const { game, guard } = zaraWithGuard();
    zaraHides(game);
    const sword = inHand(game, "zara", "rusty-sword");
    game.choose("zara", `play:${sword}`);
    game.debug({ op: "forceDice", values: [3, 2] }); // 5 + Might 2 + 1 = 8 vs Defense 8
    game.choose("zara", `ability:${sword}:attack`);
    onlyAnswer(game);
    roll(game);
    expect(lastHit(game)).toMatchObject({ enemy: guard, amount: 3 }); // 1 + Rusty Sword 1 + Zara 1
  });

  it("Falo: discards a card before the roll for +2, once per test", () => {
    const game = newGame({ rogues: ["falo", "zara"] });
    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + Dex 2 + 2 = 8 vs Defense 8
    game.choose("falo", "pickLock:B1");
    expect(pending(game).options.find((o) => o.id === "rogueAbility:falo")).toMatchObject({
      kind: "rogueAbility",
      player: "falo",
      rogue: "falo",
      label: "Falo: Discard a card for +2",
    });
    game.choose("falo", "rogueAbility:falo");
    const choice = pending(game);
    expect(choice.kind).toBe("choice");
    expect(choice.options.map((o) => o.card)).toEqual(rogue(game, "falo").hand);

    const shiv = inHand(game, "falo", "shiv");
    game.choose("falo", `choice:${shiv}`);
    expect(rogue(game, "falo").hand).not.toContain(shiv);
    expect(rogue(game, "falo").discard).toContain(shiv);
    expect(pending(game)).toMatchObject({
      kind: "test",
      trigger: {
        kind: "beforeTest",
        test: { bonus: 2, boosts: [{ card: null, rogueAbility: "falo", amount: 2 }] },
      },
    });
    expect(optionIds(game, "falo")).not.toContain("rogueAbility:falo");
    roll(game);
    expect(locks(game, "B1")).toBe(3);

    // Offered again on his next test.
    game.choose("falo", "pickLock:B1");
    expect(optionIds(game, "falo")).toContain("rogueAbility:falo");
  });

  it("Falo: not offered with an empty hand", () => {
    const game = newGame({ rogues: ["falo", "zara"] });
    const falo = rogue(game, "falo");
    falo.discard.push(...falo.hand.splice(0)); // no debug command empties a hand
    game.choose("falo", "pickLock:B1");
    expect(pending(game).kind).toBe("test");
    expect(optionIds(game, "falo")).toEqual(["roll"]);
  });

  it("Falo: not offered on another rogue's test", () => {
    const game = newGame({ rogues: ["zara", "falo"] });
    game.choose("zara", "pickLock:B1");
    const prompt = pending(game);
    expect(prompt).toMatchObject({ kind: "test", players: ["zara"] });
    expect(prompt.options.some((o) => o.kind === "rogueAbility")).toBe(false);
  });
});

describe("Smash in the Door", () => {
  it("doesn't say where, and reaches the locations picking a lock does", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    game.debug({ op: "setLocks", cell: "B2", locks: 3 });
    const smash = inHand(game, "spider", "smash-in-the-door");
    expect(playerDefOf(game.state, smash).text).toBe("Action. Remove two locks.");
    const picks = optionIds(game, "spider").filter((id) => id.startsWith("pickLock:"));
    game.choose("spider", `play:${smash}`);
    expect(optionIds(game)).toEqual(picks.map((id) => id.replace("pickLock:", "choice:")));
  });

  it("removes two locks from your own location", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    game.choose("spider", `play:${inHand(game, "spider", "smash-in-the-door")}`);
    expect(optionIds(game)).toEqual(["choice:B1", "choice:B2"]);
    game.choose("spider", "choice:B1");
    expect(locks(game, "B1")).toBe(2); // Cell Block A, 2P: 4 - 2
    expect(rogue(game, "spider").gear).toBe(2); // Spider's discount: 4 - 1
  });

  it("removes two locks from an adjacent location", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" }); // A2 has no locks; A1 has 2
    game.debug({ op: "setLocks", cell: "B2", locks: 3 });
    game.choose("spider", `play:${inHand(game, "spider", "smash-in-the-door")}`);
    expect(optionIds(game)).toEqual(["choice:A1", "choice:B2"]);
    game.choose("spider", "choice:B2");
    expect(locks(game, "B2")).toBe(1);
  });

  it("can't be played when neither your location nor a neighbour has locks", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 }); // A1 and C1 keep theirs but don't connect to B1
    const smash = inHand(game, "spider", "smash-in-the-door");
    expect(optionIds(game, "spider")).not.toContain(`play:${smash}`);
  });

  it("isn't picking a lock, so Varick doesn't stop it", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    expect(optionIds(game, "spider").some((id) => id.startsWith("pickLock:"))).toBe(false);
    const smash = inHand(game, "spider", "smash-in-the-door");
    expect(optionIds(game, "spider")).toContain(`play:${smash}`);
    game.choose("spider", `play:${smash}`);
    game.choose("spider", "choice:B1");
    expect(locks(game, "B1")).toBe(2);
  });
});

describe("Masterstroke", () => {
  it("is an Action costing 3 gear, 2 for Spider's first event of the round", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
    const spiders = inHand(game, "spider", "masterstroke");
    game.debug({ op: "setGear", rogue: "spider", value: 1 });
    expect(optionIds(game, "spider")).not.toContain(`play:${spiders}`);
    game.debug({ op: "setGear", rogue: "spider", value: 2 });
    expect(optionIds(game, "spider")).toContain(`play:${spiders}`);
    game.choose("spider", `play:${spiders}`);
    expect(rogue(game, "spider").gear).toBe(0);
    expect(rogue(game, "spider").actionsLeft).toBe(3);

    endTurn(game);
    game.debug({ op: "giveCard", rogue: "lydia", defId: "masterstroke" });
    const lydias = inHand(game, "lydia", "masterstroke");
    game.debug({ op: "setGear", rogue: "lydia", value: 2 });
    expect(optionIds(game, "lydia")).not.toContain(`play:${lydias}`);
    game.debug({ op: "setGear", rogue: "lydia", value: 3 });
    game.choose("lydia", `play:${lydias}`);
    expect(rogue(game, "lydia").gear).toBe(0);
    expect(rogue(game, "lydia").actionsLeft).toBe(3);
  });

  it("gives every rogue +2 to their tests for the rest of the round, threat phase included", () => {
    const game = newGame({ encounters: ["raise-the-alarm", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
    game.choose("spider", `play:${inHand(game, "spider", "masterstroke")}`);

    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + Dex 2 + 2 = 8 vs Defense 8
    game.choose("spider", "pickLock:B1");
    roll(game);
    expect(locks(game, "B1")).toBe(3);
    endTurn(game);

    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + Dex 3 + 2 = 8 vs Defense 8
    game.choose("lydia", "pickLock:B1");
    roll(game);
    expect(locks(game, "B1")).toBe(2);
    game.choose("lydia", "endTurn");

    // The threat phase: Spider's Raise the Alarm.
    expect(pending(game).trigger).toMatchObject({ test: { label: "Raise the Alarm" } });
    game.debug({ op: "forceDice", values: [4, 5] }); // 9 + Agi 1 + 2 = 12
    roll(game);
    expect(game.state.alarm).toBe(1); // the threat phase's 1 only

    // The next Refresh ends it.
    passWindows(game);
    expect(game.state.round).toBe(2);
    expect(game.state.roundTestBonuses).toEqual([]);
    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + Dex 2 = 6 < 8
    const before = locks(game, "B1");
    game.choose("spider", "pickLock:B1");
    roll(game);
    expect(locks(game, "B1")).toBe(before);
  });
});

describe("the roll", () => {
  it("every test waits for the testing rogue to roll", () => {
    const game = newGame();
    game.debug({ op: "forceDice", values: [3, 3] });
    game.choose("spider", "pickLock:B1");
    const p = pending(game);
    expect(p.kind).toBe("test");
    expect(p.players).toEqual(["spider"]);
    expect(optionIds(game)).toEqual(["roll"]);
    expect(p.trigger).toMatchObject({ kind: "beforeTest", test: { kind: "pickLock", dice: null } });
    expect(game.state.log.some((e) => e.type === "rolled")).toBe(false);
    roll(game);
    expect(game.state.log.filter((e) => e.type === "rolled")).toHaveLength(1);
    expect(locks(game, "B1")).toBe(3);
  });

  it("an encounter card's test waits for the roll too", () => {
    const game = newGame({ encounters: ["raise-the-alarm", "heightened-security"] });
    endTurn(game);
    endTurn(game);
    const p = pending(game);
    expect(p.kind).toBe("test");
    expect(p.players).toEqual(["spider"]);
    expect(p.trigger).toMatchObject({ test: { label: "Raise the Alarm", rogue: "spider" } });
    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + Agi 1 < 12
    roll(game);
    expect(game.state.alarm).toBe(2); // the threat phase's 1, and the failed test's 1
  });
});

describe("reaction windows", () => {
  it("Skillful: played before the roll for +3", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    game.debug({ op: "forceDice", values: [1, 3] }); // 4 + 2 + 3 = 9
    game.choose("spider", "pickLock:B1");
    expect(pending(game).kind).toBe("test");
    game.choose("spider", `play:${inHand(game, "spider", "skillful")}`);
    // The test waits for its roll, now with the +3.
    expect(pending(game).kind).toBe("test");
    expect(pending(game).trigger).toMatchObject({ kind: "beforeTest", test: { bonus: 3 } });
    expect(locks(game, "B1")).toBe(4);
    roll(game);
    expect(locks(game, "B1")).toBe(3);
    expect(rogue(game, "spider").gear).toBe(4); // Spider's discount: 2 - 1
  });

  it("Good Luck Charm: used before the roll, +1 to a lock test", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "good-luck-charm" });
    const charm = inHand(game, "spider", "good-luck-charm");
    game.choose("spider", `play:${charm}`);
    game.debug({ op: "forceDice", values: [3, 4] }); // 7 + Dex 2 + 1 = 10 vs Defense 8
    game.choose("spider", "pickLock:B1");
    const p = pending(game);
    expect(p.kind).toBe("test");
    expect(p.trigger?.kind).toBe("beforeTest");
    game.choose("spider", `ability:${charm}:luck`);
    roll(game);
    const item = rogue(game, "spider").inPlay.find((c) => c.uid === charm);
    expect(item?.exhausted).toBe(true);
    expect(item?.usesLeft).toBe(2);
    expect(locks(game, "B1")).toBe(3);
  });

  it("Good Luck Charm: not offered after the roll", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "good-luck-charm" });
    const charm = inHand(game, "spider", "good-luck-charm");
    game.choose("spider", `play:${charm}`);
    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + 2 = 5: fails by 3
    game.choose("spider", "pickLock:B1");
    roll(game);
    expect(game.state.pending?.trigger?.kind).not.toBe("afterRoll");
    expect(locks(game, "B1")).toBe(4);
  });

  it("rolling without playing the card resolves the test without it", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    game.debug({ op: "forceDice", values: [1, 3] }); // 4 + 2 = 6
    game.choose("spider", "pickLock:B1");
    roll(game);
    expect(locks(game, "B1")).toBe(4);
  });

  it("Sleight of Hand: turns a rolled 1 into a 6", () => {
    const game = newGame();
    endTurn(game);
    game.debug({ op: "giveCard", rogue: "lydia", defId: "sleight-of-hand" });
    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + 3 = 6, then 8 + 3 = 11
    game.choose("lydia", "pickLock:B1");
    roll(game);
    game.choose("lydia", `play:${inHand(game, "lydia", "sleight-of-hand")}`);
    expect(locks(game, "B1")).toBe(3);
  });

  it("All According to Plan: another rogue at the location saves a failing test", () => {
    const game = newGame();
    endTurn(game);
    game.debug({ op: "giveCard", rogue: "spider", defId: "all-according-to-plan" });
    game.debug({ op: "forceDice", values: [2, 2] }); // 4 + 3 = 7, +2 = 9
    game.choose("lydia", "pickLock:B1");
    roll(game);
    expect(pending(game).players).toEqual(["spider"]);
    game.choose("spider", `play:${inHand(game, "spider", "all-according-to-plan")}`);
    expect(locks(game, "B1")).toBe(3);
  });

  describe("All According to Plan: only while failing by 2 or less", () => {
    const plan = "all-according-to-plan";
    /** Spider picks a lock at `cell` with these cards given and these dice, playing the boosts first. */
    function picked(
      dice: [number, number],
      { cards, boosts = [], cell = "B1" }: { cards: string[]; boosts?: string[]; cell?: string },
    ): Game {
      const game = newGame();
      game.debug({ op: "setGear", rogue: "spider", value: 10 });
      game.debug({ op: "placeRogue", rogue: "spider", cell });
      for (const defId of [...cards, ...boosts]) {
        game.debug({ op: "giveCard", rogue: "spider", defId });
      }
      game.debug({ op: "forceDice", values: dice });
      game.choose("spider", `pickLock:${cell}`);
      for (const defId of boosts) game.choose("spider", `play:${inHand(game, "spider", defId)}`);
      roll(game);
      return game;
    }
    const offered = (game: Game) =>
      optionIds(game).includes(`play:${inHand(game, "spider", plan)}`);

    it("two copies: neither can be played when failing by 3", () => {
      const game = picked([1, 2], { cards: [plan, plan] }); // 3 + 2 = 5 against 8
      expect(pending(game).kind).toBe("action");
      expect(locks(game, "B1")).toBe(4);
    });

    it("can be played when failing by exactly 2", () => {
      expect(offered(picked([2, 2], { cards: [plan] }))).toBe(true); // 4 + 2 = 6 against 8
    });

    it("after Sleight of Hand brings the roll within 2, not before", () => {
      // 1 + 1 + 2 = 4 against 10, then 6 + 1 + 2 = 9.
      const game = picked([1, 1], { cards: [plan, "sleight-of-hand"], cell: "A1" });
      expect(offered(game)).toBe(false);
      const card = cardStates(game.state, "spider").find(
        (c) => c.uid === inHand(game, "spider", plan),
      );
      expect(card).toMatchObject({
        status: "waiting",
        detail: expect.stringContaining("failing by 6 (total 4, needs 10)"),
      });
      const before = locks(game, "A1");
      game.choose("spider", `play:${inHand(game, "spider", "sleight-of-hand")}`);
      expect(offered(game)).toBe(true);
      game.choose("spider", `play:${inHand(game, "spider", plan)}`);
      expect(locks(game, "A1")).toBe(before - 1);
    });

    it("can't soften a failure by more than 2: Hail of Arrows", () => {
      const game = newGame({ encounters: ["hail-of-arrows", "heightened-security"] });
      game.debug({ op: "setGear", rogue: "spider", value: 10 });
      game.debug({ op: "giveCard", rogue: "spider", defId: plan });
      endTurn(game);
      endTurn(game);
      const { health } = rogue(game, "spider");
      game.debug({ op: "forceDice", values: [1, 2] }); // 3 + 1 = 4 against 8
      roll(game);
      expect(optionIds(game)).not.toContain(`play:${inHand(game, "spider", plan)}`);
      expect(rogue(game, "spider").health).toBe(health - 2);
    });

    it("on double 1s, goes by the total, and changes nothing", () => {
      // 2 + 2 = 4 against 8, then with Skillful 7, then with Finesse too 9: past the target, and still a failure.
      expect(pending(picked([1, 1], { cards: [plan] })).kind).toBe("action");
      for (const boosts of [["skillful"], ["skillful", "finesse"]]) {
        const game = picked([1, 1], { cards: [plan], boosts });
        expect(offered(game)).toBe(true);
        game.choose("spider", `play:${inHand(game, "spider", plan)}`);
        expect(locks(game, "B1")).toBe(4);
      }
    });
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

  it("Dodge: a second one isn't asked for once the damage is prevented", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    game.choose("lydia", `play:${inHand(game, "lydia", "dodge")}`);
    const next = game.state.pending;
    expect(next?.trigger?.kind).not.toBe("wouldTakeDamage");
    const dodges = rogue(game, "lydia").hand.filter(
      (uid) => game.state.cards[uid]?.defId === "dodge",
    );
    expect(dodges).toHaveLength(1);
    expect(rogue(game, "lydia").health).toBe(6);
  });

  it("Not Today: a second one isn't asked for on a card already cancelled", () => {
    const game = newGame({
      encounters: ["heightened-security", "raise-the-alarm", "heightened-security"],
    });
    game.debug({ op: "giveCard", rogue: "spider", defId: "not-today" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "not-today" });
    endTurn(game);
    endTurn(game);
    const first = pending(game).trigger;
    if (first?.kind !== "encounterDrawn") {
      throw new Error("expected the window on Spider's encounter card");
    }
    const cancelled = first.card;
    game.choose("spider", `play:${inHand(game, "spider", "not-today")}`);
    const next = game.state.pending?.trigger;
    const again = next?.kind === "encounterDrawn" && next.card === cancelled;
    expect(again).toBe(false);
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
    game.choose("lydia", "sneak");
    roll(game);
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
    roll(game);
    expect(rogue(game, "spider").health).toBe(6); // Retaliate: 2 damage
  });

  it("defeats enemies and counts human kills", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" });
    const official = game.state.enemies[0];
    game.debug({ op: "forceDice", values: [4, 4] }); // 8 + 3 vs 6
    game.choose("spider", `attack:${official?.uid}`);
    roll(game);
    expect(game.state.enemies).toHaveLength(0);
    expect(game.state.humansKilled).toBe(1);
  });

  it("Chokehold can spare the enemy it defeats", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "forceDice", values: [4, 4] }); // 8 + 3 + 2 = 13 vs 8; 2 damage
    game.choose("spider", `play:${inHand(game, "spider", "chokehold")}`);
    onlyAnswer(game);
    roll(game);
    expect(pending(game).message).toMatch(/Spare/);
    game.choose("spider", "choice:yes");
    expect(game.state.enemies).toHaveLength(0);
    expect(game.state.humansKilled).toBe(0);
  });
});

describe("They Went That Way", () => {
  function spawn(game: Game, defId: string, cell: string): number {
    game.debug({ op: "spawnEnemy", defId, cell });
    return game.state.enemies.at(-1)?.uid as number;
  }

  /** The rogue plays the card on an enemy, and its Will test rolls these dice. */
  function outwit(game: Game, id: string, enemy: number, dice = [6, 6]): void {
    const defId = "they-went-that-way";
    game.debug({ op: "giveCard", rogue: id, defId });
    game.debug({ op: "setGear", rogue: id, value: 5 });
    game.debug({ op: "forceDice", values: dice });
    game.choose(id, `play:${inHand(game, id, defId)}`);
    const answer = pending(game).options.find((o) => o.enemy === enemy);
    if (!answer) throw new Error(`${defId} can't pick that enemy`);
    game.choose(id, answer.id);
    roll(game);
  }

  /** Falo and Spider with Varick and an Imperial Guard in their room, which has no locks. */
  function withVarick(): { game: Game; varick: number; guard: number } {
    const game = newGame({
      rogues: ["falo", "spider"],
      encounters: ["heightened-security", "heightened-security"],
    });
    for (const cell of ["B1", "B2"]) game.debug({ op: "setLocks", cell, locks: 0 });
    return {
      game,
      varick: spawn(game, "varick", "B1"),
      guard: spawn(game, "imperial-guard", "B1"),
    };
  }

  it("discards an enemy that isn't Unique, and hides nobody", () => {
    const { game, varick, guard } = withVarick();
    outwit(game, "falo", guard);
    expect(game.state.enemies.map((e) => e.uid)).toEqual([varick]);
    expect(rogue(game, "falo").hidden).toBe(false);
  });

  it("hides the rogue when the enemy is Unique, who stays", () => {
    const { game, varick, guard } = withVarick();
    outwit(game, "falo", varick);
    expect(game.state.enemies.map((e) => e.uid)).toEqual([varick, guard]);
    expect(rogue(game, "falo").hidden).toBe(true);
    // With no test to hide.
    expect(game.state.log.filter((e) => e.type === "testResolved")).toHaveLength(1);
  });

  describe("hidden by it", () => {
    it("hides nobody when its test fails", () => {
      const { game, varick } = withVarick();
      outwit(game, "falo", varick, [1, 1]);
      expect(rogue(game, "falo").hidden).toBe(false);
      expect(game.state.enemies).toHaveLength(2);
    });

    it("makes every enemy ignore the rogue, until the next round starts", () => {
      const { game, varick } = withVarick();
      const health = rogue(game, "falo").health;
      outwit(game, "falo", varick);
      endTurn(game);
      endTurn(game);
      const attacks = game.state.log.filter((e) => e.type === "enemyAttacked");
      expect(attacks.map((e) => e.rogue)).toEqual(["spider", "spider"]);
      expect(rogue(game, "falo").health).toBe(health);
      expect(game.state.round).toBe(2);
      expect(rogue(game, "falo").hidden).toBe(false);
    });

    it("frees the rogue from Varick's pin, and lasts when they move", () => {
      const { game, varick } = withVarick();
      expect(optionIds(game, "falo")).not.toContain("move:B2");
      outwit(game, "falo", varick);
      expect(optionIds(game, "falo")).toContain("move:B2");
      game.choose("falo", "move:B2");
      expect(rogue(game, "falo")).toMatchObject({ location: "B2", hidden: true });
    });

    it("ends when they attack, whichever enemy they attack", () => {
      const { game, varick, guard } = withVarick();
      outwit(game, "falo", varick);
      game.debug({ op: "forceDice", values: [6, 6] });
      game.choose("falo", `attack:${guard}`);
      roll(game);
      expect(rogue(game, "falo").hidden).toBe(false);
    });

    it("gives Zara her bonus against another enemy than the one she tested against", () => {
      const game = newGame({ rogues: ["zara", "falo"] });
      game.debug({ op: "setLocks", cell: "B1", locks: 0 });
      const varick = spawn(game, "varick", "B2");
      const guard = spawn(game, "imperial-guard", "B1");
      outwit(game, "zara", varick);
      game.choose("zara", `attack:${guard}`);
      expect(pending(game).trigger).toMatchObject({ test: { bonusDamage: 1 } });
    });
  });
});

/** The state of a rogue's card, by def id: the one in play before one in hand. */
function cardState(game: Game, id: string, defId: string): CardState {
  const found = cardStates(game.state, id)
    .filter((c) => game.state.cards[c.uid]?.defId === defId)
    .sort((a, b) => Number(b.zone === "inPlay") - Number(a.zone === "inPlay"))[0];
  if (!found) throw new Error(`${id} has no ${defId}`);
  return found;
}

/** Gives a rogue an item and has them play it. */
function putInPlay(game: Game, id: string, defId: string): number {
  game.debug({ op: "giveCard", rogue: id, defId });
  game.debug({ op: "setGear", rogue: id, value: 9 });
  const uid = inHand(game, id, defId);
  game.choose(id, `play:${uid}`);
  return uid;
}

/** Puts an enemy at a cell, and gives its uid. */
function enemyAt(game: Game, defId: string, cell: string): number {
  game.debug({ op: "spawnEnemy", defId, cell });
  return game.state.enemies.at(-1)?.uid as number;
}

/** The game as backing out of the pending prompt leaves it. */
function backedOut(game: Game): Game {
  const out = backOut(game);
  if (!out) throw new Error("Nothing to back out of");
  return Game.replay(game.setup, game.commands.slice(0, -out.commands));
}

function rollsNext(game: Game, a: number, b: number): void {
  game.debug({ op: "forceDice", values: [a, b] });
}

describe("a card while the game shows something it is still doing", () => {
  /** A game with a Shiv in Spider's hand, and an attack that rolls these. */
  function shown(act: (game: Game) => void) {
    const game = newGame({ encounters: ["heightened-security", "imperial-guard"] });
    game.record = true;
    act(game);
    return game.updates.map(({ state }) => ({
      phase: state.phase,
      cards: cardStates(state, "spider"),
    }));
  }

  it("says that, on a turn, and which phase it is after them, and never that the game is over", () => {
    const rolling = shown((game) => {
      game.choose("spider", "pickLock:B1");
      game.choose("spider", "roll");
    });
    expect(rolling.length).toBeGreaterThan(0);
    for (const { cards } of rolling) {
      const card = cards.find((c) => c.status === "blocked");
      expect(card?.plain).toBe("Something is still happening");
      expect(card?.detail).toMatch(/once what is happening now is over\.$/);
    }
    const ending = shown((game) => {
      endTurn(game);
      endTurn(game);
    });
    const threat = ending.filter((u) => u.phase === "threat");
    expect(threat.length).toBeGreaterThan(0);
    for (const { cards } of threat) {
      for (const card of cards) expect(card.plain).not.toBe("The game is over");
      expect(cards.some((c) => c.plain === "Not during the threat phase")).toBe(true);
    }
  });

  it("says the game is over once it is", () => {
    const game = newGame({ rogues: ["spider"] });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.choose("spider", "endTurn");
    expect(game.over).toBe(true);
    const cards = cardStates(game.state, "spider");
    for (const card of cards) expect(card.plain).toBe("The game is over");
  });
});

describe("Crowbar", () => {
  it("exhausts to pick a lock with Might added, has no uses, and readies at Refresh", () => {
    const game = newGame({ rogues: ["spider"], encounters: ["heightened-security"] });
    const crowbar = putInPlay(game, "spider", "crowbar");
    const item = () => rogue(game, "spider").inPlay.find((c) => c.uid === crowbar);
    expect(item()).toMatchObject({ usesLeft: null, exhausted: false });
    const pick = pending(game).options.find((o) => o.card === crowbar);
    expect(pick?.actionCost).toBe(1);
    game.choose("spider", pick?.id as string);
    onlyAnswer(game);
    expect(pending(game).trigger).toMatchObject({ test: { stats: ["dexterity", "might"] } });
    roll(game);
    expect(item()).toMatchObject({ usesLeft: null, exhausted: true });
    expect(cardState(game, "spider", "crowbar").status).toBe("blocked");
    expect(optionIds(game)).not.toContain(`ability:${crowbar}:pick`);
    endTurn(game);
    expect(game.state.round).toBe(2);
    expect(item()?.exhausted).toBe(false);
    expect(optionIds(game)).toContain(`ability:${crowbar}:pick`);
  });
});

describe("Silent Boots", () => {
  /** Spider in A2, with A1 open and face up beside it and a guard in A1. */
  function booted(): { game: Game; boots: number; sneak: string } {
    const game = newGame();
    const boots = putInPlay(game, "spider", "silent-boots");
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    game.debug({ op: "reveal", cell: "A1" });
    enemyAt(game, "imperial-guard", "A1");
    return { game, boots, sneak: `ability:${boots}:sneak` };
  }

  it("can't be used before moving, whatever is near", () => {
    const { game, sneak } = booted();
    expect(optionIds(game)).not.toContain(sneak);
    expect(cardState(game, "spider", "silent-boots")).toMatchObject({
      status: "blocked",
      reason: { kind: "conditionNotMet" },
      plain: "Only once you've moved",
    });
  });

  it("can be used for no action once moved, at any time in the turn, and asks nothing on moving", () => {
    const { game, boots, sneak } = booted();
    game.choose("spider", "move:A1");
    expect(pending(game).kind).toBe("action");
    game.choose("spider", "draw");
    expect(pending(game).options.find((o) => o.id === sneak)?.actionCost).toBe(0);
    const left = rogue(game, "spider").actionsLeft;
    game.choose("spider", sneak);
    rollsNext(game, 6, 6);
    roll(game);
    expect(rogue(game, "spider")).toMatchObject({ hidden: true, actionsLeft: left });
    // Exhausted now: once a round.
    expect(rogue(game, "spider").inPlay.find((c) => c.uid === boots)?.exhausted).toBe(true);
    expect(optionIds(game)).not.toContain(sneak);
  });

  it("counts a move that cost no action, and can be used with none left", () => {
    const { game, sneak } = booted();
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    while (rogue(game, "spider").actionsLeft > 0) game.choose("spider", "draw");
    expect(optionIds(game)).not.toContain(sneak);
    game.choose("spider", `play:${inHand(game, "spider", "quick")}`);
    game.choose("spider", "choice:A1");
    expect(optionIds(game)).toContain(sneak);
  });

  it("needs an enemy near to Sneak past", () => {
    const game = newGame();
    putInPlay(game, "spider", "silent-boots");
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    game.debug({ op: "reveal", cell: "A1" });
    game.choose("spider", "move:A1");
    expect(cardState(game, "spider", "silent-boots").plain).toBe("No enemy nearby");
  });

  it("must be moved in again the next turn", () => {
    const { game, sneak } = booted();
    game.choose("spider", "move:A1");
    endTurn(game);
    endTurn(game);
    passWindows(game);
    expect(game.state).toMatchObject({ round: 2, activeRogue: "spider" });
    expect(optionIds(game)).not.toContain(sneak);
  });
});

describe("Stolen Uniform", () => {
  it("Sneaks with Will added, for an action and a use, without exhausting", () => {
    const game = newGame();
    const uniform = putInPlay(game, "spider", "stolen-uniform");
    enemyAt(game, "imperial-guard", "B1");
    const sneak = pending(game).options.find((o) => o.card === uniform);
    expect(sneak?.actionCost).toBe(1);
    game.choose("spider", sneak?.id as string);
    expect(pending(game).trigger).toMatchObject({
      test: { kind: "sneak", stats: ["agility", "will"], label: "Stolen Uniform" },
    });
    roll(game);
    expect(rogue(game, "spider").inPlay[0]).toMatchObject({ usesLeft: 2, exhausted: false });
    expect(optionIds(game)).toContain(sneak?.id);
  });
});

describe("Unseen", () => {
  function sneaks(game: Game, id: string): void {
    rollsNext(game, 6, 6);
    game.choose(id, "sneak");
    roll(game);
  }

  it("is hidden, or no enemy at your location or a connected one", () => {
    const game = newGame();
    const spider = rogue(game, "spider");
    expect(isUnseen(game.state, spider)).toBe(true);
    enemyAt(game, "imperial-guard", "C2"); // two rooms away
    expect(isUnseen(game.state, spider)).toBe(true);
    enemyAt(game, "imperial-guard", "B2"); // connected
    expect(isUnseen(game.state, spider)).toBe(false);
    sneaks(game, "spider");
    expect(isUnseen(game.state, spider)).toBe(true);
    expect(isUnseen(game.state, rogue(game, "lydia"))).toBe(false);
  });

  it.each([
    ["sonoscope", true],
    ["plans-within-plans", false],
  ] as const)("%s needs it, wherever the enemy near is, and says so", (defId, item) => {
    for (const cell of ["B1", "B2"]) {
      const game = newGame();
      if (item) putInPlay(game, "spider", defId);
      else game.debug({ op: "giveCard", rogue: "spider", defId });
      expect(cardState(game, "spider", defId).status).toBe("ready");
      enemyAt(game, "imperial-guard", cell);
      const seen = cardState(game, "spider", defId);
      expect(seen).toMatchObject({
        status: "blocked",
        reason: { kind: "conditionNotMet" },
        plain: "Only when Unseen",
      });
      expect(seen.detail).toContain(`Imperial Guard at ${cell}`);
      expect(pending(game).options.some((o) => o.card === seen.uid && o.kind !== "scrap")).toBe(
        false,
      );
      sneaks(game, "spider");
      expect(cardState(game, "spider", defId).status).toBe("ready");
    }
  });
});

describe("Hand Crossbow", () => {
  function shoots(game: Game, id: string, uid: number, enemy: number, dice: [number, number]) {
    game.choose(id, `ability:${uid}:attack`);
    game.choose(id, `choice:${enemy}`);
    const test = structuredClone(pending(game).trigger);
    rollsNext(game, ...dice);
    roll(game);
    passWindows(game);
    return test;
  }

  it("is Ranged and attacks with Dexterity instead of Might, hidden or not", () => {
    const game = newGame({ rogues: ["lydia", "spider"] });
    const crossbow = putInPlay(game, "lydia", "hand-crossbow");
    const far = enemyAt(game, "imperial-guard", "C2");
    expect(cardState(game, "lydia", "hand-crossbow").plain).toBe("No enemy in range");
    const near = enemyAt(game, "imperial-guard", "B2");
    game.choose("lydia", `ability:${crossbow}:attack`);
    expect(pending(game).options.map((o) => o.enemy)).toEqual([near]);
    expect(near).not.toBe(far);
    game.choose("lydia", `choice:${near}`);
    expect(pending(game).trigger).toMatchObject({
      test: { kind: "attack", stats: ["dexterity"], cell: "B2" },
    });
    expect(rogue(game, "lydia").inPlay[0]?.usesLeft).toBe(3);
    // The basic attack still reaches only her own room.
    expect(optionIds(game).filter((id) => id.startsWith("attack:"))).toEqual([]);
    expect(cardKeywords(playerDefOf(game.state, crossbow)).map((k) => k.name)).toEqual(["Ranged"]);
  });

  it.each([
    ["a success leaves a hidden rogue hidden", [6, 6], true],
    ["a failure reveals them", [1, 1], false],
  ] as const)("%s", (_, dice, hidden) => {
    const game = newGame({ rogues: ["lydia", "spider"] });
    const crossbow = putInPlay(game, "lydia", "hand-crossbow");
    const guard = enemyAt(game, "imperial-guard", "B2");
    rollsNext(game, 6, 6);
    game.choose("lydia", "sneak");
    roll(game);
    shoots(game, "lydia", crossbow, guard, [...dice]);
    expect(rogue(game, "lydia").hidden).toBe(hidden);
  });

  it("deals Zara's extra damage while hidden, and keeps her hidden", () => {
    const game = newGame({ rogues: ["zara", "spider"] });
    const crossbow = putInPlay(game, "zara", "hand-crossbow");
    const guard = enemyAt(game, "imperial-guard", "B2");
    rollsNext(game, 6, 6);
    game.choose("zara", "sneak");
    roll(game);
    shoots(game, "zara", crossbow, guard, [6, 6]);
    expect(game.state.defeated).toContain(guard);
    expect(rogue(game, "zara").hidden).toBe(true);
  });

  it("doesn't change other attacks: they still reveal", () => {
    const game = newGame();
    const shiv = putInPlay(game, "spider", "shiv");
    enemyAt(game, "imperial-guard", "B1");
    rollsNext(game, 6, 6);
    game.choose("spider", "sneak");
    roll(game);
    rollsNext(game, 6, 6);
    game.choose("spider", `ability:${shiv}:attack`);
    onlyAnswer(game);
    roll(game);
    expect(rogue(game, "spider").hidden).toBe(false);
  });
});

describe("Empty Hall", () => {
  /** Spider in Empty Hall (A2), next to Trapped Hallway (B2), with every lock around them gone. */
  function inHall(enemy: string | null = "imperial-guard"): Game {
    const game = newGame();
    game.debug({ op: "reveal", cell: "A2" });
    game.debug({ op: "reveal", cell: "B2" });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    if (enemy) game.debug({ op: "spawnEnemy", defId: enemy, cell: "A2" });
    return game;
  }

  it("lets nobody Sneak there: not the action, nor a card", () => {
    const game = inHall();
    putInPlay(game, "spider", "silent-boots");
    putInPlay(game, "spider", "stolen-uniform");
    rogue(game, "spider").movedThisTurn = true;
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    expect(optionIds(game).filter((id) => id.includes("sneak"))).toEqual([]);
    for (const card of ["silent-boots", "stolen-uniform"]) {
      expect(cardState(game, "spider", card)).toMatchObject({
        plain: "Can't be hidden here",
        detail: "Nobody can be hidden at A2 (Empty Hall), where Spider is.",
      });
    }
    // The same enemy next door: they can Sneak past it from there.
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    expect(optionIds(game).filter((id) => id.includes("sneak"))).toHaveLength(3);
  });

  it("ends being hidden for a rogue who comes in", () => {
    const game = inHall(null);
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    rogue(game, "spider").hidden = true;
    game.choose("spider", "move:A2");
    expect(rogue(game, "spider")).toMatchObject({ location: "A2", hidden: false });
  });

  it("leaves They Went That Way only the enemies it can discard", () => {
    const game = inHall("varick");
    game.debug({ op: "giveCard", rogue: "spider", defId: "they-went-that-way" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    const card = inHand(game, "spider", "they-went-that-way");
    expect(optionIds(game)).not.toContain(`play:${card}`);
    expect(cardState(game, "spider", "they-went-that-way").plain).toBe("Can't be hidden here");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A2" });
    const guard = game.state.enemies.at(-1)?.uid;
    game.choose("spider", `play:${card}`);
    expect(pending(game).options.map((o) => o.enemy)).toEqual([guard]);
  });
});

describe("Lure", () => {
  /** Spider and Lydia in Cell Block A (B1), with no locks around, and Spider holding Lure. */
  function luring(): Game {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    for (const cell of ["B1", "B2"]) game.debug({ op: "setLocks", cell, locks: 0 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "lure" });
    return game;
  }
  function lures(game: Game, enemy: number | null, id = "spider"): void {
    game.choose(id, `play:${inHand(game, id, "lure")}`);
    // With no enemy next door there is nothing to ask.
    if (pending(game).kind === "choice") {
      game.choose(id, enemy === null ? "choice:none" : `choice:${enemy}`);
    }
  }
  const where = (game: Game, uid: number) =>
    game.state.enemies.find((e) => e.uid === uid)?.location;
  const moves = (game: Game) => optionIds(game).filter((id) => id.startsWith("move:"));

  it("is a Grifter event costing 1, twice in each Grifter deck", () => {
    const game = newGame({ rogues: ["lydia", "falo"] });
    for (const id of ["lydia", "falo"]) {
      const all = [...rogue(game, id).deck, ...rogue(game, id).hand];
      expect(all.filter((uid) => game.state.cards[uid]?.defId === "lure")).toHaveLength(2);
    }
    const lure = game.state.cards.find((c) => c.defId === "lure")?.uid as number;
    expect(playerDefOf(game.state, lure)).toMatchObject({
      type: "event",
      cardClass: "grifter",
      cost: 1,
    });
  });

  it("moves an enemy from an adjacent location to yours", () => {
    const game = luring();
    const near = enemyAt(game, "imperial-guard", "B2");
    enemyAt(game, "imperial-guard", "C2"); // not adjacent
    const here = enemyAt(game, "imperial-official", "B1");
    game.choose("spider", `play:${inHand(game, "spider", "lure")}`);
    expect(pending(game).options.map((o) => o.enemy ?? o.value)).toEqual([near, "none"]);
    game.choose("spider", `choice:${near}`);
    expect([where(game, near), where(game, here)]).toEqual(["B1", "B1"]);
    expect(rogue(game, "spider").actionsLeft).toBe(3);
  });

  it("may move none, and still keeps everyone there", () => {
    const game = luring();
    const near = enemyAt(game, "imperial-guard", "B2");
    lures(game, null);
    expect(where(game, near)).toBe("B2");
    expect(moves(game)).toEqual([]);
  });

  it("can move Varick, and an enemy through locks, but not one its own card keeps still", () => {
    const game = luring();
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    const varick = enemyAt(game, "varick", "B2");
    const servitor = enemyAt(game, "shadow-servitor", "B2");
    const play = `play:${inHand(game, "spider", "lure")}`;
    game.choose("spider", play);
    expect(pending(game).options.map((o) => o.enemy ?? o.value)).toEqual([varick, "none"]);
    game.choose("spider", `choice:${varick}`);
    expect(where(game, varick)).toBe("B1");

    const alarmed = luring();
    alarmed.debug({ op: "setAlarm", value: 5 });
    const roused = enemyAt(alarmed, "shadow-servitor", "B2");
    lures(alarmed, roused);
    expect(where(alarmed, roused)).toBe("B1");
    expect(where(game, servitor)).toBe("B2");
  });

  it("keeps its rogue there: no Move and no Quick, hidden or not, but other rogues may leave", () => {
    const game = luring();
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    const guard = enemyAt(game, "imperial-guard", "B2");
    expect(moves(game)).toEqual(["move:B2"]);
    lures(game, guard);
    expect(moves(game)).toEqual([]);
    const text = "Lure keeps Spider in Cell Block A until the round ends.";
    expect(cardState(game, "spider", "quick")).toMatchObject({ plain: "Lure keeps you here" });
    expect(cardState(game, "spider", "quick").detail).toContain(text);
    expect(rogueNotes(game.state, "spider")).toEqual([{ kind: "kept", text }]);
    expect(cantMoveTo(game.state, "B2")).toBe(text);
    expect(cantMoveTo(game.state, "D2")).toBeNull();
    expect(roomNotes(game.state, "B1")).toMatchObject([
      {
        name: "Lure",
        text: "Spider and enemies can't leave this room until the round ends.",
      },
    ]);
    rollsNext(game, 6, 6);
    game.choose("spider", "sneak");
    roll(game);
    expect(moves(game)).toEqual([]);
    endTurn(game);
    expect(game.state.activeRogue).toBe("lydia");
    expect(rogueNotes(game.state, "lydia")).toEqual([]);
    expect(moves(game)).toEqual(["move:B2"]);
  });

  it("keeps enemies there in the threat phase, however far they hunt, until the next round", () => {
    const game = luring();
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "B2" });
    game.debug({ op: "reveal", cell: "B2" });
    const varick = enemyAt(game, "varick", "B2");
    const guard = enemyAt(game, "imperial-guard", "B1");
    lures(game, varick);
    rollsNext(game, 6, 6);
    game.choose("spider", "sneak");
    roll(game);
    for (const enemy of [varick, guard]) {
      expect(enemyForecast(game.state, enemy)).toEqual({
        why: "kept",
        to: null,
        attacks: [],
        text: "Stays: Lure keeps it here until the round ends.",
      });
    }
    endTurn(game);
    endTurn(game);
    passWindows(game);
    expect(game.state.round).toBe(2);
    expect([where(game, varick), where(game, guard)]).toEqual(["B1", "B1"]);
    expect(rogue(game, "lydia").health).toBe(6);
    // The new round lets them go.
    expect(game.state.holds).toEqual([]);
    expect(game.state.log.filter((e) => e.type === "roomReleased")).toEqual([
      { type: "roomReleased", cell: "B1" },
    ]);
    expect(roomNotes(game.state, "B1")).toEqual([]);
    expect(enemyForecast(game.state, guard).why).not.toBe("kept");
  });

  it("can't take an enemy from a room another Lure keeps it in", () => {
    const game = luring();
    const guard = enemyAt(game, "imperial-guard", "B1");
    lures(game, null);
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "B2" });
    endTurn(game);
    game.debug({ op: "giveCard", rogue: "lydia", defId: "lure" });
    game.choose("lydia", `play:${inHand(game, "lydia", "lure")}`);
    expect(pending(game).kind).toBe("action"); // nothing to choose
    expect(where(game, guard)).toBe("B1");
    expect(game.state.holds.map((h) => h.cell)).toEqual(["B1", "B2"]);
  });
});

describe("Grasping Shadows", () => {
  // Spider draws Grasping Shadows in round 1's threat phase; the rest do no damage.
  const encounters = [
    "grasping-shadows",
    "heightened-security",
    "raise-the-alarm",
    "raise-the-alarm",
    "crack-under-pressure",
    "crack-under-pressure",
  ];
  const attachedAt = (game: Game, cell: string) =>
    (game.state.locations.find((l) => l.cell === cell)?.attachments ?? []).map(
      (uid) => game.state.cards[uid]?.defId,
    );
  const discarded = (game: Game) =>
    game.state.encounterDiscard.map((uid) => game.state.cards[uid]?.defId);
  /** Leaves Cell Block A for the Trapped Hallway, passing its Agility test. */
  const leaveB1 = (game: Game, id: string) => {
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose(id, "move:B2");
  };

  it("attaches when drawn and deals no damage in the threat phase that drew it", () => {
    const game = newGame({ encounters });
    endTurn(game);
    endTurn(game);
    expect(game.state.round).toBe(2);
    expect(attachedAt(game, "B1")).toEqual(["grasping-shadows"]);
    expect(rogue(game, "spider").health).toBe(8);
    expect(rogue(game, "lydia").health).toBe(6);
  });

  it("deals 2 damage to each rogue still there at the end of the next player phase, then is discarded", () => {
    const game = newGame({ encounters });
    endTurn(game);
    endTurn(game);
    endTurn(game);
    endTurn(game);
    expect(rogue(game, "spider").health).toBe(6);
    expect(rogue(game, "lydia").health).toBe(4);
    expect(attachedAt(game, "B1")).toEqual([]);
    expect(discarded(game)).toContain("grasping-shadows");
    // The damage lands between the player turns and the threat phase.
    const phases = game.state.log.flatMap((e, i) => (e.type === "phase" ? [[e.phase, i]] : []));
    const lastEnd = phases.findLast(([p]) => p === "endOfPlayerPhase")?.[1] as number;
    const lastThreat = phases.findLast(([p]) => p === "threat")?.[1] as number;
    const damage = game.state.log.findIndex((e) => e.type === "damage");
    expect(damage).toBeGreaterThan(lastEnd);
    expect(damage).toBeLessThan(lastThreat);
  });

  it("spares rogues who leave, stays attached, and catches one who comes back later", () => {
    const game = newGame({ encounters });
    endTurn(game);
    endTurn(game);

    // Round 2: both rogues leave Cell Block A.
    leaveB1(game, "spider");
    endTurn(game);
    leaveB1(game, "lydia");
    endTurn(game);
    passWindows(game); // the threat phase's encounter tests
    expect(game.state.round).toBe(3);
    expect(rogue(game, "spider").health).toBe(8);
    expect(rogue(game, "lydia").health).toBe(6);
    expect(attachedAt(game, "B1")).toEqual(["grasping-shadows"]);

    // Round 3: Spider walks back in and is still there when the player phase ends.
    game.choose("spider", "move:B1");
    endTurn(game);
    endTurn(game);
    expect(rogue(game, "spider").health).toBe(6);
    expect(rogue(game, "lydia").health).toBe(6);
    expect(attachedAt(game, "B1")).toEqual([]);
    expect(discarded(game)).toContain("grasping-shadows");
  });
});

describe("locations", () => {
  it("Sudden Portcullis locks the rogue in", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    game.choose("spider", "move:C4");
    expect(locks(game, "C4")).toBe(2);
  });
});

describe("Front Office", () => {
  const enter = (game: Game) => {
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C4" });
    game.debug({ op: "setLocks", cell: "B4", locks: 0 });
    game.choose("spider", "move:B4");
  };
  const isHunter = (game: Game, uid: number) =>
    enemyKeywords(game.state, uid).some((k) => k.name === "Hunter");
  const varickAt = (game: Game) => game.state.enemies.find((e) => e.defId === "varick")?.location;

  it("has Defense 8 on both sides", () => {
    const game = newGame();
    const office = () => game.state.locations.find((l) => l.cell === "B4") as LocationState;
    expect(locationDefense(office())).toBe(8);
    game.debug({ op: "reveal", cell: "B4" });
    expect(locationDefense(office())).toBe(8);
  });

  it("brings Varick in, whatever the Alarm, if he has not appeared", () => {
    for (const alarm of [0, 10]) {
      const game = newGame();
      game.debug({ op: "setAlarm", value: alarm }); // sets off no threshold
      enter(game);
      expect(varickAt(game)).toBe("B4");
      expect(setAsideIds(game)).not.toContain("varick");
      expect(optionIds(game, "spider").some((id) => id.startsWith("move:"))).toBe(false);
    }
  });

  it("leaves a Varick who has appeared where he is, and doesn't bring back a defeated one", () => {
    const elsewhere = newGame();
    elsewhere.debug({ op: "spawnEnemy", defId: "varick", cell: "A1" });
    enter(elsewhere);
    expect(varickAt(elsewhere)).toBe("A1");

    const defeated = newGame();
    defeated.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    const [varick] = defeated.state.enemies;
    if (!varick) throw new Error("no Varick");
    varick.damage = 7;
    defeated.debug({ op: "forceDice", values: [6, 6] });
    defeated.choose("spider", `attack:${varick.uid}`);
    roll(defeated);
    enter(defeated);
    expect(varickAt(defeated)).toBeUndefined();
  });

  it("makes every Imperial Guard a Hunter, those in play and those that come later, and no one else", () => {
    const game = newGame({ encounters: ["imperial-guard", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "A1" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "C1" });
    game.debug({ op: "spawnEnemy", defId: "imperial-official", cell: "C1" });
    const [, guard, official] = game.state.enemies;
    if (!guard || !official) throw new Error("no enemies");
    expect(isHunter(game, guard.uid)).toBe(false);
    expect(enemyForecast(game.state, guard.uid)).toMatchObject({ why: "noRogue", to: null });
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "B4" });
    enter(game);
    expect(isHunter(game, guard.uid)).toBe(true);
    expect(isHunter(game, official.uid)).toBe(false);
    expect(enemyForecast(game.state, guard.uid)).toMatchObject({ why: "hunts", to: "C2" });

    // One from the Barracks, and one drawn as an encounter.
    const known = game.state.enemies.map((e) => e.uid);
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    game.choose("spider", "move:E4");
    endTurn(game);
    endTurn(game);
    const later = game.state.enemies.filter(
      (e) => e.defId === "imperial-guard" && !known.includes(e.uid),
    );
    expect(later).toHaveLength(3);
    expect(later.every((e) => isHunter(game, e.uid))).toBe(true);
    expect(game.state.enemies.find((e) => e.uid === guard.uid)?.location).toBe("C2");
  });
});

describe("Barlo, once convinced", () => {
  const joined = () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    game.debug({ op: "reveal", cell: "A1" });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "location:convince");
    game.choose("spider", "choice:will");
    roll(game);
    const barlo = rogue(game, "spider").inPlay.find(
      (c) => game.state.cards[c.uid]?.defId === "barlo",
    );
    if (!barlo) throw new Error("Barlo isn't in play");
    return { game, uid: barlo.uid };
  };

  it("is in play, ready and at no cost, for the rogue who convinced him", () => {
    const { game, uid } = joined();
    expect(rogue(game, "spider")).toMatchObject({ withBarlo: true, gear: 5 });
    expect(cardState(game, "spider", "barlo")).toMatchObject({ status: "ready" });
    expect(rogue(game, "lydia").inPlay).toEqual([]);
    expect(setAsideIds(game)).not.toContain("barlo");
    expect(zoneOf(game.state, uid)).toEqual(inPlayOf("spider"));
    expect(misplacedCard(game.state)).toBeNull();
    expect(checkMoves(game.state)).toBeNull();
  });

  it("isn't there for a rogue who fails to convince him", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    game.debug({ op: "reveal", cell: "A1" });
    game.debug({ op: "forceDice", values: [1, 1] });
    game.choose("spider", "location:convince");
    game.choose("spider", "choice:will");
    roll(game);
    expect(rogue(game, "spider").inPlay).toEqual([]);
    expect(setAsideIds(game)).toContain("barlo");
  });

  it("picks a lock for 1 gear and no action, then waits for the next round", () => {
    const { game, uid } = joined();
    const { actionsLeft } = rogue(game, "spider");
    const before = locks(game, "A1");
    game.choose("spider", `ability:${uid}:pick`);
    game.choose("spider", "choice:A1");
    game.debug({ op: "forceDice", values: [6, 6] });
    roll(game);
    expect(locks(game, "A1")).toBe(before - 1);
    expect(rogue(game, "spider")).toMatchObject({ gear: 4, actionsLeft });
    expect(optionIds(game, "spider")).not.toContain(`ability:${uid}:pick`);
    expect(rogue(game, "spider").inPlay[0]?.exhausted).toBe(true);
    endTurn(game);
    endTurn(game);
    passWindows(game);
    expect(game.state.round).toBe(2);
    expect(rogue(game, "spider").inPlay.find((c) => c.uid === uid)?.exhausted).toBe(false);
  });

  it("can't be used without the gear", () => {
    const { game, uid } = joined();
    game.debug({ op: "setGear", rogue: "spider", value: 0 });
    expect(optionIds(game, "spider")).not.toContain(`ability:${uid}:pick`);
    expect(cardState(game, "spider", "barlo")).toMatchObject({
      status: "blocked",
      reason: { kind: "notEnoughGear", need: 1, have: 0 },
      plain: "Needs 1 gear",
      detail: "Barlo, Old Thief costs 1 gear to use, and Spider has 0.",
    });
  });
});

describe("Barracks", () => {
  const enter = (game: Game) => {
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    game.debug({ op: "reveal", cell: "D4" });
    game.choose("spider", "move:E4");
  };
  const guardsAt = (game: Game, cell: string) =>
    game.state.enemies.filter((e) => e.defId === "imperial-guard" && e.location === cell);

  it("brings in two set-aside guards, and leaves the encounter deck and any other guard alone", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    const { encounterDeck, encounterDiscard } = structuredClone(game.state);
    const logFrom = game.state.log.length;
    enter(game);
    expect(guardsAt(game, "E4")).toHaveLength(2);
    expect(guardsAt(game, "E4").every((g) => game.state.cards[g.uid]?.scenario)).toBe(true);
    expect(guardsAt(game, "A1")).toHaveLength(1);
    expect(setAsideIds(game)).toEqual(["varick", ...guardIds(2), "barlo"]);
    expect(game.state.encounterDeck).toEqual(encounterDeck);
    expect(game.state.encounterDiscard).toEqual(encounterDiscard);
    expect(game.state.log.slice(logFrom).some((e) => e.type === "shuffled")).toBe(false);
    expect(misplacedCard(game.state)).toBeNull();
    expect(checkMoves(game.state)).toBeNull();
  });

  it("has one of its guards removed from the game once defeated", () => {
    const game = newGame();
    enter(game);
    const [guard] = guardsAt(game, "E4");
    if (!guard) throw new Error("no guard");
    guard.damage = enemyHealth(game.state, guard) - 1;
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", `attack:${guard.uid}`);
    roll(game);
    expect(game.state.removed).toEqual([guard.uid]);
    expect(game.state.encounterDiscard).not.toContain(guard.uid);
  });

  it("can be raided once for the group, with no guard there or by a hidden rogue", () => {
    const game = newGame();
    enter(game);
    expect(optionIds(game, "spider")).not.toContain("location:raid");
    rogue(game, "spider").hidden = true;
    game.debug({ op: "setGear", rogue: "spider", value: 0 }); // offers the options afresh
    game.choose("spider", "location:raid");
    expect(rogue(game, "spider").gear).toBe(3);
    expect(game.state.bonusXp).toBe(1);
    expect(optionIds(game, "spider")).not.toContain("location:raid");
  });
});

describe("Holding Cells", () => {
  const visit = () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
    game.debug({ op: "setGear", rogue: "spider", value: 0 });
    return game;
  };

  it("gives 4 gear for an action, with no test", () => {
    const game = visit();
    game.choose("spider", "location:take");
    expect(pending(game).kind).toBe("choice");
    game.choose("spider", "choice:gear");
    expect(rogue(game, "spider")).toMatchObject({ gear: 4, actionsLeft: 3 });
    expect(game.state.log.some((e) => e.type === "testStarted")).toBe(false);
  });

  it("or draws an item from the deck, which is shuffled", () => {
    const game = visit();
    game.choose("spider", "location:take");
    const items = pending(game).options.filter((o) => o.card !== undefined);
    const inDeck = rogue(game, "spider").deck.filter((uid) => {
      const def = defOf(game.state, uid);
      return def.category === "player" && def.type === "item";
    });
    expect(items.map((o) => o.card)).toEqual(inDeck);
    const uid = items[0]?.card as number;
    game.choose("spider", items[0]?.id as string);
    expect(rogue(game, "spider").hand).toContain(uid);
    expect(rogue(game, "spider").gear).toBe(0);
    expect(game.state.log.at(-1)).toMatchObject({ type: "shuffled" });
  });

  it("can be used once a game by each rogue", () => {
    const game = visit();
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "C1" });
    game.choose("spider", "location:take");
    game.choose("spider", "choice:gear");
    expect(optionIds(game, "spider")).not.toContain("location:take");
    endTurn(game);
    expect(optionIds(game, "lydia")).toContain("location:take");
  });
});

describe("Cell Block Gate", () => {
  const atGate = (id = "spider") => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: id, cell: "D2" });
    return game;
  };

  it("discards the top card of the deck of a rogue who ends their turn there, and no one else's", () => {
    const game = atGate();
    const top = topOf(game.state, deckOf("spider"));
    const lydias = rogue(game, "lydia").deck.length;
    endTurn(game);
    expect(rogue(game, "spider").discard).toEqual([top]);
    endTurn(game);
    expect(rogue(game, "lydia").deck.length).toBeGreaterThanOrEqual(lydias - 1); // Refresh's draw
    expect(rogue(game, "lydia").discard).toEqual([]);
  });

  it("does nothing on a turn that is held, only once it is taken and ended", () => {
    const game = atGate();
    game.choose("spider", "hold");
    expect(rogue(game, "spider").discard).toEqual([]);
    endTurn(game); // Lydia's
    expect(game.state.activeRogue).toBe("spider");
    endTurn(game);
    expect(rogue(game, "spider").discard).toHaveLength(1);
  });

  it("does nothing with an empty deck: it isn't a draw", () => {
    const game = atGate();
    for (const uid of cardsIn(game.state, deckOf("spider"))) {
      moveCard(game.state, uid, { kind: "discard", rogue: "spider" });
    }
    const { discard, health } = structuredClone(rogue(game, "spider"));
    endTurn(game);
    expect(rogue(game, "spider")).toMatchObject({ discard, health });
    expect(game.state.log.some((e) => e.type === "fatigue")).toBe(false);
  });

  it("comes after an injury's test", () => {
    const game = atGate();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    expect(pending(game).kind).toBe("test");
    expect(rogue(game, "spider").discard).toEqual([]);
    roll(game);
    passWindows(game);
    expect(rogue(game, "spider").discard).toHaveLength(1);
  });
});

describe("Patrol Route", () => {
  const guards = (game: Game) => game.state.enemies.filter((e) => e.defId === "imperial-guard");

  /** Spider walks from the Cell Block Gate, unlocked, into a passage. */
  const enter = (game: Game, cell: string) => {
    game.debug({ op: "setLocks", cell: "D2", locks: 0 });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D2" });
    game.choose("spider", `move:${cell}`);
  };

  it("puts a set-aside guard into play without touching the encounter deck", () => {
    const game = newGame();
    // Every guard in the encounter deck is already in the discard pile.
    for (const uid of cardsIn(game.state, ENCOUNTER_DECK)) {
      if (game.state.cards[uid]?.defId === "imperial-guard") {
        moveCard(game.state, uid, ENCOUNTER_DISCARD);
      }
    }
    const deck = [...game.state.encounterDeck];
    const discard = [...game.state.encounterDiscard];
    const logFrom = game.state.log.length;

    enter(game, "C2"); // the fixed map's Patrol Route
    const [guard] = guards(game);
    if (!guard) throw new Error("no guard");
    expect(guards(game).map((g) => g.location)).toEqual(["C2"]);
    expect(game.state.cards[guard.uid]?.scenario).toBe(true);
    expect(setAsideIds(game)).toEqual(["varick", ...guardIds(3), "barlo"]);
    expect(game.state.encounterDeck).toEqual(deck);
    expect(game.state.encounterDiscard).toEqual(discard);
    expect(game.state.log.slice(logFrom).some((e) => e.type === "shuffled")).toBe(false);
    expect(misplacedCard(game.state)).toBeNull();
    expect(checkMoves(game.state)).toBeNull();
  });

  it("brings a guard for each copy revealed", () => {
    const game = newGame({
      pools: {
        // C2 and D3, both next to the Cell Block Gate, are Patrol Routes.
        passages: [
          "empty-hall",
          "trapped-hallway",
          "patrol-route",
          "sudden-portcullis",
          "patrol-route",
          "trapped-hallway",
          "empty-hall",
          "sudden-portcullis",
        ],
      },
    });
    const deck = [...game.state.encounterDeck];
    enter(game, "C2");
    enter(game, "D3");
    expect(guards(game).map((g) => g.location)).toEqual(["C2", "D3"]);
    // The Barracks' two are still there for it.
    expect(setAsideIds(game)).toEqual(["varick", ...guardIds(2), "barlo"]);
    expect(game.state.encounterDeck).toEqual(deck);
  });

  it("a defeated patrol guard is removed from the game and counts as a human killed", () => {
    const game = newGame();
    enter(game, "C2");
    const [guard] = guards(game);
    if (!guard) throw new Error("no guard");
    guard.damage = enemyHealth(game.state, guard) - 1;
    game.debug({ op: "forceDice", values: [6, 6] }); // double 6s always succeed
    game.choose("spider", `attack:${guard.uid}`);
    roll(game);
    expect(game.state.defeated).toEqual([guard.uid]);
    expect(game.state.removed).toEqual([guard.uid]);
    expect(game.state.encounterDiscard).not.toContain(guard.uid);
    expect(game.state.encounterDeck).not.toContain(guard.uid);
    expect(game.state.humansKilled).toBe(1);
  });
});

describe("Alarm thresholds", () => {
  const varicks = (game: Game) => game.state.enemies.filter((e) => e.defId === "varick");
  const raise = (game: Game, amount: number) => runSync(raiseAlarm(game.state, amount));

  it("Alarm 10 puts Varick into play in the Front Office, which stays face down", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "setAlarm", value: 9 });
    endTurn(game);
    endTurn(game); // the threat phase raises the Alarm to 10
    expect(game.state.alarm).toBe(10);
    const [varick] = varicks(game);
    if (!varick) throw new Error("no Varick");
    expect(varick.location).toBe("B4");
    expect(enemyHealth(game.state, varick)).toBe(8); // 4 + 2 per rogue
    expect(setAsideIds(game)).not.toContain("varick");
    expect(game.state.locations.find((l) => l.cell === "B4")?.revealed).toBe(false);
    expect(game.state.log).toContainEqual({ type: "alarmThreshold", level: 10 });
  });

  it("goes off once, however high the Alarm goes or however often it passes 10", () => {
    const game = newGame();
    game.debug({ op: "setAlarm", value: 9 });
    raise(game, 1);
    expect(varicks(game)).toHaveLength(1);
    // Set Varick aside again: a second firing would bring him back.
    const [varick] = varicks(game);
    if (!varick) throw new Error("no Varick");
    game.state.enemies = [];
    game.state.setAside.push(varick.uid);
    raise(game, 5);
    game.debug({ op: "setAlarm", value: 9 });
    raise(game, 1);
    expect(varicks(game)).toHaveLength(0);
    expect(game.state.alarmThresholdsReached).toEqual([10]);
    const fired = game.state.log.filter((e) => e.type === "alarmThreshold" && e.level === 10);
    expect(fired).toHaveLength(1);
  });

  it("goes off when the Alarm jumps past 10", () => {
    const game = newGame();
    game.debug({ op: "setAlarm", value: 9 });
    raise(game, 2);
    expect(game.state.alarm).toBe(11);
    expect(varicks(game).map((e) => e.location)).toEqual(["B4"]);
  });

  it("leaves Varick where he is if the Front Office already brought him in", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C4" });
    game.debug({ op: "setLocks", cell: "B4", locks: 0 });
    game.choose("spider", "move:B4");
    const [varick] = varicks(game);
    if (!varick) throw new Error("no Varick");
    varick.location = "C4";
    game.debug({ op: "setAlarm", value: 9 });
    raise(game, 1);
    expect(varicks(game).map((e) => e.location)).toEqual(["C4"]);
    expect(game.state.alarmThresholdsReached).toEqual([10]);
  });

  it("doesn't bring back a Varick who was defeated", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    const [varick] = varicks(game);
    if (!varick) throw new Error("no Varick");
    varick.damage = 7;
    game.debug({ op: "forceDice", values: [6, 6] }); // 12 + Might 3 vs 8
    game.choose("spider", `attack:${varick.uid}`);
    roll(game);
    expect(game.state.defeated).toEqual([varick.uid]);
    game.debug({ op: "setAlarm", value: 9 });
    raise(game, 1);
    expect(varicks(game)).toHaveLength(0);
  });

  it("a debug Alarm set doesn't go off by itself, but the next rise catches it up", () => {
    const game = newGame();
    game.debug({ op: "setAlarm", value: 12 });
    expect(varicks(game)).toHaveLength(0);
    expect(game.state.alarmThresholdsReached).toEqual([]);
    raise(game, 1);
    expect(varicks(game).map((e) => e.location)).toEqual(["B4"]);
    expect(game.state.alarmThresholdsReached).toEqual([10]);
  });
});

describe("Alarm 20", () => {
  const SECURITY = ["heightened-security", "heightened-security"];

  it("kills every rogue still in the scenario, and ends the game", () => {
    const game = newGame({ encounters: SECURITY });
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "E4" });
    game.debug({ op: "setAlarm", value: 19 });
    endTurn(game);
    endTurn(game);
    // Nothing was asked: it isn't damage to answer.
    expect(game.over).toBe(true);
    expect(game.state.result).toMatchObject({ escaped: [], dead: ["spider", "lydia"] });
    expect(game.state.log.some((e) => e.type === "damage")).toBe(false);
    expect(game.state.log.some((e) => e.type === "encounterDrawn")).toBe(false);
    // The threat phase goes no further than the Alarm.
    expect(game.state.log.findLast((e) => e.type === "threatStep")).toMatchObject({
      step: "alarm",
    });
  });

  it("ends the game when an Imperial Official attacks a rogue who is leaving, before they have moved", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    for (const defId of ["imperial-official", "imperial-guard"])
      game.debug({ op: "spawnEnemy", defId, cell: "B1" });
    game.debug({ op: "setAlarm", value: 19 });
    const from = game.state.log.length;
    game.choose("spider", "move:B2");
    expect(game.over).toBe(true);
    expect(game.state.result).toMatchObject({ escaped: [], dead: ["spider", "lydia"] });
    const events = game.state.log.slice(from);
    // The guard, next in line, has nobody left to attack.
    expect(events.filter((e) => e.type === "enemyAttacked")).toHaveLength(1);
    for (const type of ["moved", "revealed", "damage", "threatStep"])
      expect(
        events.some((e) => e.type === type),
        type,
      ).toBe(false);
  });

  it("spares a rogue who has escaped, and settles the objectives as any death does", () => {
    const game = newGame({ encounters: SECURITY });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B4" });
    game.debug({ op: "setLocks", cell: "B4", locks: 0 });
    game.debug({ op: "setLocks", cell: "A4", locks: 0 });
    game.choose("spider", "move:A4");
    game.debug({ op: "setAlarm", value: 19 });
    endTurn(game);
    expect(game.state.result).toMatchObject({ escaped: ["spider"], dead: ["lydia"] });
    const standing = (id: string) =>
      game.state.result?.objectives.find((o) => o.id === id)?.standing;
    expect(standing("escape")).toBe("done");
    expect(standing("escape-all")).toBe("lost");
  });

  it("ends the game on a rogue's own turn too (Trapped Hallway)", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "setAlarm", value: 19 });
    game.debug({ op: "forceDice", values: [1, 1] });
    game.choose("spider", "move:B2");
    passWindows(game);
    expect(game.over).toBe(true);
    expect(game.state.result?.dead).toEqual(["spider", "lydia"]);
  });
});

describe("scenario cards", () => {
  function defeatAt(game: ReturnType<typeof newGame>, defId: string) {
    game.debug({ op: "spawnEnemy", defId, cell: "B1" });
    const enemy = game.state.enemies.find((e) => e.defId === defId);
    if (!enemy) throw new Error(`no ${defId}`);
    enemy.damage = enemyHealth(game.state, enemy) - 1;
    game.debug({ op: "forceDice", values: [6, 6] }); // double 6s always succeed
    game.choose("spider", `attack:${enemy.uid}`);
    roll(game);
    return enemy.uid;
  }

  it("a defeated set-aside enemy is removed from the game, not discarded", () => {
    const game = newGame();
    const uid = defeatAt(game, "varick");
    expect(game.state.removed).toEqual([uid]);
    expect(game.state.encounterDiscard).not.toContain(uid);
    expect(game.state.defeated).toEqual([uid]);
  });

  it("a defeated encounter enemy goes to the encounter discard as before", () => {
    const game = newGame();
    const uid = defeatAt(game, "imperial-guard");
    expect(game.state.encounterDiscard).toContain(uid);
    expect(game.state.removed).toEqual([]);
  });

  it("a removed scenario card never comes back when the encounter deck is reshuffled", () => {
    const game = newGame();
    const uid = defeatAt(game, "varick");
    // Empty the deck into the discard pile, so the next draw reshuffles it.
    game.state.encounterDiscard.push(...game.state.encounterDeck);
    game.state.encounterDeck = [];
    passWindows(game);
    endTurn(game);
    endTurn(game); // threat phase: both rogues draw from the reshuffled deck
    expect(game.state.encounterDeck).not.toContain(uid);
    expect(game.state.encounterDiscard).not.toContain(uid);
    expect(game.state.enemies.map((e) => e.uid)).not.toContain(uid);
    expect(game.state.removed).toEqual([uid]);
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
    roll(game);
    game.choose("spider", "draw");
    endTurn(game);
    game.choose("lydia", "draw");
    endTurn(game);
    const replayed = Game.replay(game.setup, game.commands);
    expect(replayed.snapshot()).toEqual(game.snapshot());
  });

  it("exports a replay that survives JSON and rebuilds the same state", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "setAlarm", value: 4 });
    game.debug({ op: "forceDice", values: [6, 5] });
    game.choose("spider", "pickLock:B1");
    roll(game);
    game.choose("spider", "draw");
    endTurn(game);
    game.choose("lydia", "draw");
    endTurn(game);
    const json = JSON.stringify(toReplay(game));
    const { game: rebuilt, applied, divergence } = rebuildGame(parseReplay(JSON.parse(json)));
    expect(divergence).toBeNull();
    expect(applied).toBe(game.commands.length);
    expect(rebuilt.commands).toEqual(game.commands);
    expect(rebuilt.snapshot()).toEqual(game.snapshot());
  });

  it("stops where a replay diverges, saying which command and what was offered instead", () => {
    const game = newGame();
    // Both rogues kept their hands: two commands before the first turn.
    game.choose("spider", "draw");
    game.choose("spider", "draw");
    const replay = toReplay(game);
    const bad = { type: "choose", player: "spider", option: "nonsense" } as const;
    replay.commands.splice(3, 0, bad);
    const partial = Game.replay(game.setup, game.commands.slice(0, 3));
    const { game: rebuilt, applied, divergence } = rebuildGame(replay);
    expect(applied).toBe(3);
    expect(rebuilt.snapshot()).toEqual(partial.snapshot());
    expect(divergence?.at).toBe(4);
    expect(divergence?.total).toBe(5);
    expect(divergence?.command).toEqual(bad);
    expect(divergence?.error).toMatch(/nonsense/);
    expect(divergence?.offered?.kind).toBe("action");
    expect(divergence?.offered?.options.map((o) => o.id)).toContain("draw");
    expect(divergence?.message).toMatch(/^Replay diverged at command 4 of 5: /);
  });

  it("rejects data that isn't a replay", () => {
    expect(() => parseReplay(null)).toThrow();
    expect(() => parseReplay({ setup: { seed: 1, rogues: ["spider"] } })).toThrow(/command list/);
    expect(() => parseReplay({ setup: { rogues: [] }, commands: [] })).toThrow(/seed/);
    expect(() =>
      parseReplay({ setup: { seed: 1, rogues: ["spider"] }, commands: [{ type: "undo" }] }),
    ).toThrow(/Command 1/);
  });

  it("player views hide the other decks, the seed and unrevealed locations", () => {
    const game = newGame();
    const view = viewFor(game.state, "spider");
    expect(view.rng).toBe(0);
    expect(view.rogues[1]?.deck).toHaveLength(rogue(game, "lydia").deck.length);
    expect(view.rogues[1]?.deck.every((uid) => uid === HIDDEN_CARD)).toBe(true);
    expect(view.encounterDeck.every((uid) => uid === HIDDEN_CARD)).toBe(true);
    expect(view.locations.find((l) => l.cell === "A1")?.front).toBe("");
  });

  it("player views show your own hand and hide the other rogue's", () => {
    const game = newGame();
    const view = viewFor(game.state, "spider");
    expect(view.rogues[0]?.hand).toEqual(game.state.rogues[0]?.hand);
    expect(view.rogues[1]?.hand).toHaveLength(game.state.rogues[1]?.hand.length ?? -1);
    expect(view.rogues[1]?.hand.every((uid) => uid === HIDDEN_CARD)).toBe(true);
  });

  it("player views drop another rogue's card options from a pending prompt", () => {
    const game = newGame();
    endTurn(game);
    const lydiaOptions = game.state.pending?.options ?? [];
    expect(lydiaOptions.some((o) => o.card !== undefined)).toBe(true);
    const view = viewFor(game.state, "spider");
    expect(view.pending?.options.some((o) => o.card !== undefined)).toBe(false);
    expect(viewFor(game.state, "lydia").pending?.options).toEqual(lydiaOptions);
  });
});

describe("zones and moves", () => {
  type Move = Extract<GameEvent, { type: "cardMoved" }>;
  const moves = (events: GameEvent[]) => events.filter((e): e is Move => e.type === "cardMoved");
  /** The events one command logs. */
  const during = (game: Game, act: () => void): GameEvent[] => {
    const from = game.state.log.length;
    act();
    return game.state.log.slice(from);
  };

  it("deals the opening hands as the game's first moves", () => {
    const game = newGame();
    const opening = game.state.log.slice(
      0,
      game.state.log.findIndex((e) => e.type === "roundStarted"),
    );
    for (const id of ["spider", "lydia"]) {
      const dealt = moves(opening).filter((m) => m.to.kind === "hand" && m.to.rogue === id);
      expect(dealt).toHaveLength(5);
      expect(dealt.every((m) => m.from.kind === "deck" && m.from.rogue === id)).toBe(true);
      expect(rogue(game, id).hand.slice(0, 5)).toEqual(dealt.map((m) => m.card));
    }
    expect(checkMoves(game.state)).toBeNull();
  });

  it("a draw takes the turn, spends an action, then makes one move from the top of the deck to the hand, naming the card", () => {
    const game = newGame();
    const top = topOf(game.state, deckOf("spider"));
    const events = during(game, () => game.choose("spider", "draw"));
    expect(events).toEqual([
      { type: "turnTaken", rogue: "spider" },
      { type: "actionsSpent", rogue: "spider", amount: 1 },
      { type: "cardMoved", card: top, from: deckOf("spider"), to: handOf("spider") },
    ]);
    expect(rogue(game, "spider").hand.at(-1)).toBe(top);
  });

  it("a played card logs why, then its move", () => {
    const game = newGame();
    const crowbar = inHand(game, "spider", "crowbar");
    const item = during(game, () => game.choose("spider", `play:${crowbar}`));
    expect(item.filter((e) => e.type !== "gear")).toEqual([
      { type: "turnTaken", rogue: "spider" },
      { type: "actionsSpent", rogue: "spider", amount: 1 },
      { type: "played", rogue: "spider", card: crowbar },
      { type: "cardMoved", card: crowbar, from: handOf("spider"), to: inPlayOf("spider") },
    ]);
    const cache = inHand(game, "spider", "hidden-cache");
    const event = during(game, () => game.choose("spider", `play:${cache}`));
    expect(event.slice(0, 3)).toEqual([
      { type: "actionsSpent", rogue: "spider", amount: 1 },
      { type: "played", rogue: "spider", card: cache },
      { type: "cardMoved", card: cache, from: handOf("spider"), to: discardOf("spider") },
    ]);
  });

  it("scrapping a card is an action spent, then a move to the discard pile with nothing to say why", () => {
    const game = newGame();
    const shiv = inHand(game, "spider", "shiv");
    const events = during(game, () => game.choose("spider", `scrap:${shiv}`));
    expect(events.slice(0, 3)).toEqual([
      { type: "turnTaken", rogue: "spider" },
      { type: "actionsSpent", rogue: "spider", amount: 1 },
      { type: "cardMoved", card: shiv, from: handOf("spider"), to: discardOf("spider") },
    ]);
  });

  it("an enemy appears as a move to its cell and leaves from the cell it stands in", () => {
    const game = newGame();
    const spawned = during(game, () =>
      game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
    );
    const guard = game.state.enemies[0]?.uid as number;
    expect(spawned).toEqual([
      { type: "cardMoved", card: guard, from: ENCOUNTER_DECK, to: { kind: "enemies", cell: "B1" } },
    ]);
    const killed: GameEvent[] = [];
    for (let i = 0; i < 4 && game.state.enemies.length > 0; i++) {
      game.debug({ op: "forceDice", values: [6, 6] });
      killed.push(
        ...during(game, () => {
          game.choose("spider", `attack:${guard}`);
          passWindows(game);
        }),
      );
    }
    const defeat = killed.findIndex((e) => e.type === "enemyDefeated");
    expect(killed.slice(defeat, defeat + 2)).toEqual([
      { type: "enemyDefeated", enemy: guard, killed: true },
      {
        type: "cardMoved",
        card: guard,
        from: { kind: "enemies", cell: "B1" },
        to: ENCOUNTER_DISCARD,
      },
    ]);
  });

  it("an empty encounter deck takes back its discard pile, card by card, and is shuffled", () => {
    const game = newGame();
    for (const uid of cardsIn(game.state, ENCOUNTER_DECK)) {
      moveCard(game.state, uid, ENCOUNTER_DISCARD);
    }
    const from = game.state.log.length;
    endTurn(game);
    endTurn(game);
    passWindows(game);
    const events = game.state.log.slice(from);
    const refill = moves(events).filter((m) => m.to.kind === "encounterDeck");
    expect(refill).toHaveLength(23);
    expect(refill.every((m) => m.from.kind === "encounterDiscard")).toBe(true);
    expect(events).toContainEqual({ type: "shuffled", zone: ENCOUNTER_DECK });
    expect(checkMoves(game.state)).toBeNull();
  });

  it("refuses a move from a zone the card isn't in, and a move to where it already is", () => {
    const game = newGame();
    const shiv = inHand(game, "spider", "shiv");
    expect(() => moveCard(game.state, shiv, discardOf("spider"), inPlayOf("spider"))).toThrow(
      /spider's hand, not spider's inPlay/,
    );
    expect(() => moveCard(game.state, shiv, handOf("spider"))).toThrow(/already in/);
    expect(zoneOf(game.state, shiv)).toEqual(handOf("spider"));
  });

  it("a card that changes zone without a move is caught", () => {
    const game = newGame();
    expect(checkMoves(game.state)).toBeNull();
    const spider = rogue(game, "spider");
    spider.discard.push(spider.hand.pop() as number);
    expect(misplacedCard(game.state)).toBeNull();
    expect(checkMoves(game.state)).toMatch(/its moves end in/);
    spider.hand.push(spider.discard.at(-1) as number);
    expect(misplacedCard(game.state)).toMatch(/is in .*hand.*discard/);
  });

  it("debug changes move cards like any rule, and log the copies they make", () => {
    const game = newGame();
    // Spider's deck holds two Cool Heads: the third is a new copy.
    game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    const created = during(game, () =>
      game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" }),
    );
    const copy = game.state.cards.length - 1;
    expect(created).toEqual([{ type: "cardCreated", card: copy, zone: handOf("spider") }]);
    game.debug({ op: "discardCard", rogue: "lydia", defId: "lure" });
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "A2" });
    expect(misplacedCard(game.state)).toBeNull();
    expect(checkMoves(game.state)).toBeNull();
  });

  it("a rogue's deck is shown in deck-list order, their discard pile in the order cards arrived", () => {
    const game = newGame();
    const deck = rogue(game, "spider").deck;
    const contents = deckContents(game.state, "spider");
    expect(contents).toEqual([...deck].sort((a, b) => a - b));
    expect(contents).not.toEqual(deck);
    expect(deckCount(game.state, "spider")).toBe(deck.length);
    const shiv = inHand(game, "spider", "shiv");
    const crowbar = inHand(game, "spider", "crowbar");
    game.choose("spider", `scrap:${shiv}`);
    game.choose("spider", `scrap:${crowbar}`);
    expect(discardPile(game.state, "spider")).toEqual([shiv, crowbar]);
    expect(discardCount(game.state, "spider")).toBe(2);
  });

  it("a view shows your own deck's cards without their order", () => {
    const game = newGame();
    const view = viewFor(game.state, "spider");
    expect(view.rogues[0]?.deck).toEqual(deckContents(game.state, "spider"));
    expect(view.rogues[0]?.deck).not.toEqual(rogue(game, "spider").deck);
  });

  it("a view hides the card in another rogue's draws, and shows it once it is played", () => {
    const game = newGame();
    game.choose("spider", "draw");
    const crowbar = inHand(game, "spider", "crowbar");
    game.choose("spider", `play:${crowbar}`);
    const drawsOf = (viewer: string) =>
      moves(viewFor(game.state, viewer).log).filter(
        (m) => m.from.kind === "deck" && m.from.rogue === "spider",
      );
    expect(drawsOf("spider").every((m) => m.card !== HIDDEN_CARD)).toBe(true);
    expect(drawsOf("lydia").length).toBeGreaterThan(5);
    expect(drawsOf("lydia").every((m) => m.card === HIDDEN_CARD)).toBe(true);
    const played = moves(viewFor(game.state, "lydia").log).at(-1) as Move;
    expect(played.card).toBe(crowbar);
    expect(seesMove(played, "lydia")).toBe(true);
  });
});

describe("discardCard", () => {
  it("puts a card on a discard pile, which Cool Head can shuffle back", () => {
    const game = newGame();
    game.debug({ op: "discardCard", rogue: "spider", defId: "skillful" });
    const discard = rogue(game, "spider").discard;
    expect(discard.map((uid) => game.state.cards[uid]?.defId)).toEqual(["skillful"]);
    game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    game.choose("spider", `play:${inHand(game, "spider", "cool-head")}`);
    onlyAnswer(game);
    expect(pending(game).options).toMatchObject([
      { id: "choice:cards", pick: discard, pickMax: 1 },
    ]);
  });
});

describe("Cool Head", () => {
  /** Spider plays it on Lydia's discard pile, which holds these cards. */
  function played(...discards: string[]) {
    const game = newGame();
    for (const defId of discards) game.debug({ op: "discardCard", rogue: "lydia", defId });
    game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    game.choose("spider", `play:${inHand(game, "spider", "cool-head")}`);
    onlyAnswer(game);
    const lydia = rogue(game, "lydia");
    return { game, lydia, pile: [...lydia.discard], deck: lydia.deck.length };
  }
  const FOUR = ["shiv", "lockpicks", "lure", "silent-boots"];

  it("asks once, for up to three cards of the pile chosen", () => {
    const { game, pile } = played(...FOUR);
    expect(pending(game)).toMatchObject({
      kind: "choice",
      players: ["spider"],
      message: "Shuffle up to 3 cards back",
      options: [{ id: "choice:cards", label: "Shuffle back", pick: pile, pickMax: 3 }],
    });
    expect(() => game.choose("spider", "choice:cards", pile)).toThrow(/at most 3/);
    expect(pending(game).options[0]?.pick).toEqual(pile);
  });

  it("shuffles back none, one or three, in one answer, whatever order they are named in", () => {
    for (const n of [0, 1, 3]) {
      const { game, lydia, pile, deck } = played(...FOUR);
      const picked = pile.slice(0, n);
      game.choose("spider", "choice:cards", picked);
      expect(pending(game).kind).toBe("action");
      expect(lydia.discard).toEqual(pile.slice(n));
      expect(lydia.deck).toHaveLength(deck + n);
      const again = played(...FOUR);
      again.game.choose("spider", "choice:cards", picked.toReversed());
      expect(again.lydia.deck).toEqual(lydia.deck);
      expect(misplacedCard(game.state)).toBeNull();
    }
  });

  it("asks for no more than a small pile holds", () => {
    const { game, lydia, pile } = played("shiv", "lockpicks");
    expect(pending(game)).toMatchObject({
      message: "Shuffle up to 2 cards back",
      options: [{ pickMax: 2 }],
    });
    game.choose("spider", "choice:cards", pile);
    expect(lydia.discard).toEqual([]);
  });
});

describe("injuries", () => {
  it("giveInjury puts an injury into play, and First Aid treats it on an ally", () => {
    const game = newGame();
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    game.debug({ op: "setHealth", rogue: "lydia", value: 4 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "first-aid" });
    const injury = rogue(game, "lydia").inPlay[0]?.uid as number;
    expect(game.state.cards[injury]?.defId).toBe("sprained-ankle");
    game.choose("spider", `play:${inHand(game, "spider", "first-aid")}`);
    // Lydia is the only rogue here who needs treatment.
    expect(optionIds(game)).toEqual(["choice:lydia"]);
    onlyAnswer(game);
    expect(optionIds(game)).toEqual(["choice:heal", `choice:${injury}`]);
    game.choose("spider", `choice:${injury}`);
    expect(rogue(game, "lydia").inPlay).toHaveLength(0);
    expect(rogue(game, "lydia").health).toBe(4);
  });

  it("giveInjury refuses a card that isn't an injury", () => {
    const game = newGame();
    expect(() => game.debug({ op: "giveInjury", rogue: "lydia", defId: "encumbered" })).toThrow();
  });
});

describe("Sprained Ankle", () => {
  /** Both rogues in A2 (Empty Hall), with A1 unlocked and face up, so they can walk between them with nothing set off. */
  function openPath(): Game {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "A2" });
    game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    game.debug({ op: "reveal", cell: "A1" });
    return game;
  }

  function sprained(): Game {
    const game = openPath();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    return game;
  }

  const moveOption = (game: Game, cell: string) =>
    pending(game).options.find((o) => o.id === `move:${cell}`);

  const ankleTests = (game: Game) =>
    game.state.log.filter((e) => e.type === "testStarted" && e.test.label === "Sprained Ankle");

  it("without it, moving costs 1 action", () => {
    const game = openPath();
    expect(moveOption(game, "A1")?.actionCost).toBe(1);
    game.choose("spider", "move:A1");
    expect(rogue(game, "spider").actionsLeft).toBe(3);
  });

  it("makes moving cost 2 actions, and the rogue can still act afterwards", () => {
    const game = sprained();
    expect(moveOption(game, "A1")?.actionCost).toBe(2);
    expect(pending(game).options.find((o) => o.id === "draw")?.actionCost).toBe(1);
    game.choose("spider", "move:A1");
    passWindows(game);
    expect(rogue(game, "spider").location).toBe("A1");
    expect(rogue(game, "spider").actionsLeft).toBe(2);
    expect(game.state.activeRogue).toBe("spider");
    const hand = rogue(game, "spider").hand.length;
    game.choose("spider", "draw");
    expect(rogue(game, "spider").hand).toHaveLength(hand + 1);
    expect(rogue(game, "spider").actionsLeft).toBe(1);
  });

  it("two moves use the whole turn, and a rogue who moved tests 10 Might at its end", () => {
    const game = sprained();
    game.choose("spider", "move:A1");
    passWindows(game);
    game.choose("spider", "move:A2");
    passWindows(game);
    expect(rogue(game, "spider").actionsLeft).toBe(0);
    game.debug({ op: "forceDice", values: [4, 2] }); // 6 + Might 3 = 9
    endTurn(game);
    expect(pending(game).trigger).toMatchObject({ test: { stats: ["might"], target: 10 } });
    roll(game);
    expect(game.state.activeRogue).toBe("lydia");
    expect(ankleTests(game)).toHaveLength(1);
    expect(rogue(game, "spider").inPlay).toHaveLength(1);
  });

  it("isn't offered as a Move with 1 action left", () => {
    const game = sprained();
    game.choose("spider", "draw");
    game.choose("spider", "draw");
    game.choose("spider", "draw");
    expect(rogue(game, "spider").actionsLeft).toBe(1);
    expect(optionIds(game).filter((id) => id.startsWith("move:"))).toEqual([]);
    expect(optionIds(game)).toContain("draw");
  });

  it("leaves moves that use no action free: Quick still moves for no action", () => {
    const game = openPath();
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "quick" });
    endTurn(game);
    passWindows(game);
    expect(game.state.activeRogue).toBe("lydia");
    const play = pending(game).options.find(
      (o) => o.id === `play:${inHand(game, "lydia", "quick")}`,
    );
    expect(play?.actionCost).toBe(0);
    game.choose("lydia", play?.id as string);
    game.choose("lydia", "choice:A1");
    passWindows(game);
    expect(rogue(game, "lydia").location).toBe("A1");
    expect(rogue(game, "lydia").actionsLeft).toBe(4);
  });

  it("tests 8 Might at the end of a turn without moving, and a success discards it", () => {
    const game = sprained();
    const injury = rogue(game, "spider").inPlay[0]?.uid as number;
    game.debug({ op: "forceDice", values: [4, 1] }); // 5 + Might 3 = 8
    endTurn(game);
    expect(pending(game).trigger).toMatchObject({ test: { stats: ["might"], target: 8 } });
    roll(game);
    expect(ankleTests(game)).toHaveLength(1);
    expect(rogue(game, "spider").inPlay).toHaveLength(0);
    expect(game.state.encounterDiscard).toContain(injury);
    expect(game.state.activeRogue).toBe("lydia");
  });

  it("stays in play when the recovery test fails", () => {
    const game = sprained();
    const injury = rogue(game, "spider").inPlay[0]?.uid as number;
    game.debug({ op: "forceDice", values: [1, 2] }); // 3 + Might 3 = 6
    endTurn(game);
    passWindows(game);
    expect(ankleTests(game)).toHaveLength(1);
    expect(rogue(game, "spider").inPlay.map((c) => c.uid)).toEqual([injury]);
    expect(game.state.encounterDiscard).not.toContain(injury);
  });
});

describe("card states", () => {
  const stateOf = (game: Game, id: string, uid: number): CardState => {
    const found = cardStates(game.state, id).find((c) => c.uid === uid);
    if (!found) throw new Error(`No state for card ${uid}`);
    return found;
  };

  it("ready: a card with an option in the pending prompt", () => {
    const game = newGame();
    const cache = inHand(game, "spider", "hidden-cache");
    expect(stateOf(game, "spider", cache)).toMatchObject({
      status: "ready",
      options: [`play:${cache}`],
      zone: "hand",
      plain: "Ready to play",
    });
  });

  it("covers every card in hand and every ability in play", () => {
    const game = newGame();
    game.choose("spider", `play:${inHand(game, "spider", "lockpicks")}`);
    const states = cardStates(game.state, "spider");
    const spider = rogue(game, "spider");
    expect(states.filter((c) => c.zone === "hand").map((c) => c.uid)).toEqual(spider.hand);
    expect(states.filter((c) => c.zone === "inPlay")).toMatchObject([
      { uid: spider.inPlay[0]?.uid, ability: "pick", status: "ready" },
    ]);
  });

  it("waiting: Brute Force on your turn, with no attack, and on a lock pick", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "brute-force" });
    const brute = inHand(game, "spider", "brute-force");
    expect(stateOf(game, "spider", brute)).toMatchObject({
      status: "waiting",
      waitingFor: { trigger: "beforeTest", label: "an attack" },
      plain: "Waits for an attack",
    });
    game.choose("spider", "pickLock:B1");
    const during = stateOf(game, "spider", brute);
    expect(during).toMatchObject({ status: "waiting", waitingFor: { label: "an attack" } });
    expect(during.detail).toMatch(/This test is Spider's Pick a lock \(Dexterity vs 8\)/);
  });

  it("waiting: an item ability used in a window", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "good-luck-charm" });
    const charm = inHand(game, "spider", "good-luck-charm");
    game.choose("spider", `play:${charm}`);
    expect(stateOf(game, "spider", charm)).toMatchObject({
      status: "waiting",
      ability: "luck",
      waitingFor: { trigger: "beforeTest" },
    });
  });

  it("blocked, notYourTurn: another rogue's turn", () => {
    const game = newGame();
    const cache = inHand(game, "lydia", "hidden-cache");
    expect(stateOf(game, "lydia", cache)).toMatchObject({
      status: "blocked",
      reason: { kind: "notYourTurn", activeRogue: "spider" },
      plain: "Not your turn",
    });
  });

  it("blocked, noActionsLeft: the turn goes on with only free plays left", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    for (let i = 0; i < 4; i++) game.choose("spider", "draw");
    expect(game.state.activeRogue).toBe("spider"); // Quick is still playable
    const cache = inHand(game, "spider", "hidden-cache");
    expect(stateOf(game, "spider", cache)).toMatchObject({
      status: "blocked",
      reason: { kind: "noActionsLeft" },
    });
    expect(stateOf(game, "spider", inHand(game, "spider", "quick")).status).toBe("ready");
  });

  it("blocked, notEnoughGear: says what it costs, discount included, and what the rogue has", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    game.debug({ op: "setGear", rogue: "spider", value: 1 });
    const crowbar = inHand(game, "spider", "crowbar");
    expect(stateOf(game, "spider", crowbar)).toMatchObject({
      status: "blocked",
      reason: { kind: "notEnoughGear", need: 3, have: 1 },
      plain: "Needs 3 gear",
    });
    const smash = inHand(game, "spider", "smash-in-the-door");
    const state = stateOf(game, "spider", smash);
    expect(state).toMatchObject({ reason: { kind: "notEnoughGear", need: 3, have: 1 } });
    expect(state.detail).toBe("Smash in the Door costs 3 gear (4, less 1), and Spider has 1.");
  });

  it("blocked, exhausted: an item used this round", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "good-luck-charm" });
    const charm = inHand(game, "spider", "good-luck-charm");
    game.choose("spider", `play:${charm}`);
    game.choose("spider", "pickLock:B1");
    game.choose("spider", `ability:${charm}:luck`);
    roll(game);
    expect(stateOf(game, "spider", charm)).toMatchObject({
      status: "blocked",
      reason: { kind: "exhausted" },
      plain: "Exhausted until the next round",
    });
  });

  it("blocked, noUsesLeft: an item with no uses left", () => {
    const game = newGame();
    game.choose("spider", `play:${inHand(game, "spider", "lockpicks")}`);
    const lockpicks = rogue(game, "spider").inPlay[0];
    if (!lockpicks) throw new Error("no Lockpicks");
    lockpicks.usesLeft = 0;
    // Any debug change rebuilds the pending prompt from the edited state.
    game.debug({ op: "setGear", rogue: "spider", value: rogue(game, "spider").gear });
    expect(stateOf(game, "spider", lockpicks.uid)).toMatchObject({
      status: "blocked",
      reason: { kind: "noUsesLeft" },
    });
  });

  it("blocked, turnPhase: an action card while your own test waits for its roll", () => {
    const game = newGame();
    game.choose("spider", "pickLock:B1");
    expect(stateOf(game, "spider", inHand(game, "spider", "hidden-cache"))).toMatchObject({
      status: "blocked",
      reason: { kind: "turnPhase", phase: "turns", prompt: "test" },
    });
  });

  it("blocked, conditionNotMet: First Aid with no wounded rogue here", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "first-aid" });
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "C2" });
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    const aid = inHand(game, "spider", "first-aid");
    const state = stateOf(game, "spider", aid);
    expect(state).toMatchObject({
      status: "blocked",
      reason: { kind: "conditionNotMet" },
      plain: "No wounded rogue here",
    });
    expect(state.detail).toBe(
      "First Aid targets a Rogue at your location (B1) who is damaged or injured. Spider: 8/8 health, no injuries. Lydia is at C2.",
    );
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "B1" });
    expect(stateOf(game, "spider", aid).status).toBe("ready");
  });
});

describe("stopped by something in play", () => {
  const VARICK = "Varick, the Prison Warden";
  /** Spider on their turn with gear to spare, holding these cards, or with them in play. */
  function ready(cards: { hand?: string[]; inPlay?: string[] }): Game {
    const game = newGame();
    for (const defId of cards.inPlay ?? []) putInPlay(game, "spider", defId);
    for (const defId of cards.hand ?? []) {
      game.debug({ op: "giveCard", rogue: "spider", defId });
    }
    actions(game, 4);
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    return game;
  }
  /** Leaves Spider this many actions, and has the prompt offer what they pay for. */
  function actions(game: Game, left: number): void {
    rogue(game, "spider").actionsLeft = left;
    game.debug({ op: "setGear", rogue: "spider", value: rogue(game, "spider").gear });
  }
  /** Moves Spider to Empty Hall (A2). */
  function toHall(game: Game): void {
    game.debug({ op: "reveal", cell: "A2" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
  }
  const varickBlocks = (uid: number) => ({
    status: "blocked",
    reason: { kind: "stopped", by: [{ kind: "enemy", enemy: uid, name: VARICK }] },
  });
  const hallBlocks = {
    status: "blocked",
    reason: { kind: "stopped", by: [{ kind: "room", cell: "A2", name: "Empty Hall" }] },
    plain: "Can't be hidden here",
  };
  const reasonOf = (game: Game, id: string, defId: string) => {
    const card = cardState(game, id, defId);
    return card.status === "blocked" ? card.reason.kind : card.status;
  };

  it("Lockpicks beside Varick on your turn; the same Lockpicks off-turn are only not usable", () => {
    const game = ready({ inPlay: ["lockpicks"] });
    expect(cardState(game, "spider", "lockpicks").status).toBe("ready");
    const varick = enemyAt(game, "varick", "B1");
    expect(cardState(game, "spider", "lockpicks")).toMatchObject({
      ...varickBlocks(varick),
      plain: "Varick stops lock picks",
    });
    endTurn(game);
    expect(game.state.activeRogue).toBe("lydia");
    expect(reasonOf(game, "spider", "lockpicks")).toBe("notYourTurn");
  });

  it.each(["crowbar", "barlo", "sonoscope"])("%s in play beside Varick", (defId) => {
    const game = ready({ inPlay: [defId] });
    const varick = enemyAt(game, "varick", "B1");
    expect(cardState(game, "spider", defId)).toMatchObject(varickBlocks(varick));
  });

  it("Knock beside Varick, but not Smash in the Door", () => {
    const game = ready({ hand: ["knock", "smash-in-the-door"] });
    const varick = enemyAt(game, "varick", "B1");
    expect(cardState(game, "spider", "knock")).toMatchObject(varickBlocks(varick));
    expect(cardState(game, "spider", "smash-in-the-door").status).toBe("ready");
  });

  it("not while hidden from Varick, nor with him there and no lock to pick", () => {
    const game = ready({ inPlay: ["lockpicks"] });
    enemyAt(game, "varick", "B1");
    rogue(game, "spider").hidden = true;
    game.debug({ op: "setGear", rogue: "spider", value: 9 }); // rebuilds the prompt
    expect(cardState(game, "spider", "lockpicks").status).toBe("ready");
    rogue(game, "spider").hidden = false;
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    expect(cardState(game, "spider", "lockpicks")).toMatchObject({
      reason: { kind: "conditionNotMet" },
      plain: "No lock to pick",
    });
  });

  it("not the Sonoscope when another enemy near would still see its rogue", () => {
    const game = ready({ inPlay: ["sonoscope"] });
    enemyAt(game, "varick", "B1");
    enemyAt(game, "imperial-guard", "B2");
    expect(cardState(game, "spider", "sonoscope")).toMatchObject({
      reason: { kind: "conditionNotMet" },
      plain: "Only when Unseen",
    });
  });

  it("Quick, by all that keeps its rogue there, and only with somewhere to go", () => {
    const game = ready({ hand: ["quick", "lure"] });
    const quick = () => cardState(game, "spider", "quick");
    const varick = enemyAt(game, "varick", "B1");
    // Locked in, whoever is there.
    expect(quick()).toMatchObject({ reason: { kind: "conditionNotMet" }, plain: "Locked in here" });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    expect(quick()).toMatchObject({ ...varickBlocks(varick), plain: "Varick keeps you here" });

    const lure = inHand(game, "spider", "lure");
    game.choose("spider", `play:${lure}`);
    expect(quick()).toMatchObject({
      reason: {
        kind: "stopped",
        by: [
          { kind: "enemy", enemy: varick, name: VARICK },
          { kind: "card", card: lure, name: "Lure" },
        ],
      },
      plain: "Varick and Lure keep you here",
    });

    for (const cell of neighbours(game.state, "B1")) {
      game.debug({ op: "setLocks", cell, locks: 1 });
    }
    expect(quick()).toMatchObject({
      reason: { kind: "conditionNotMet" },
      plain: "Nowhere to move",
    });
  });

  it("cards that would hide you in Empty Hall, with an enemy to Sneak past if they need one", () => {
    const game = ready({
      hand: ["invisibility", "they-went-that-way"],
      inPlay: ["silent-boots", "stolen-uniform"],
    });
    toHall(game);
    expect(cardState(game, "spider", "invisibility")).toMatchObject(hallBlocks);
    for (const defId of ["they-went-that-way", "stolen-uniform"]) {
      expect(cardState(game, "spider", defId)).toMatchObject({
        reason: { kind: "conditionNotMet" },
        plain: "No enemy nearby",
      });
    }
    enemyAt(game, "varick", "A2");
    expect(cardState(game, "spider", "they-went-that-way")).toMatchObject(hallBlocks);
    expect(cardState(game, "spider", "stolen-uniform")).toMatchObject(hallBlocks);
    expect(cardState(game, "spider", "silent-boots")).toMatchObject({
      reason: { kind: "conditionNotMet" },
      plain: "Only once you've moved",
    });
    rogue(game, "spider").movedThisTurn = true;
    expect(cardState(game, "spider", "silent-boots")).toMatchObject(hallBlocks);
  });

  it("never when gear, actions, uses or readiness are short too", () => {
    const game = ready({ hand: ["knock"], inPlay: ["lockpicks", "crowbar", "barlo"] });
    enemyAt(game, "varick", "B1");
    game.debug({ op: "setGear", rogue: "spider", value: 0 });
    expect(reasonOf(game, "spider", "knock")).toBe("notEnoughGear");
    expect(cardState(game, "spider", "barlo")).toMatchObject({
      reason: { kind: "notEnoughGear" },
      plain: "Needs 1 gear",
    });
    const item = (defId: string) => {
      const found = rogue(game, "spider").inPlay.find(
        (c) => game.state.cards[c.uid]?.defId === defId,
      );
      if (!found) throw new Error(`no ${defId}`);
      return found;
    };
    item("crowbar").exhausted = true;
    expect(reasonOf(game, "spider", "crowbar")).toBe("exhausted");
    item("crowbar").exhausted = false;
    item("lockpicks").usesLeft = 0;
    expect(reasonOf(game, "spider", "lockpicks")).toBe("noUsesLeft");
    item("lockpicks").usesLeft = 4;
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    expect(reasonOf(game, "spider", "knock")).toBe("stopped");
    actions(game, 0);
    for (const defId of ["knock", "lockpicks", "crowbar"]) {
      expect(reasonOf(game, "spider", defId)).toBe("noActionsLeft");
    }
  });

  it("basic actions: moving and picking a lock beside Varick", () => {
    const game = ready({});
    // B2 has Cell Block A (B1), locked, on one side of it, and an open passage (A2) on another.
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    expect(actionStops(game.state, "spider")).toEqual([]);
    const open = optionIds(game).filter((id) => /^(move|pickLock):/.test(id));
    expect(open).toContain("pickLock:B1");
    expect(open).toContain("move:A2");
    const varick = enemyAt(game, "varick", "B2");
    const stops = actionStops(game.state, "spider");
    // Exactly what could be done without him.
    expect(stops.map((s) => (s.action === "sneak" ? s.action : `${s.action}:${s.cell}`))).toEqual(
      open,
    );
    for (const stop of stops) expect(stop.reason).toEqual(varickBlocks(varick).reason);
    expect(actionStops(game.state, "lydia")).toEqual([]);

    // A Sprained Ankle's move costs 2: with 1 left, he isn't all that stops it.
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    actions(game, 1);
    expect(actionStops(game.state, "spider").map((s) => s.action)).toEqual(["pickLock"]);
    actions(game, 0);
    expect(actionStops(game.state, "spider")).toEqual([]);
  });

  it("basic actions: Sneak in Empty Hall, only with an enemy near", () => {
    const game = ready({});
    toHall(game);
    expect(actionStops(game.state, "spider")).toEqual([]);
    enemyAt(game, "imperial-guard", "A2");
    const { status: _, ...stop } = hallBlocks;
    expect(actionStops(game.state, "spider")).toMatchObject([{ action: "sneak", ...stop }]);
  });
});

describe("turn state", () => {
  it("follows the turns: offered, acting, then done; the rest waiting", () => {
    const game = newGame();
    expect(turnState(game.state, "spider")).toBe("offered");
    game.choose("spider", "draw");
    expect(turnState(game.state, "spider")).toBe("acting");
    expect(turnState(game.state, "lydia")).toBe("waiting");
    expect(nextRogue(game.state)).toBe("lydia");
    endTurn(game);
    expect(turnState(game.state, "spider")).toBe("done");
    expect(turnState(game.state, "lydia")).toBe("acting");
    expect(nextRogue(game.state)).toBe(null);
  });

  it("counts a dead rogue out of the turns", () => {
    const game = newGame();
    rogue(game, "lydia").status = "dead";
    expect(turnState(game.state, "lydia")).toBe("out");
  });

  it("lists the injuries in play, not the items", () => {
    const game = newGame();
    game.submit({
      type: "debug",
      change: { op: "giveInjury", rogue: "spider", defId: "sprained-ankle" },
    });
    const names = injuriesOf(game.state, "spider").map((c) => game.state.cards[c.uid]?.defId);
    expect(names).toEqual(["sprained-ankle"]);
  });
});

describe("a choice with one answer is asked like any other", () => {
  /** Spider with a card in hand and gear to spare, in a room with this many guards. */
  function holding(defId: string, guards = 0) {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    for (let i = 0; i < guards; i++) {
      game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    }
    return { game, uid: inHand(game, "spider", defId) };
  }
  const asked = (game: Game) => [pending(game).kind, pending(game).message, optionIds(game)];

  it("where: Smash in the Door, a lock tool and Quick", () => {
    const smash = holding("smash-in-the-door");
    smash.game.choose("spider", `play:${smash.uid}`);
    expect(asked(smash.game)).toEqual(["choice", "Smash which door?", ["choice:B1"]]);
    expect(locks(smash.game, "B1")).toBe(4);
    onlyAnswer(smash.game);
    expect(locks(smash.game, "B1")).toBe(2);

    const tool = holding("lockpicks");
    tool.game.choose("spider", `play:${tool.uid}`);
    tool.game.choose("spider", `ability:${tool.uid}:pick`);
    expect(asked(tool.game)).toEqual(["choice", "Pick a lock where?", ["choice:B1"]]);

    // From A1, with every other way out locked.
    const quick = holding("quick");
    quick.game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    quick.game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    quick.game.debug({ op: "setLocks", cell: "A2", locks: 0 });
    quick.game.choose("spider", `play:${quick.uid}`);
    expect(asked(quick.game)).toEqual(["choice", "Move where?", ["choice:A2"]]);
  });

  it("which enemy: a weapon and They Went That Way", () => {
    const shiv = holding("shiv", 1);
    const guard = shiv.game.state.enemies[0]?.uid;
    shiv.game.choose("spider", `play:${shiv.uid}`);
    shiv.game.choose("spider", `ability:${shiv.uid}:attack`);
    expect(asked(shiv.game)).toEqual(["choice", "Attack which enemy?", [`choice:${guard}`]]);
    onlyAnswer(shiv.game);
    expect(pending(shiv.game).kind).toBe("test");

    const trick = holding("they-went-that-way", 1);
    trick.game.choose("spider", `play:${trick.uid}`);
    expect(pending(trick.game).options).toHaveLength(1);
    expect(pending(trick.game).message).toBe("They Went That Way: which enemy?");
  });

  it("whom, and how: First Aid with one wounded rogue and one thing to treat", () => {
    const { game, uid } = holding("first-aid");
    game.debug({ op: "setHealth", rogue: "spider", value: 5 });
    game.choose("spider", `play:${uid}`);
    expect(asked(game)).toEqual(["choice", "Treat whom?", ["choice:spider"]]);
    onlyAnswer(game);
    expect(asked(game)).toEqual(["choice", "Heal or treat an injury?", ["choice:heal"]]);
    expect(rogue(game, "spider").health).toBe(5);
    onlyAnswer(game);
    expect(rogue(game, "spider").health).toBe(7);
  });

  /** Encumbered drawn and failed by Spider, with these cards in play. */
  function encumbered(...items: string[]) {
    const game = newGame({ encounters: ["encumbered", "heightened-security"] });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    for (const defId of items) game.choose("spider", `play:${inHand(game, "spider", defId)}`);
    endTurn(game);
    endTurn(game);
    game.debug({ op: "forceDice", values: [1, 2] });
    roll(game);
    return game;
  }

  it("which item: Encumbered with one in play", () => {
    const game = encumbered("shiv");
    const shiv = rogue(game, "spider").inPlay[0]?.uid;
    expect(asked(game)).toEqual(["choice", "Encumbered: discard an item", [`choice:${shiv}`]]);
    onlyAnswer(game);
    expect(rogue(game, "spider").inPlay).toEqual([]);
    expect(rogue(game, "spider").discard).toContain(shiv);
  });

  it("asks nothing when there is no answer: Encumbered with no item, Lure with no enemy next door", () => {
    const none = encumbered();
    expect(none.state.log.some((e) => e.type === "gear" && e.amount === -3)).toBe(true);
    expect(pending(none).kind).toBe("action");

    const { game, uid } = holding("lure", 1);
    game.choose("spider", `play:${uid}`);
    expect(pending(game).kind).toBe("action");
  });
});

/** Gives a rogue this card unless they hold one already. */
function hold(game: Game, defId: string, id = "whisper"): void {
  if (rogue(game, id).hand.some((uid) => game.state.cards[uid]?.defId === defId)) return;
  game.debug({ op: "giveCard", rogue: id, defId });
}

describe("Whisper: one more action each turn, for an event", () => {
  const whisper = (setup: Parameters<typeof newGame>[0] = {}) => {
    const game = newGame({ rogues: ["whisper", "spider"], ...setup });
    game.debug({ op: "setGear", rogue: "whisper", value: 20 });
    for (const defId of ["hidden-cache", "transmutation", "invisibility"]) hold(game, defId);
    return game;
  };
  const left = (game: Game) => {
    const { actionsLeft, eventActionsLeft } = rogue(game, "whisper");
    return [actionsLeft, eventActionsLeft];
  };
  const drawAll = (game: Game) => {
    for (let i = 0; i < 4; i++) game.choose("whisper", "draw");
  };

  it("has it at the start of every turn, and no other rogue does", () => {
    const game = whisper({ encounters: ["heightened-security", "heightened-security"] });
    expect(left(game)).toEqual([4, 1]);
    expect(pending(game).message).toBe("Whisper: 4 actions left, and 1 for an event");
    game.choose("whisper", `play:${inHand(game, "whisper", "hidden-cache")}`);
    expect(rogueActions(rogue(game, "whisper"))).toEqual({
      any: { each: 4, left: 4 },
      event: { each: 1, left: 0 },
    });
    endTurn(game);
    expect(rogue(game, "spider")).toMatchObject({ actionsLeft: 4, eventActionsLeft: 0 });
    expect(rogueActions(rogue(game, "spider"))).toEqual({ any: { each: 4, left: 4 }, event: null });
    endTurn(game);
    passWindows(game);
    expect(game.state.activeRogue).toBe("whisper");
    expect(left(game)).toEqual([4, 1]);
  });

  it("goes first when an event is played, and the next event takes one of the turn's own", () => {
    const game = whisper();
    const [cache, transmutation] = ["hidden-cache", "transmutation"].map((id) =>
      inHand(game, "whisper", id),
    );
    const option = (uid: number | undefined) =>
      pending(game).options.find((o) => o.id === `play:${uid}`);
    expect(option(cache)).toMatchObject({ actionCost: 1, eventAction: true });
    game.choose("whisper", `play:${cache}`);
    expect(left(game)).toEqual([4, 0]);
    expect(game.state.log.findLast((e) => e.type === "actionsSpent")).toEqual({
      type: "actionsSpent",
      rogue: "whisper",
      amount: 1,
      eventOnly: true,
    });
    expect(option(transmutation)).not.toHaveProperty("eventAction");
    game.choose("whisper", `play:${transmutation}`);
    expect(left(game)).toEqual([3, 0]);
    expect(game.state.log.findLast((e) => e.type === "actionsSpent")).not.toHaveProperty(
      "eventOnly",
    );
  });

  it("isn't spent by anything else, and is all an event needs once the rest are gone", () => {
    const game = whisper();
    drawAll(game);
    expect(left(game)).toEqual([0, 1]);
    expect(pending(game).message).toBe("Whisper: 1 action left, for an event");
    expect(turnLeft(game.state, "whisper")).toEqual({
      title: "1 action left, for an event",
      detail: "It can only be used to play an Event.",
      onlyEndTurn: false,
    });
    const kinds = new Set(pending(game).options.map((o) => o.kind));
    expect([...kinds].sort()).toEqual(["endTurn", "play"]);
    for (const o of pending(game).options.filter((x) => x.card !== undefined)) {
      expect(playerDefOf(game.state, o.card as number).type).toBe("event");
    }
    expect(cardState(game, "whisper", "arcane-focus")).toMatchObject({
      status: "blocked",
      reason: { kind: "noActionsLeft", forEvents: true },
      plain: "The action left is for an event",
    });
    game.choose("whisper", `play:${inHand(game, "whisper", "hidden-cache")}`);
    expect(left(game)).toEqual([0, 0]);
    expect(cardState(game, "whisper", "transmutation")).toMatchObject({
      reason: { kind: "noActionsLeft", forEvents: false },
      plain: "No actions left",
    });
    expect(turnLeft(game.state, "whisper").onlyEndTurn).toBe(true);
  });

  it("leaves nothing to do when it is all that's left and there is no event to play", () => {
    const game = whisper();
    drawAll(game);
    game.debug({ op: "setGear", rogue: "whisper", value: 0 });
    expect(optionIds(game)).toEqual(["endTurn"]);
    expect(left(game)).toEqual([0, 1]);
    expect(turnLeft(game.state, "whisper")).toMatchObject({
      title: "Nothing left to do",
      onlyEndTurn: true,
    });
  });

  it("isn't spent by a Fast event", () => {
    const game = whisper();
    game.debug({ op: "giveCard", rogue: "whisper", defId: "skillful" });
    game.choose("whisper", "pickLock:B1");
    game.choose("whisper", `play:${inHand(game, "whisper", "skillful")}`);
    expect(left(game)).toEqual([3, 1]);
  });

  it("is held, apart from the turn's own, and backing out gives it back", () => {
    const game = whisper();
    game.choose("whisper", `play:${inHand(game, "whisper", "invisibility")}`);
    expect(left(game)).toEqual([4, 0]);
    expect(heldCosts(game)).toMatchObject({ actions: 0, eventActions: 1 });
    expect(left(backedOut(game))).toEqual([4, 1]);
  });

  it("comes afresh with a turn that was held", () => {
    const game = whisper();
    game.choose("whisper", "hold");
    endTurn(game);
    expect(game.state.activeRogue).toBe("whisper");
    expect(left(game)).toEqual([4, 1]);
  });
});

describe("Grav: a room closed while hidden", () => {
  /** Grav, hidden in this room and free to be, with no locks anywhere. */
  function warded(cell = "B1", rogues = ["grav", "spider"]): Game {
    const game = newGame({ rogues, encounters: ["heightened-security", "heightened-security"] });
    for (const l of game.state.locations) {
      if (l.locks > 0) game.debug({ op: "setLocks", cell: l.cell, locks: 0 });
    }
    game.debug({ op: "placeRogue", rogue: "grav", cell });
    game.debug({ op: "reveal", cell });
    game.debug({ op: "setGear", rogue: "grav", value: 20 });
    game.choose("grav", `play:${inHand(game, "grav", "invisibility")}`);
    rollsNext(game, 6, 6);
    roll(game);
    expect(rogue(game, "grav").hidden).toBe(true);
    return game;
  }
  const where = (game: Game, uid: number) =>
    game.state.enemies.find((e) => e.uid === uid)?.location;
  const endRound = (game: Game) => {
    const { round } = game.state;
    while (game.state.round === round) endTurn(game);
  };

  it("keeps an enemy in it from leaving for a rogue next door, and says so", () => {
    const game = warded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    const guard = enemyAt(game, "imperial-guard", "B1");
    expect(enemyForecast(game.state, guard)).toMatchObject({
      why: "kept",
      text: "Stays: Grav keeps it here while hidden.",
    });
    expect(roomNotes(game.state, "B1")).toEqual([
      {
        by: { rogue: "grav" },
        name: "Grav",
        text: "Enemies that aren't unique can't enter or leave this room while Grav is hidden.",
      },
    ]);
    endRound(game);
    expect(where(game, guard)).toBe("B1");
    expect(rogue(game, "spider").health).toBe(8);
  });

  it("keeps an enemy next door from entering for another rogue there, and says so", () => {
    const game = warded();
    const guard = enemyAt(game, "imperial-guard", "B2");
    expect(enemyForecast(game.state, guard)).toMatchObject({
      why: "keptOut",
      text: "Stays: Grav keeps it out of Cell Block A while hidden.",
    });
    expect(
      heldEnemies(game.state, [
        { type: "phase", phase: "threat" },
        { type: "threatStep", step: "move" },
      ]),
    ).toEqual([{ name: "Imperial Guard", why: "Grav keeps it out of Cell Block A while hidden." }]);
    endRound(game);
    expect(where(game, guard)).toBe("B2");
    expect(rogue(game, "spider").health).toBe(8);
  });

  it("goes with Grav, who stays hidden: the room left is open again, and the one entered is closed", () => {
    const game = warded();
    const guard = enemyAt(game, "imperial-guard", "B2");
    game.choose("grav", "move:B2");
    passWindows(game);
    expect(rogue(game, "grav").hidden).toBe(true);
    expect(roomNotes(game.state, "B1")).toEqual([]);
    expect(roomNotes(game.state, "B2")).toHaveLength(1);
    // It sees Spider next door, and can't get out to them.
    expect(enemyForecast(game.state, guard).why).toBe("kept");
  });

  it("lets a unique enemy in and out", () => {
    const game = warded();
    const varick = enemyAt(game, "varick", "B2");
    expect(enemyForecast(game.state, varick)).toMatchObject({ to: "B1" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    const inside = enemyAt(game, "varick", "B1");
    expect(enemyForecast(game.state, inside)).toMatchObject({ to: "B2" });
  });

  it("sends an enemy that sees rogues in two rooms to the one it can enter", () => {
    const game = warded("B1", ["grav", "spider", "lydia"]);
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "A2" });
    const guard = enemyAt(game, "imperial-guard", "B2");
    expect(enemyForecast(game.state, guard)).toMatchObject({ to: "A2" });
  });

  it("turns a Hunter back at the door, and leaves it be anywhere else", () => {
    const game = warded("B2");
    game.debug({ op: "setAlarm", value: 10 });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B1" });
    // Every way from C2 to B1 is through B2.
    const near = enemyAt(game, "shadow-servitor", "C2");
    const far = enemyAt(game, "shadow-servitor", "D2");
    expect(enemyForecast(game.state, near)).toMatchObject({ to: null, why: "keptOut" });
    expect(enemyForecast(game.state, far)).toMatchObject({ why: "hunts", to: "C2" });
    endRound(game);
    expect(where(game, near)).toBe("C2");
    expect(where(game, far)).toBe("C2");
  });

  it("stops Lure at the door", () => {
    const game = warded();
    const next = enemyAt(game, "imperial-guard", "B2");
    // Grav's own Lure finds nobody it could bring in, and asks nothing.
    game.choose("grav", `play:${inHand(game, "grav", "lure")}`);
    expect(pending(game).kind).toBe("action");
    expect(where(game, next)).toBe("B2");
  });

  it("doesn't stop an enemy drawn there from appearing, or those there from attacking a rogue they see", () => {
    const game = newGame({
      rogues: ["grav", "spider"],
      encounters: ["imperial-guard", "heightened-security"],
    });
    game.debug({ op: "setGear", rogue: "grav", value: 20 });
    game.choose("grav", `play:${inHand(game, "grav", "invisibility")}`);
    rollsNext(game, 6, 6);
    roll(game);
    enemyAt(game, "imperial-guard", "B1");
    endTurn(game);
    endTurn(game);
    passWindows(game);
    expect(game.state.enemies.map((e) => e.location)).toEqual(["B1", "B1"]);
    expect(rogue(game, "spider").health).toBe(7);
    expect(rogue(game, "grav").health).toBe(6);
  });
});

describe("Spells", () => {
  /** Whisper with 20 gear, on their turn in Cell Block A (B1), with this card in hand. */
  function casting(defId: string, id = "whisper"): Game {
    const game = newGame({ rogues: [id, "spider"] });
    game.debug({ op: "setGear", rogue: id, value: 20 });
    game.debug({ op: "giveCard", rogue: id, defId });
    return game;
  }
  const cast = (game: Game, defId: string, id = "whisper") => {
    hold(game, defId, id);
    game.choose(id, `play:${inHand(game, id, defId)}`);
  };
  /** What the last command logged, by type. */
  const logged = (game: Game, act: () => void) => {
    const from = game.state.log.length;
    act();
    return game.state.log.slice(from).map((e) => e.type);
  };
  const waiting = (game: Game) => {
    const trigger = pending(game).trigger;
    if (trigger?.kind !== "beforeTest") throw new Error("No test is waiting");
    return trigger.test;
  };

  it("are ten Mage cards, two of each, in Whisper's deck and in Grav's", () => {
    const game = newGame({ rogues: ["whisper", "grav"] });
    for (const [id, other, health, stats] of [
      ["whisper", "mastermind", 7, { might: 2, dexterity: 2, agility: 1, will: 3 }],
      ["grav", "grifter", 6, { might: 1, dexterity: 3, agility: 2, will: 2 }],
    ] as const) {
      const r = rogue(game, id);
      expect(r.health).toBe(health);
      expect(rogueDef(r).stats).toEqual(stats);
      const classes: Record<string, number> = {};
      const mage: Record<string, number> = {};
      for (const uid of [...r.deck, ...r.hand]) {
        const def = playerDefOf(game.state, uid);
        classes[def.cardClass] = (classes[def.cardClass] ?? 0) + 1;
        if (def.cardClass === "mage") mage[def.id] = (mage[def.id] ?? 0) + 1;
      }
      expect(classes).toEqual({ mage: 10, [other]: 10, neutral: 10 });
      expect(mage).toEqual({
        knock: 2,
        "blood-lance": 2,
        invisibility: 2,
        transmutation: 2,
        "arcane-focus": 2,
      });
    }
    const costs = Object.fromEntries(
      ["knock", "blood-lance", "invisibility", "transmutation", "arcane-focus"].map((id) => {
        const uid = game.state.cards.find((c) => c.defId === id)?.uid as number;
        return [id, playerDefOf(game.state, uid).cost];
      }),
    );
    expect(costs).toEqual({
      knock: 2,
      "blood-lance": 2,
      invisibility: 1,
      transmutation: 1,
      "arcane-focus": 3,
    });
  });

  describe("Knock", () => {
    it("picks nothing until the roll, then two locks before the dice, whatever they say", () => {
      const game = casting("knock");
      cast(game, "knock");
      onlyAnswer(game);
      expect(waiting(game)).toMatchObject({
        label: "Knock",
        target: 9,
        stats: ["dexterity"],
        price: {
          effect: "two locks are picked at Cell Block A",
          cost: "the Alarm rises by 1",
        },
      });
      expect(locks(game, "B1")).toBe(4);
      rollsNext(game, 1, 2);
      expect(logged(game, () => roll(game))).toEqual(["locks", "rolled", "testResolved", "alarm"]);
      expect(locks(game, "B1")).toBe(2);
      expect(game.state.alarm).toBe(1);
    });

    it("costs nothing more on a success", () => {
      const game = casting("knock");
      cast(game, "knock");
      onlyAnswer(game);
      rollsNext(game, 6, 5);
      expect(logged(game, () => roll(game))).toEqual(["locks", "rolled", "testResolved"]);
      expect(game.state.alarm).toBe(0);
    });

    it("can be backed out of from its roll, with everything given back and no lock touched", () => {
      const game = casting("knock");
      const before = game.snapshot();
      cast(game, "knock");
      onlyAnswer(game);
      expect(heldCosts(game)).toMatchObject({ eventActions: 1, gear: 2 });
      expect(backedOut(game).snapshot()).toEqual(before);
    });

    it("reaches where a lock can be picked, and takes one lock where there is one", () => {
      const game = casting("knock");
      game.debug({ op: "placeRogue", rogue: "whisper", cell: "A2" });
      game.debug({ op: "setLocks", cell: "B2", locks: 1 });
      const picks = optionIds(game, "whisper").filter((id) => id.startsWith("pickLock:"));
      cast(game, "knock");
      expect(optionIds(game)).toEqual(picks.map((id) => id.replace("pickLock:", "choice:")));
      game.choose("whisper", "choice:B2");
      expect(waiting(game).price?.effect).toMatch(/^the last lock is picked at /);
      rollsNext(game, 6, 6);
      roll(game);
      expect(locks(game, "B2")).toBe(0);
    });

    it("is refused with no lock in reach, and where Varick stops lock picks", () => {
      const open = casting("knock");
      open.debug({ op: "setLocks", cell: "B1", locks: 0 });
      expect(cardState(open, "whisper", "knock").plain).toBe("No lock to pick");
      const pinned = casting("knock");
      enemyAt(pinned, "varick", "B1");
      expect(cardState(pinned, "whisper", "knock").plain).toBe("Varick stops lock picks");
      expect(optionIds(pinned)).not.toContain(`play:${inHand(pinned, "whisper", "knock")}`);
    });
  });

  describe("Blood Lance", () => {
    it("hurts nobody until the roll, then deals 2 before the dice, and 1 back on a failure", () => {
      const game = casting("blood-lance");
      const varick = enemyAt(game, "varick", "B1");
      cast(game, "blood-lance");
      game.choose("whisper", `choice:${varick}`);
      expect(waiting(game)).toMatchObject({
        target: 9,
        stats: ["might"],
        kind: "other",
        price: {
          effect: "Varick, the Prison Warden takes 2 damage",
          cost: "Whisper takes 1 damage",
        },
      });
      expect(game.state.enemies[0]?.damage).toBe(0);
      rollsNext(game, 1, 2);
      expect(logged(game, () => roll(game))).toEqual([
        "enemyDamaged",
        "rolled",
        "testResolved",
        "damage",
      ]);
      expect(game.state.enemies[0]?.damage).toBe(2);
      expect(rogue(game, "whisper").health).toBe(6);
    });

    it("defeats a guard before the dice land, and counts as a kill", () => {
      const game = casting("blood-lance");
      enemyAt(game, "imperial-guard", "B1");
      cast(game, "blood-lance");
      onlyAnswer(game);
      rollsNext(game, 6, 5);
      expect(logged(game, () => roll(game)).slice(0, 4)).toEqual([
        "enemyDamaged",
        "enemyDefeated",
        "cardMoved",
        "objectiveSettled",
      ]);
      expect(game.state.enemies).toEqual([]);
      expect(game.state.humansKilled).toBe(1);
      expect(rogue(game, "whisper").health).toBe(7);
    });

    it("isn't an attack: no attack back, and a hidden rogue stays hidden", () => {
      const game = casting("blood-lance");
      cast(game, "invisibility");
      rollsNext(game, 6, 6);
      roll(game);
      const varick = enemyAt(game, "varick", "B1");
      cast(game, "blood-lance");
      game.choose("whisper", `choice:${varick}`);
      rollsNext(game, 1, 2);
      expect(logged(game, () => roll(game))).not.toContain("enemyAttacked");
      expect(rogue(game, "whisper")).toMatchObject({ hidden: true, health: 6 });
    });

    it("says it is for an enemy at your location, and reaches no further", () => {
      const game = casting("blood-lance");
      enemyAt(game, "imperial-guard", "B2");
      expect(cardState(game, "whisper", "blood-lance").plain).toBe("No enemy here");
      const lance = inHand(game, "whisper", "blood-lance");
      expect(playerDefOf(game.state, lance).text).toContain("an enemy at your location");
      expect(optionIds(game)).not.toContain(`play:${lance}`);
    });

    it("can be backed out of, the enemy unhurt", () => {
      const game = casting("blood-lance");
      enemyAt(game, "imperial-guard", "B1");
      const before = game.snapshot();
      cast(game, "blood-lance");
      onlyAnswer(game);
      expect(backedOut(game).snapshot()).toEqual(before);
    });
  });

  describe("Invisibility", () => {
    it("hides its rogue as they roll, and a failure discards the top 5 cards of their deck", () => {
      const game = casting("invisibility");
      cast(game, "invisibility");
      expect(waiting(game)).toMatchObject({ target: 9, stats: ["will"] });
      expect(rogue(game, "whisper").hidden).toBe(false);
      const top = rogue(game, "whisper").deck.slice(-5).reverse();
      rollsNext(game, 1, 2);
      expect(logged(game, () => roll(game))).toEqual([
        "hidden",
        "rolled",
        "testResolved",
        ...Array(5).fill("cardMoved"),
      ]);
      expect(rogue(game, "whisper").hidden).toBe(true);
      expect(rogue(game, "whisper").discard.slice(-5)).toEqual(top);
    });

    it("discards what there is of a deck with fewer, and deals no damage for the rest", () => {
      const game = casting("invisibility");
      while (rogue(game, "whisper").deck.length > 3) {
        const uid = rogue(game, "whisper").deck.at(-1) as number;
        moveCard(game.state, uid, discardOf("whisper"));
      }
      discardFromDeck(game.state, rogue(game, "whisper"), 5);
      expect(rogue(game, "whisper")).toMatchObject({ deck: [], health: 7 });
    });

    it("is refused where nobody can be hidden", () => {
      const game = casting("invisibility");
      game.debug({ op: "placeRogue", rogue: "whisper", cell: "A2" });
      game.debug({ op: "reveal", cell: "A2" }); // Empty Hall
      expect(cardState(game, "whisper", "invisibility").plain).toBe("Can't be hidden here");
      const uid = inHand(game, "whisper", "invisibility");
      expect(optionIds(game)).not.toContain(`play:${uid}`);
    });
  });

  describe("Transmutation", () => {
    it("gives 5 gear at once, and its test only as the turn ends", () => {
      const game = casting("transmutation", "grav");
      const uid = inHand(game, "grav", "transmutation");
      cast(game, "transmutation", "grav");
      expect(rogue(game, "grav")).toMatchObject({ gear: 24, owed: [uid] });
      expect(pending(game).kind).toBe("action");
      const text =
        "Transmutation: As this turn ends, Grav tests 9 Agility. On a failure, they lose 5 gear, or what they have if it is less.";
      expect(rogueNotes(game.state, "grav")).toEqual([{ kind: "owed", text }]);
      expect(logged(game, () => game.choose("grav", "endTurn"))).toEqual([
        "owedDue",
        "testStarted",
      ]);
      expect(waiting(game)).toMatchObject({ target: 9, stats: ["agility"] });
      expect(rogue(game, "grav").owed).toEqual([]);
      expect(backOut(game)).toBeNull();
      rollsNext(game, 1, 2);
      roll(game);
      expect(rogue(game, "grav").gear).toBe(19);
      expect(game.state.activeRogue).toBe("spider");
    });

    it("keeps the gear on a success, and takes what is left of it when that is less than 5", () => {
      for (const [dice, gear, after] of [
        [[6, 5], 3, 3],
        [[1, 2], 3, 0],
      ] as const) {
        const game = casting("transmutation", "grav");
        cast(game, "transmutation", "grav");
        game.debug({ op: "setGear", rogue: "grav", value: gear });
        endTurn(game);
        rollsNext(game, dice[0], dice[1]);
        roll(game);
        expect(rogue(game, "grav").gear).toBe(after);
      }
    });

    it("asks once for each one played, and nothing of a rogue who has escaped", () => {
      const twice = casting("transmutation", "grav");
      cast(twice, "transmutation", "grav");
      twice.debug({ op: "giveCard", rogue: "grav", defId: "transmutation" });
      cast(twice, "transmutation", "grav");
      endTurn(twice);
      roll(twice);
      expect(waiting(twice).label).toBe("Transmutation");
      roll(twice);
      expect(twice.state.activeRogue).toBe("spider");

      const gone = casting("transmutation", "grav");
      cast(gone, "transmutation", "grav");
      gone.debug({ op: "placeRogue", rogue: "grav", cell: "B4" });
      gone.debug({ op: "reveal", cell: "B4" });
      for (const cell of ["B4", "A4"]) gone.debug({ op: "setLocks", cell, locks: 0 });
      gone.choose("grav", "move:A4");
      expect(rogue(gone, "grav")).toMatchObject({ status: "escaped", owed: [] });
      expect(gone.state.activeRogue).toBe("spider");
    });
  });

  describe("Arcane Focus", () => {
    const focused = (id = "whisper") => {
      const game = casting("arcane-focus", id);
      cast(game, "arcane-focus", id);
      const uid = rogue(game, id).inPlay[0]?.uid as number;
      return { game, uid, use: `ability:${uid}:focus` };
    };

    it("spends a use and exhausts for +2 on a Spell's test, once a round", () => {
      const { game, uid, use } = focused();
      const item = () => rogue(game, "whisper").inPlay[0];
      cast(game, "invisibility");
      game.choose("whisper", use);
      expect(waiting(game).bonus).toBe(2);
      expect(item()).toMatchObject({ usesLeft: 3, exhausted: true });
      expect(optionIds(game)).toEqual(["roll"]);
      expect(heldCosts(game)?.items).toEqual([{ card: uid, uses: 1, exhausts: true }]);
      expect(rogue(backedOut(game), "whisper").inPlay[0]).toMatchObject({
        usesLeft: 4,
        exhausted: false,
      });
      roll(game);

      cast(game, "transmutation");
      endTurn(game);
      expect(waiting(game).label).toBe("Transmutation");
      expect(optionIds(game)).not.toContain(use);
      expect(cardState(game, "whisper", "arcane-focus")).toMatchObject({
        status: "blocked",
        reason: { kind: "exhausted" },
      });
      endTurn(game);
      passWindows(game);

      expect(game.state.round).toBe(2);
      expect(item()).toMatchObject({ usesLeft: 3, exhausted: false });
      cast(game, "transmutation");
      endTurn(game);
      game.choose("whisper", use);
      expect(waiting(game).bonus).toBe(2);
      expect(item()).toMatchObject({ usesLeft: 2, exhausted: true });
    });

    it("isn't offered on any other test, nor on another rogue's", () => {
      const { game, use } = focused();
      game.choose("whisper", "pickLock:B1");
      expect(optionIds(game)).not.toContain(use);
      expect(cardState(game, "whisper", "arcane-focus")).toMatchObject({
        status: "waiting",
        plain: "Waits for your test on a Spell, before the roll",
      });
      expect(cardState(game, "whisper", "arcane-focus").detail).toContain("Pick a lock");
    });

    it("works on Transmutation's test at the end of the turn", () => {
      const { game, use } = focused("grav");
      cast(game, "transmutation", "grav");
      endTurn(game);
      expect(optionIds(game, "grav")).toContain(use);
    });
  });
});
