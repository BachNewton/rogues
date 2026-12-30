/** The Warrens: its map, what each location does, and its Alarm. */
import { describe, expect, it } from "vitest";
import { backOut } from "./backOut.ts";
import { WARRENS } from "./content/warrens.ts";
import { missionScore } from "./engine/objectives.ts";
import { distancesFrom } from "./engine/state.ts";
import type { Game } from "./game.ts";
import { burdensOf, resolvedTestTerms, successChance, testStatus } from "./preview.ts";
import { provokedBy } from "./provoked.ts";
import { roundOutlook } from "./round.ts";
import { enemySubversion, enemyVitals } from "./sight.ts";
import {
  answer,
  checkMoves,
  exitBotChoice,
  inHand,
  locks,
  misplacedCard,
  newGame,
  optionIds,
  passWindows,
  pending,
  randomOption,
  randomSource,
  rogue,
  roll,
  type TestSetup,
} from "./testing.ts";

const BOSSES = WARRENS.bosses ?? [];

/** The Warrens with these locations in these cells, and the rest of each pool in the others. */
function warrens(places: Record<string, string> = {}, setup: TestSetup = {}): Game {
  const pools = Object.fromEntries(
    Object.entries(WARRENS.pools).map(([pool, ids]) => {
      const cells = WARRENS.cells.flatMap((c) => ("pool" in c && c.pool === pool ? [c.cell] : []));
      const rest = [...ids];
      for (const cell of cells) {
        const id = places[cell];
        if (!id) continue;
        const at = rest.indexOf(id);
        if (at < 0) throw new Error(`${cell} can't be ${id}`);
        rest.splice(at, 1);
      }
      return [pool, cells.map((cell) => places[cell] ?? (rest.shift() as string))];
    }),
  );
  return newGame({ scenario: "warrens", pools, ...setup });
}

/** The first rogue, Spider unless `who` says otherwise, in this location, face up and unlocked, on their turn. */
function inside(cell: string, id: string, setup: TestSetup = {}, who = "spider"): Game {
  const game = warrens({ [cell]: id }, setup);
  game.debug({ op: "reveal", cell });
  game.debug({ op: "setLocks", cell, locks: 0 });
  game.debug({ op: "placeRogue", rogue: who, cell });
  return game;
}

function actionCost(game: Game, id: string): number | undefined {
  return pending(game).options.find((o) => o.id === id)?.actionCost;
}

const front = (game: Game, cell: string) => game.state.locations.find((l) => l.cell === cell);

/** Ends every turn until the round is over. */
function endRound(game: Game): void {
  const { round } = game.state;
  while (!game.over && game.state.round === round) {
    passWindows(game);
    if (game.over || game.state.round !== round) return;
    game.choose(game.state.activeRogue as string, "endTurn");
  }
}

describe("the map", () => {
  it("has every location the scenario lists, each reachable from the start", () => {
    const game = warrens();
    expect(game.state.locations).toHaveLength(42);
    expect(game.state.connections).toHaveLength(49);
    expect(distancesFrom(game.state, WARRENS.startCell).size).toBe(42);
  });

  it("starts with the exits and the start face up, and locks on storefronts and hideouts", () => {
    const { locations } = warrens().state;
    expect(locations.filter((l) => l.revealed)).toHaveLength(7);
    for (const l of locations) {
      expect(l.locks).toBe(["storefront-back", "hideout-back"].includes(l.back ?? "") ? 2 : 0);
    }
  });
});

describe("alleys", () => {
  it("Tight Squeeze costs one more action to move out of", () => {
    const game = inside("F4", "tight-squeeze");
    expect(actionCost(game, "move:G4")).toBe(2);
    game.debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" });
    expect(actionCost(game, "move:G4")).toBe(3);
  });

  it("Shortcut costs nothing to move out of, even with a Sprained Ankle", () => {
    const game = inside("F4", "shortcut");
    game.debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" });
    expect(actionCost(game, "move:G4")).toBe(0);
    game.choose("spider", "move:G4");
    expect(rogue(game, "spider").actionsLeft).toBe(4);
    expect(actionCost(game, "move:F4")).toBe(2);
  });

  it("Quiet Alley gives no card at Refresh, but still gives gear", () => {
    const game = inside("F4", "quiet-alley");
    const hands = ["spider", "lydia"].map((id) => rogue(game, id).hand.length);
    const { gear } = rogue(game, "spider");
    endRound(game);
    expect(rogue(game, "spider").hand).toHaveLength(hands[0] as number);
    expect(rogue(game, "spider").gear).toBe(gear + 1);
    expect(rogue(game, "lydia").hand).toHaveLength((hands[1] as number) + 1);
  });

  it("Beggar's Row reveals a hideout from afar for 3 gear, once a copy, and leaves its locks", () => {
    const game = inside("F4", "beggars-row");
    game.choose("spider", "location:ask");
    expect(rogue(game, "spider").gear).toBe(2);
    expect(optionIds(game)).toEqual(["B6", "C2", "D4", "F6", "G2"].map((c) => `choice:${c}`));
    game.choose("spider", "choice:B6");
    expect(front(game, "B6")).toMatchObject({ revealed: true, locks: 2 });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    expect(optionIds(game)).not.toContain("location:ask");
  });

  it("each copy of Beggar's Row has its own use", () => {
    const other = warrens({ F4: "beggars-row", F2: "beggars-row" });
    for (const cell of ["F4", "F2"]) {
      other.debug({ op: "reveal", cell });
      other.debug({ op: "placeRogue", rogue: "spider", cell });
      other.debug({ op: "setGear", rogue: "spider", value: 3 });
      other.choose("spider", "location:ask");
      other.choose("spider", optionIds(other)[0] as string);
    }
    expect(other.state.usedByGroup).toHaveLength(2);
  });

  it("Beggar's Row needs 3 gear and a hideout still to find", () => {
    const game = inside("F4", "beggars-row");
    game.debug({ op: "setGear", rogue: "spider", value: 2 });
    expect(optionIds(game)).not.toContain("location:ask");
    game.debug({ op: "setGear", rogue: "spider", value: 3 });
    expect(optionIds(game)).toContain("location:ask");
    for (const cell of ["B6", "C2", "D4", "F6", "G2"]) game.debug({ op: "reveal", cell });
    expect(optionIds(game)).not.toContain("location:ask");
  });

  it("Busy Sidestreet takes 1 off events, on top of a rogue's own discount, and not off items", () => {
    const game = inside("F4", "busy-sidestreet");
    const event = inHand(game, "spider", "hidden-cache");
    const cost = (uid: number) => {
      game.debug({ op: "setGear", rogue: "spider", value: 0 });
      let gear = 0;
      while (!optionIds(game).includes(`play:${uid}`)) {
        game.debug({ op: "setGear", rogue: "spider", value: ++gear });
      }
      return gear;
    };
    const there = [event, inHand(game, "spider", "crowbar")].map(cost);
    game.debug({ op: "placeRogue", rogue: "spider", cell: "G4" });
    const away = [event, inHand(game, "spider", "crowbar")].map(cost);
    expect(there[0]).toBe(Math.max(0, (away[0] as number) - 1));
    expect(there[1]).toBe(away[1]);
  });
});

describe("storefronts", () => {
  it("the Bar reveals a hideout on a success, and can be tried until it gives one", () => {
    const game = inside("G5", "bar", { dice: [1, 2, 6, 6] });
    for (const [stat, found] of [
      ["might", false],
      ["mind", true],
    ] as const) {
      game.choose("spider", "location:listen");
      game.choose("spider", `choice:${stat}`);
      roll(game);
      passWindows(game);
      if (found) game.choose("spider", "choice:G2");
      expect(front(game, "G2")?.revealed).toBe(found);
    }
    expect(optionIds(game)).not.toContain("location:listen");
  });

  it("the Fence gives 1 more gear for a scrapped card", () => {
    const game = inside("G5", "fence");
    game.choose("spider", `scrap:${inHand(game, "spider", "shiv")}`);
    expect(rogue(game, "spider").gear).toBe(8);
  });

  it("the Gambling Den takes 2 gear a try, adds no stat, and pays once", () => {
    const game = inside("G5", "gambling-den", { dice: [4, 5, 5, 5] });
    game.choose("spider", "location:gamble");
    const trigger = pending(game).trigger;
    if (trigger?.kind !== "beforeTest") throw new Error("no test");
    expect(testStatus(game.state, trigger.test)).toMatchObject({ terms: [], modifier: 0 });
    roll(game);
    passWindows(game);
    expect(rogue(game, "spider").gear).toBe(3);
    game.choose("spider", "location:gamble");
    roll(game);
    passWindows(game);
    expect(rogue(game, "spider").gear).toBe(7);
    expect(game.state.bonusXp).toBe(1);
    expect(optionIds(game)).not.toContain("location:gamble");
  });

  it("the Inn shuffles up to 5 discards back, once each", () => {
    const game = inside("G5", "inn");
    expect(optionIds(game)).not.toContain("location:rest");
    for (const id of ["shiv", "lockpicks"]) {
      game.debug({ op: "discardCard", rogue: "spider", defId: id });
    }
    const { discard, deck } = rogue(game, "spider");
    const [cards, before] = [[...discard], deck.length];
    game.choose("spider", "location:rest");
    game.choose("spider", "choice:cards", cards);
    expect(rogue(game, "spider").discard).toEqual([]);
    expect(rogue(game, "spider").deck).toHaveLength(before + 2);
    game.debug({ op: "discardCard", rogue: "spider", defId: "shiv" });
    expect(optionIds(game)).not.toContain("location:rest");
  });

  it("the Market takes 1 off items", () => {
    const game = inside("G5", "market");
    game.choose("spider", `play:${inHand(game, "spider", "crowbar")}`);
    const there = rogue(game, "spider").gear;
    const plain = warrens();
    plain.choose("spider", `play:${inHand(plain, "spider", "crowbar")}`);
    expect(there).toBe(rogue(plain, "spider").gear + 1);
  });
});

describe("hideouts", () => {
  it("the Surgeon heals 2 or treats an injury, once each", () => {
    const game = inside("D4", "surgeon");
    expect(optionIds(game)).not.toContain("location:treat");
    game.debug({ op: "setHealth", rogue: "spider", value: 3 });
    game.debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "location:treat");
    expect(pending(game).options).toHaveLength(2);
    game.choose("spider", "choice:heal");
    expect(rogue(game, "spider").health).toBe(5);
    expect(optionIds(game)).not.toContain("location:treat");
  });

  it("the Pact Altar adds 2 to an enemy's Defense and Awareness there, once revealed", () => {
    const game = warrens({ D4: "pact-altar" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D4" });
    const [guard] = game.state.enemies;
    if (!guard) throw new Error("no guard");
    const before = enemyVitals(game.state, guard.uid);
    game.debug({ op: "reveal", cell: "D4" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D4" });
    const after = enemyVitals(game.state, guard.uid);
    expect(after.defense).toBe(before.defense + 2);
    expect(after.awareness).toBe(before.awareness + 2);
    game.choose("spider", `attack:${guard.uid}`);
    expect(pending(game).trigger).toMatchObject({ test: { target: after.defense } });
  });

  it("the Pact Altar takes 2 off Spells", () => {
    const cost = (cell: string) => {
      const game = inside("D4", "pact-altar", { rogues: ["whisper"] }, "whisper");
      game.debug({ op: "placeRogue", rogue: "whisper", cell });
      game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell });
      game.debug({ op: "setGear", rogue: "whisper", value: 9 });
      game.choose("whisper", `play:${inHand(game, "whisper", "blood-lance")}`);
      return 9 - rogue(game, "whisper").gear;
    };
    expect(cost("D4")).toBe(Math.max(0, cost("G4") - 2));
  });

  it("the Safehouse is a way out, and so is an exit", () => {
    const game = inside("D4", "safehouse");
    game.choose("spider", "location:escape");
    expect(rogue(game, "spider").status).toBe("escaped");
    game.choose("lydia", "move:H4");
    expect(game.state.result?.escaped).toEqual(["spider", "lydia"]);
  });
});

describe("the Alarm", () => {
  /** A game whose Alarm rises to this level at the end of its first round, setting off the thresholds it skipped too. */
  function alarmed(level: number): Game {
    // Threats that touch neither the locks nor the map.
    const game = warrens({}, { threats: ["thrown-brick", "thrown-brick"] });
    game.debug({ op: "setAlarm", value: level - 1 });
    return game;
  }

  it("reveals a random hideout at 8, with a lock on it for each rogue beside its own", () => {
    const game = alarmed(8);
    endRound(game);
    const found = game.state.locations.filter((l) => l.back === "hideout-back" && l.revealed);
    expect(found).toHaveLength(1);
    expect(found[0]?.locks).toBe(4);
  });

  it("puts 2 locks for each rogue on the exit nearest them at 16", () => {
    const game = alarmed(16);
    game.debug({ op: "reveal", cell: "G7" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "G7" });
    endRound(game);
    expect([locks(game, "H4"), locks(game, "G8"), locks(game, "A4")]).toEqual([2, 2, 0]);
  });

  it("has each rogue draw 2 threats a round from 24", () => {
    const game = alarmed(24);
    expect(roundOutlook(game.state).threats.count).toBe(2);
    endRound(game);
    expect(game.state.log).toContainEqual({ type: "threatsEach", count: 2 });
    expect(roundOutlook(game.state).threats).toMatchObject({
      count: 4,
      text: "Each rogue draws 2 cards: 4 in all.",
    });
  });

  it("kills every rogue at 32", () => {
    const game = alarmed(32);
    endRound(game);
    expect(game.state.result?.dead).toEqual(["spider", "lydia"]);
  });
});

describe("threats", () => {
  /** Spider alone at F4, an alley, with the round's first threat this one. */
  const facing = (threat: string, setup: TestSetup = {}) =>
    inside("F4", "nondescript-alley", { rogues: ["spider"], threats: [threat], ...setup });

  const uidOf = (game: Game, defId: string) =>
    game.state.enemies.find((e) => e.defId === defId)?.uid as number;
  const burdens = (game: Game) => burdensOf(game.state, "spider").map((b) => b.defId);

  /** The test waiting, as it stands. */
  function status(game: Game) {
    const trigger = pending(game).trigger;
    if (trigger?.kind !== "beforeTest") throw new Error("no test");
    return testStatus(game.state, trigger.test);
  }

  /** Attacks with these dice, and nothing added. */
  function attack(game: Game, enemy: number, dice: [number, number]): void {
    game.debug({ op: "forceDice", values: dice });
    game.choose("spider", `attack:${enemy}`);
    passWindows(game);
  }

  it("are 27 cards, with the Gang Barracks' two Street Toughs apart from them", () => {
    const { threatDeck, setAside, cards } = warrens().state;
    expect(threatDeck).toHaveLength(27);
    const aside = setAside.map((uid) => cards[uid]?.defId);
    expect(aside.filter((id) => id === "street-tough")).toHaveLength(2);
    expect(aside).toHaveLength(2 + BOSSES.length);
  });

  it("the Gang Barracks brings in two Street Toughs as it is revealed", () => {
    const game = warrens({ D4: "gang-barracks" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D3" });
    game.debug({ op: "setLocks", cell: "D4", locks: 0 });
    game.debug({ op: "setLocks", cell: "D3", locks: 0 });
    game.choose("spider", "move:D4");
    const at = game.state.enemies.map((e) => [e.defId, e.location]);
    expect(at.slice(1)).toEqual([
      ["street-tough", "D4"],
      ["street-tough", "D4"],
    ]);
  });

  it.each([
    ["dexterity", [1, 2], 0],
    ["mind", [6, 6], 6],
  ] as const)("Cutpurse is tested with %s, and takes all gear on a failure", (stat, dice, left) => {
    const game = facing("cutpurse", { dice: [...dice] });
    game.debug({ op: "setGear", rogue: "spider", value: 6 });
    game.choose("spider", "endTurn");
    game.choose("spider", `choice:${stat}`);
    roll(game);
    // Before the next round's Refresh gives 1.
    const lost = game.state.log.findLast((e) => e.type === "gear" && e.amount < 0);
    expect(lost).toEqual(left === 0 ? { type: "gear", rogue: "spider", amount: -6 } : undefined);
  });

  it("each Urchin takes 1 off every roll made in its room, by name", () => {
    const game = inside("F4", "nondescript-alley");
    for (let i = 0; i < 2; i++) game.debug({ op: "spawnEnemy", defId: "urchin", cell: "F4" });
    game.debug({ op: "spawnEnemy", defId: "urchin", cell: "G4" });
    game.choose("spider", "sneak");
    const { terms, modifier } = status(game);
    expect(terms.slice(1)).toMatchObject([
      { kind: "standing", label: "Urchin", value: -1 },
      { kind: "standing", label: "Urchin", value: -1 },
    ]);
    expect(modifier).toBe((terms[0]?.value ?? 0) - 2);
    game.debug({ op: "forceDice", values: [3, 4] });
    roll(game);
    passWindows(game);
    const done = game.state.log.findLast((e) => e.type === "testResolved");
    expect(done).toMatchObject({ result: { total: 7 + modifier } });
  });

  it("an Urchin killed by a roll still counted on it", () => {
    const game = facing("thrown-brick");
    game.debug({ op: "spawnEnemy", defId: "urchin", cell: "F4" });
    attack(game, uidOf(game, "urchin"), [6, 6]);
    expect(game.state.enemies).toEqual([]);
    const done = game.state.log.findLast((e) => e.type === "testResolved");
    if (done?.type !== "testResolved") throw new Error("no test");
    const terms = resolvedTestTerms(game.state, done.test, done.result);
    expect(terms.map((t) => t.label)).toContain("Urchin");
  });

  it("a Street Tough goes for an action and 3 gear, which isn't a kill", () => {
    const game = inside("F4", "nondescript-alley");
    for (let i = 0; i < 2; i++) game.debug({ op: "spawnEnemy", defId: "street-tough", cell: "F4" });
    const [first, second] = game.state.enemies.map((e) => e.uid);
    game.debug({ op: "setGear", rogue: "spider", value: 2 });
    expect(optionIds(game)).not.toContain("enemy:street-tough:pay-off");
    game.debug({ op: "setGear", rogue: "spider", value: 4 });
    expect(optionIds(game).filter((id) => id.startsWith("enemy:"))).toHaveLength(1);
    game.choose("spider", "enemy:street-tough:pay-off");
    expect(pending(game).options.map((o) => o.enemy)).toEqual([first, second]);
    expect(backOut(game)).toMatchObject({ rogue: "spider", commands: 1 });
    game.choose("spider", `choice:${second}`);
    expect(game.state.enemies.map((e) => e.uid)).toEqual([first]);
    expect(rogue(game, "spider")).toMatchObject({ gear: 1, actionsLeft: 3 });
    expect(game.state.humansKilled).toBe(0);
    expect(game.state.defeated).toEqual([]);
  });

  it("a Knife Wound hurts at the end of its rogue's turn until a test sheds it", () => {
    const game = inside("F4", "nondescript-alley", { dice: [1, 2, 6, 6] });
    game.debug({ op: "giveDanger", rogue: "spider", defId: "knife-wound" });
    const { health } = rogue(game, "spider");
    game.choose("spider", "endTurn");
    roll(game);
    passWindows(game);
    expect(rogue(game, "spider").health).toBe(health - 1);
    expect(game.state.activeRogue).toBe("lydia");
    // Not at the end of anyone else's.
    game.choose("lydia", "endTurn");
    expect(pending(game).trigger).not.toMatchObject({ test: { label: "Knife Wound" } });
    expect(burdens(game)).toContain("knife-wound");
  });

  it("a Hit Man attacks everyone in his room, then is gone", () => {
    const game = inside("F4", "nondescript-alley");
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "F4" });
    game.debug({ op: "spawnEnemy", defId: "hit-man", cell: "F4" });
    const man = uidOf(game, "hit-man");
    endRound(game);
    const hits = game.state.log.filter((e) => e.type === "enemyAttacked" && e.enemy === man);
    expect(hits).toMatchObject([{ rogue: "spider" }, { rogue: "lydia" }]);
    expect(game.state.log).toContainEqual({ type: "enemyDiscarded", enemy: man });
  });

  it("a Hit Man is gone after one attack on a rogue leaving, even a dodged one", () => {
    const game = inside("F4", "nondescript-alley");
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "spawnEnemy", defId: "hit-man", cell: "F4" });
    const { health } = rogue(game, "spider");
    game.choose("spider", "move:G4");
    game.choose("spider", `play:${inHand(game, "spider", "dodge")}`);
    passWindows(game);
    expect(rogue(game, "spider")).toMatchObject({ health, location: "G4" });
    expect(game.state.enemies).toEqual([]);
  });

  it("Loaded Dice counts the lower die twice for all of the next turn, and is then gone", () => {
    const game = inside("F4", "nondescript-alley", { threats: ["loaded-dice", "bar-the-exits"] });
    endRound(game);
    passWindows(game);
    expect(burdens(game)).toEqual(["loaded-dice"]);
    game.debug({ op: "giveDanger", rogue: "spider", defId: "knife-wound" });
    game.debug({ op: "spawnEnemy", defId: "street-tough", cell: "F4" });
    game.choose("spider", "sneak");
    const { modifier, target, chance } = status(game);
    expect(chance).toBe(successChance(modifier, target, true));
    expect(chance).toBeLessThan(successChance(modifier, target));
    game.debug({ op: "forceDice", values: [2, 5] });
    roll(game);
    passWindows(game);
    const sneak = game.state.log.findLast((e) => e.type === "testResolved");
    if (sneak?.type !== "testResolved") throw new Error("no test");
    expect(sneak.result.total).toBe(4 + modifier);
    const [lost] = resolvedTestTerms(game.state, sneak.test, sneak.result);
    expect(lost).toMatchObject({ kind: "dice", label: "Loaded Dice", value: -3 });
    // The end of the turn is part of it.
    game.choose("spider", "endTurn");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Knife Wound" } });
    expect(pending(game).trigger).toHaveProperty("test.lowerDieTwice");
    passWindows(game);
    expect(burdens(game)).not.toContain("loaded-dice");
  });

  it("Loaded Dice leaves a single 1 to its total: only double 1s fail outright", () => {
    const game = inside("F4", "nondescript-alley");
    game.debug({ op: "giveDanger", rogue: "spider", defId: "loaded-dice" });
    game.debug({ op: "spawnEnemy", defId: "urchin", cell: "F4" });
    game.choose("spider", `attack:${uidOf(game, "urchin")}`);
    const { chance, modifier, target } = status(game);
    expect(modifier + 2).toBeLessThan(target);
    expect(chance).toBe(successChance(modifier, target, true));
    expect(successChance(8, 10, true)).toBe(35 / 36);
  });

  it.each([
    [[1, 2], 2],
    [[6, 6], 0],
  ] as const)("Thrown Brick with %j deals %i", (dice, damage) => {
    const game = facing("thrown-brick", { dice: [...dice] });
    const { health } = rogue(game, "spider");
    game.choose("spider", "endTurn");
    roll(game);
    passWindows(game);
    expect(rogue(game, "spider").health).toBe(health - damage);
  });

  it("Razor Wire hurts whoever leaves its room, hidden or not, until it is cut", () => {
    const game = facing("razor-wire");
    endRound(game);
    const wire = front(game, "F4")?.attachments[0] as number;
    expect(game.state.cards[wire]?.defId).toBe("razor-wire");
    rogue(game, "spider").hidden = true;
    const { health } = rogue(game, "spider");
    const move = pending(game).options.find((o) => o.id === "move:G4");
    if (!move) throw new Error("can't move");
    expect(provokedBy(game.state, move)).toMatchObject({
      dangers: [wire],
      damage: 1,
      text: "Razor Wire hurts Spider on the way out, for 1 damage.",
    });
    game.choose("spider", "move:G4");
    passWindows(game);
    expect(rogue(game, "spider")).toMatchObject({ health: health - 1, location: "G4" });
    game.choose("spider", "move:F4");
    game.debug({ op: "forceDice", values: [1, 2, 6, 6] });
    for (const left of [1, 0]) {
      game.choose("spider", "danger:razor-wire");
      expect(backOut(game)).toMatchObject({ commands: 1 });
      roll(game);
      passWindows(game);
      expect(front(game, "F4")?.attachments).toHaveLength(left);
    }
    expect(optionIds(game)).not.toContain("danger:razor-wire");
  });

  it("Razor Wire that kills a rogue leaves them where they were", () => {
    const game = inside("F4", "nondescript-alley");
    game.debug({ op: "attachDanger", cell: "F4", defId: "razor-wire" });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", "move:G4");
    passWindows(game);
    expect(rogue(game, "spider").status).toBe("dead");
    expect(game.state.log.some((e) => e.type === "moved")).toBe(false);
  });

  it("Bar the Exits puts 3 locks on the exit nearest the rogue who drew it", () => {
    const game = facing("bar-the-exits");
    game.debug({ op: "placeRogue", rogue: "spider", cell: "G4" });
    game.choose("spider", "endTurn");
    passWindows(game);
    expect(locks(game, "H4")).toBe(3);
  });

  it("Best Served Cold takes a card on a turn's second move and no other, and stays", () => {
    const game = inside("F4", "shortcut");
    game.debug({ op: "giveDanger", rogue: "spider", defId: "best-served-cold" });
    const deck = () => rogue(game, "spider").deck.length;
    const start = deck();
    const after = ["G4", "F4", "G4"].map((cell) => {
      game.choose("spider", `move:${cell}`);
      return start - deck();
    });
    expect(after).toEqual([0, 1, 1]);
    expect(burdens(game)).toEqual(["best-served-cold"]);
  });

  it("Dig Two Graves goes off as its rogue hurts an enemy: 2 damage, and it is gone", () => {
    const game = inside("F4", "nondescript-alley");
    game.debug({ op: "giveDanger", rogue: "spider", defId: "dig-two-graves" });
    game.debug({ op: "spawnEnemy", defId: "street-tough", cell: "F4" });
    const { health } = rogue(game, "spider");
    attack(game, uidOf(game, "street-tough"), [1, 1]);
    expect(rogue(game, "spider").health).toBe(health);
    attack(game, uidOf(game, "street-tough"), [6, 6]);
    expect(rogue(game, "spider").health).toBe(health - 2);
    expect(burdens(game)).toEqual([]);
  });

  it("Dig Two Graves goes off for a Spell too, once its price is settled", () => {
    const game = inside("F4", "nondescript-alley", { rogues: ["whisper"] }, "whisper");
    game.debug({ op: "giveDanger", rogue: "whisper", defId: "dig-two-graves" });
    game.debug({ op: "spawnEnemy", defId: "street-tough", cell: "F4" });
    game.debug({ op: "setGear", rogue: "whisper", value: 9 });
    game.debug({ op: "forceDice", values: [6, 6] });
    const { health } = rogue(game, "whisper");
    game.choose("whisper", `play:${inHand(game, "whisper", "blood-lance")}`);
    game.choose("whisper", `choice:${uidOf(game, "street-tough")}`);
    roll(game);
    passWindows(game);
    expect(rogue(game, "whisper").health).toBe(health - 2);
  });

  it("Dig Two Graves is shed by a Mind test at the end of the turn", () => {
    const game = inside("F4", "nondescript-alley", { dice: [6, 6] });
    game.debug({ op: "giveDanger", rogue: "spider", defId: "dig-two-graves" });
    game.choose("spider", "endTurn");
    roll(game);
    passWindows(game);
    expect(burdens(game)).toEqual([]);
  });

  describe("Turned Around", () => {
    /** Spider at G4, the start, about to draw it. `alleys` are face up. */
    const lost = (alleys: string[]) => {
      const game = warrens({}, { rogues: ["spider"], threats: ["turned-around"] });
      for (const cell of alleys) game.debug({ op: "reveal", cell });
      return game;
    };
    const drawn = (game: Game) => {
      game.choose("spider", "endTurn");
      passWindows(game);
      return rogue(game, "spider").location;
    };

    it("takes its rogue to a revealed alley 2 away, before one next to them", () => {
      expect(drawn(lost(["F4", "E4"]))).toBe("E4");
    });

    it("takes them to one next to them when there is none 2 away", () => {
      expect(drawn(lost(["F4"]))).toBe("F4");
    });

    it("does nothing with no revealed alley that near", () => {
      expect(drawn(lost([]))).toBe("G4");
    });

    it("draws the attacks of the enemies they leave", () => {
      const game = lost(["E4"]);
      game.debug({ op: "spawnEnemy", defId: "street-tough", cell: "G4" });
      drawn(game);
      const attacks = game.state.log.filter((e) => e.type === "enemyAttacked");
      expect(attacks.map((e) => e.leaving ?? false)).toEqual([false, true]);
    });
  });
});

describe("bosses", () => {
  /** Spider at D5, a storefront, about to walk into the hideout at D4, where this boss waits. */
  function hunting(boss: string, setup: TestSetup = {}, hideout = "surgeon"): Game {
    const game = inside("D5", "fence", { bosses: [boss], ...setup });
    for (const [cell, id] of [["D4", hideout]] as const) {
      const at = front(game, cell);
      if (at) at.front = id;
    }
    game.debug({ op: "setLocks", cell: "D4", locks: 0 });
    return game;
  }

  /** The same, with the boss found and Spider's turn just begun. */
  function found(boss: string, setup: TestSetup = {}, hideout = "surgeon"): Game {
    const game = hunting(boss, setup, hideout);
    game.choose("spider", "move:D4");
    return game;
  }

  const boss = (game: Game, defId: string) => game.state.enemies.find((e) => e.defId === defId);
  const objective = (game: Game, id: string) =>
    missionScore(game.state).objectives.find((o) => o.id === id);

  /** Attacks with a double 6 until the boss has this much health left. */
  function wound(game: Game, defId: string, left: number): void {
    const uid = boss(game, defId)?.uid as number;
    while (boss(game, defId) && enemyVitals(game.state, uid).health > left) {
      if (!optionIds(game).includes(`attack:${uid}`)) endRound(game);
      game.debug({ op: "setHealth", rogue: "spider", value: 8 });
      game.debug({ op: "setAlarm", value: 0 });
      game.debug({ op: "placeRogue", rogue: "spider", cell: boss(game, defId)?.location ?? "D4" });
      game.debug({ op: "forceDice", values: [6, 6] });
      game.choose("spider", `attack:${uid}`);
      roll(game);
    }
  }

  it("wait one under each hideout, in an order of chance", () => {
    const orders = [1, 2, 3, 4, 5, 6].map((seed) => {
      const { setAside, cards } = warrens({}, { seed }).state;
      return setAside.map((uid) => cards[uid]?.defId ?? "").filter((id) => BOSSES.includes(id));
    });
    for (const order of orders) expect([...order].sort()).toEqual([...BOSSES].sort());
    expect(new Set(orders.map((o) => o.join())).size).toBeGreaterThan(1);
  });

  it("appear as their hideout is revealed, by whatever reveals it", () => {
    expect(boss(found("laris"), "laris")?.location).toBe("D4");
    const game = inside("F4", "beggars-row", { bosses: ["mavic", "kella"] });
    game.choose("spider", "location:ask");
    game.choose("spider", "choice:C2");
    expect(game.state.enemies.map((e) => [e.defId, e.location])).toContainEqual(["mavic", "C2"]);
  });

  it("have health for each rogue", () => {
    const uids = (game: Game, id: string) => enemyVitals(game.state, boss(game, id)?.uid as number);
    expect(uids(found("kella"), "kella").maxHealth).toBe(10);
    expect(uids(found("kella", { rogues: ["spider"] }), "kella").maxHealth).toBe(5);
  });

  it("Harlowe is 2 stronger in a hideout, found or not, and nowhere else", () => {
    const game = found("harlowe");
    const now = () => {
      const { defense, awareness } = enemyVitals(game.state, boss(game, "harlowe")?.uid as number);
      return [defense, awareness];
    };
    expect(now()).toEqual([11, 11]);
    const harlowe = boss(game, "harlowe");
    if (!harlowe) throw new Error("no Harlowe");
    harlowe.location = "D5";
    expect(now()).toEqual([9, 9]);
    harlowe.location = "G2";
    expect(front(game, "G2")?.revealed).toBe(false);
    expect(now()).toEqual([11, 11]);
  });

  it("Harlowe killed is the main objective, and isn't one of the other humans", () => {
    const game = found("harlowe", { rogues: ["spider"] });
    wound(game, "harlowe", 0);
    expect(objective(game, "harlowe")).toMatchObject({ standing: "done", xp: 5 });
    expect(objective(game, "no-other-humans")?.standing).toBe("open");
  });

  it("Harlowe spared is lost", () => {
    const game = found("harlowe", { rogues: ["spider"] });
    wound(game, "harlowe", 1);
    if (!optionIds(game).includes("draw")) endRound(game);
    game.debug({
      op: "placeRogue",
      rogue: "spider",
      cell: boss(game, "harlowe")?.location ?? "D4",
    });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", `play:${inHand(game, "spider", "chokehold")}`);
    game.choose("spider", `choice:${boss(game, "harlowe")?.uid}`);
    roll(game);
    game.choose("spider", "choice:yes");
    expect(objective(game, "harlowe")).toMatchObject({
      standing: "lost",
      progress: "Harlowe was spared.",
    });
  });

  it("a lieutenant killed is done, and so is another human's life lost apart", () => {
    const game = found("seva", { rogues: ["spider"] });
    wound(game, "seva", 0);
    expect(objective(game, "seva")).toMatchObject({
      standing: "done",
      progress: "Seva was defeated.",
    });
    expect(objective(game, "no-other-humans")?.standing).toBe("open");
    game.debug({ op: "spawnEnemy", defId: "urchin", cell: rogue(game, "spider").location ?? "D4" });
    wound(game, "urchin", 0);
    expect(objective(game, "no-other-humans")?.standing).toBe("lost");
  });

  it("Kella can be subverted once hurt down to 1 health for each rogue", () => {
    const game = found("kella");
    expect(optionIds(game)).not.toContain("enemy:kella:subvert");
    const kella = boss(game, "kella");
    if (!kella) throw new Error("no Kella");
    kella.damage = 7;
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    expect(optionIds(game)).not.toContain("enemy:kella:subvert");
    kella.damage = 8;
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.choose("spider", "enemy:kella:subvert");
    expect(boss(game, "kella")).toBeUndefined();
    expect(game.state.humansKilled).toBe(0);
    expect(game.state.defeated).toEqual([]);
    expect(objective(game, "kella")).toMatchObject({
      standing: "done",
      progress: "Kella was subverted.",
    });
    expect(misplacedCard(game.state) ?? checkMoves(game.state)).toBeNull();
  });

  it("Seva takes 4 gear a time, once for each rogue, from any of them", () => {
    const game = found("seva");
    game.debug({ op: "setGear", rogue: "spider", value: 3 });
    expect(optionIds(game)).not.toContain("enemy:seva:subvert");
    game.debug({ op: "setGear", rogue: "spider", value: 4 });
    game.choose("spider", "enemy:seva:subvert");
    const uid = boss(game, "seva")?.uid as number;
    expect(rogue(game, "spider").gear).toBe(0);
    expect(enemySubversion(game.state, uid)).toEqual({ done: 1, of: 2 });
    expect(objective(game, "seva")?.progress).toBe(
      "Seva has 4 of 4 health left, and is 1 of 2 subverted.",
    );
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "D4" });
    game.choose("spider", "endTurn");
    game.choose("lydia", "enemy:seva:subvert");
    expect(objective(game, "seva")?.standing).toBe("done");
  });

  it("Mavic takes 1 damage a time, which nothing prevents, and counts it from a rogue it kills", () => {
    const game = found("mavic", { rogues: ["spider"] });
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", "enemy:mavic:subvert");
    expect(rogue(game, "spider").status).toBe("dead");
    expect(objective(game, "mavic")?.standing).toBe("done");
  });

  it("Laris takes a Mind test made while hidden, which leaves the rogue hidden", () => {
    const game = found("laris", { rogues: ["spider"] });
    expect(optionIds(game)).not.toContain("enemy:laris:subvert");
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "sneak");
    roll(game);
    game.debug({ op: "forceDice", values: [1, 1] });
    game.choose("spider", "enemy:laris:subvert");
    roll(game);
    expect(boss(game, "laris")).toBeDefined();
    expect(rogue(game, "spider").hidden).toBe(true);
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "enemy:laris:subvert");
    roll(game);
    expect(objective(game, "laris")?.standing).toBe("done");
  });

  it("one beaten at the Smugglers Den gives 1 XP more, and one beaten elsewhere none", () => {
    for (const [hideout, xp] of [
      ["smugglers-den", 1],
      ["surgeon", 0],
    ] as const) {
      const game = found("seva", { rogues: ["spider"] }, hideout);
      game.choose("spider", "enemy:seva:subvert");
      expect(missionScore(game.state)).toMatchObject({ foundXp: xp, xp: 2 + xp });
    }
  });

  it("not beaten by the end are lost, and nobody else killed is done", () => {
    const game = warrens({}, { bosses: BOSSES });
    game.debug({ op: "setAlarm", value: 31 });
    endRound(game);
    const standings = game.state.result?.objectives.map((o) => `${o.id} ${o.standing}`);
    expect(standings).toEqual([...BOSSES.map((id) => `${id} lost`), "no-other-humans done"]);
    expect(objective(game, "laris")?.progress).toBe("Laris was never found.");
  });
});

describe("whole games", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])("seed %i plays to the end", (seed) => {
    const random = randomSource(seed);
    const teams = [["spider", "lydia"], ["grav", "whisper", "zara", "falo"], ["falo"]];
    for (const bot of ["random", "exit"]) {
      const game = newGame({
        scenario: "warrens",
        seed,
        rogues: teams[seed % 3] as string[],
        pools: WARRENS.pools,
      });
      while (!game.over) {
        const prompt = pending(game);
        if (bot === "random") answer(game, randomOption(prompt, random), random);
        else answer(game, exitBotChoice(game, prompt));
      }
      expect(misplacedCard(game.state) ?? checkMoves(game.state)).toBeNull();
    }
  });
});
