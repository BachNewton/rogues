import { describe, expect, it } from "vitest";
import type { DebugChange } from "./engine/debug.ts";
import { Game } from "./game.ts";
import { type OptionPreview, optionPreviews } from "./optionPreview.ts";
import { successChance } from "./preview.ts";
import {
  answer,
  endTurn,
  inHand,
  newGame,
  pending,
  randomOption,
  randomSource,
  rogue,
  roll,
  stateFingerprint,
  type TestSetup,
} from "./testing.ts";
import type { GameEvent, Option } from "./types.ts";

function game(setup: TestSetup = {}, ...changes: DebugChange[]): Game {
  const g = newGame(setup);
  for (const change of changes) g.debug(change);
  return g;
}

const give = (defId: string, to = "spider"): DebugChange => ({ op: "giveCard", rogue: to, defId });
const gear = (to = "spider"): DebugChange => ({ op: "setGear", rogue: to, value: 20 });
const guard = (cell = "B1", defId = "imperial-guard"): DebugChange => ({
  op: "spawnEnemy",
  defId,
  cell,
});

function option(g: Game, id: string): Option {
  const found = pending(g).options.find((o) => o.id === id);
  if (!found) {
    throw new Error(
      `No ${id}: ${pending(g)
        .options.map((o) => o.id)
        .join(", ")}`,
    );
  }
  return found;
}
const preview = (g: Game, id: string) => optionPreviews(g)(option(g, id));

/** Plays an item, and gives the id of its one ability offered. */
function item(g: Game, defId: string, who = "spider"): string {
  const uid = inHand(g, who, defId);
  g.choose(who, `play:${uid}`);
  const found = pending(g).options.find((o) => o.kind === "ability" && o.card === uid);
  if (!found) throw new Error(`${defId} has nothing to do`);
  return found.id;
}

/** A preview's odds: "8 vs +2", for a roll it starts, "8 vs +2 -> +5" for one it changes, and so on into a choice. */
function told(p: OptionPreview | null): unknown {
  if (p === null) return null;
  switch (p.kind) {
    case "test":
      return `${p.chosen.target} vs ${p.now ? `+${p.now.modifier} -> ` : ""}+${p.chosen.modifier}`;
    case "outcome":
      return [p.now, p.chosen].map((o) => ({ made: o.status.result?.success, damage: o.damage }));
    case "choice":
      return p.answers.map((a) => told(a.preview));
  }
}

describe("a roll an option starts", () => {
  it("is what a basic action would test: a lock, an attack, hiding", () => {
    const g = game({}, guard());
    const enemy = g.state.enemies[0]?.uid;
    const lock = preview(g, "pickLock:B1");
    expect(lock).toMatchObject({ kind: "test", now: null, chosen: { target: 8, modifier: 2 } });
    expect(lock?.kind === "test" && lock.chosen.chance).toBeCloseTo(successChance(2, 8));
    expect(told(preview(g, `attack:${enemy}`))).toBe("8 vs +3");
    expect(told(preview(g, "hide"))).toBe("8 vs +1");
  });

  it("counts the round's bonus", () => {
    const g = game({}, give("masterstroke"), gear());
    g.choose("spider", `play:${inHand(g, "spider", "masterstroke")}`);
    expect(told(preview(g, "pickLock:B1"))).toBe("8 vs +4");
  });

  it("is told through the choice that comes first: an item's or a card's target", () => {
    for (const [defId, who, odds] of [
      ["lockpicks", "spider", ["8 vs +4"]],
      ["crowbar", "spider", ["8 vs +5"]],
      ["shiv", "spider", ["8 vs +5"]],
      ["rusty-sword", "spider", ["8 vs +4"]],
      ["hand-crossbow", "lydia", ["8 vs +1"]],
    ] as const) {
      const g = game({ rogues: [who, "zara"] }, gear(who), give(defId, who), guard());
      expect(told(preview(g, item(g, defId, who))), defId).toEqual(odds);
    }
    for (const [defId, odds] of [
      ["chokehold", ["8 vs +5"]],
      ["spycraft", ["8 vs +3"]],
      ["they-went-that-way", ["8 vs +3"]],
    ] as const) {
      const g = game({}, gear(), give(defId), guard());
      const card = `play:${inHand(g, "spider", defId)}`;
      expect(told(preview(g, card)), defId).toEqual(odds);
    }
  });

  it("differs with the answer, which has its own once the choice is asked", () => {
    const g = game({}, gear(), give("shiv"), guard(), guard("B1", "shadow-servitor"));
    const attack = item(g, "shiv");
    expect(told(preview(g, attack))).toEqual(["8 vs +5", "12 vs +5"]);
    g.choose("spider", attack);
    expect(pending(g).options.map((o) => told(optionPreviews(g)(o)))).toEqual([
      "8 vs +5",
      "12 vs +5",
    ]);
  });

  it("is the item's own hiding, or picking a lock unseen: Stolen Uniform, Silent Boots, Sonoscope", () => {
    const uniform = game({}, gear(), give("stolen-uniform"), guard());
    expect(told(preview(uniform, item(uniform, "stolen-uniform")))).toBe("8 vs +4");
    const sonoscope = game({}, gear(), give("sonoscope"));
    expect(told(preview(sonoscope, item(sonoscope, "sonoscope")))).toEqual(["8 vs +2"]);

    const boots = game(
      {},
      gear(),
      give("silent-boots"),
      { op: "placeRogue", rogue: "spider", cell: "D2" },
      { op: "setLocks", cell: "D2", locks: 0 },
      { op: "setLocks", cell: "C2", locks: 0 },
      { op: "reveal", cell: "C2" },
      guard("C2"),
    );
    boots.choose("spider", `play:${inHand(boots, "spider", "silent-boots")}`);
    boots.choose("spider", "move:C2");
    expect(pending(boots).trigger?.kind).toBe("afterMove");
    const hide = pending(boots).options.find((o) => o.kind === "ability");
    expect(told(optionPreviews(boots)(hide as Option))).toBe("8 vs +1");
  });

  it("is a room's own action: Barlo's Cell by Will or Might, Holding Cells", () => {
    const barlo = game(
      { rogues: ["zara", "spider"] },
      { op: "placeRogue", rogue: "zara", cell: "A1" },
      { op: "reveal", cell: "A1" },
    );
    expect(told(preview(barlo, "location:convince"))).toEqual(["9 vs +1", "9 vs +2"]);
    barlo.choose("zara", "location:convince");
    expect(told(preview(barlo, "choice:will"))).toBe("9 vs +1");
    expect(told(preview(barlo, "choice:might"))).toBe("9 vs +2");
    const cells = game({}, { op: "placeRogue", rogue: "spider", cell: "C1" });
    expect(told(preview(cells, "location:deal"))).toBe("7 vs +3");
  });

  it("is one that comes with something else: a trap next door, an injury at the turn's end", () => {
    const g = game(
      {},
      { op: "setLocks", cell: "B1", locks: 0 },
      { op: "setLocks", cell: "B2", locks: 0 },
      { op: "reveal", cell: "B2" },
      { op: "giveInjury", rogue: "spider", defId: "sprained-ankle" },
    );
    expect(told(preview(g, "move:B2"))).toBe("8 vs +1");
    expect(told(preview(g, "endTurn"))).toBe("10 vs +3");
  });
});

describe("a roll an option changes", () => {
  it("is given with the boost and without it", () => {
    const g = game({}, gear(), give("good-luck-charm"), give("skillful"), give("finesse"));
    g.choose("spider", `play:${inHand(g, "spider", "good-luck-charm")}`);
    g.choose("spider", "pickLock:B1");
    const boosts = pending(g).options.filter((o) => o.kind !== "roll");
    expect(boosts.map((o) => told(optionPreviews(g)(o))).sort()).toEqual([
      "8 vs +2 -> +3",
      "8 vs +2 -> +4",
      "8 vs +2 -> +5",
    ]);
    const finesse = preview(g, `play:${inHand(g, "spider", "finesse")}`);
    expect(finesse?.kind === "test" && finesse.test.extraLocks).toBe(1);
    g.choose("spider", `play:${inHand(g, "spider", "skillful")}`);
    expect(told(preview(g, `play:${inHand(g, "spider", "finesse")}`))).toBe("8 vs +5 -> +7");
    expect(preview(g, "roll")).toBeNull();
  });

  it("is an attack's, for Brute Force", () => {
    const g = game({}, gear(), give("brute-force"), guard());
    g.choose("spider", `attack:${g.state.enemies[0]?.uid}`);
    expect(told(preview(g, `play:${inHand(g, "spider", "brute-force")}`))).toBe("8 vs +3 -> +5");
  });

  it("is the same whichever card Falo discards, before he chooses and as he does", () => {
    const g = game({ rogues: ["falo", "spider"] });
    g.choose("falo", "pickLock:B1");
    const each = rogue(g, "falo").hand.map(() => "8 vs +2 -> +4");
    expect(told(preview(g, "rogueAbility:falo"))).toEqual(each);
    g.choose("falo", "rogueAbility:falo");
    expect(pending(g).options.map((o) => told(optionPreviews(g)(o)))).toEqual(each);
  });
});

describe("what a success gains", () => {
  it("is what the option itself adds, not what the roll already had", () => {
    const g = game({}, gear(), give("finesse"), give("finesse"), give("skillful"));
    const gains = (id: string) => {
      const p = preview(g, id);
      return p?.kind === "test" ? p.gains : null;
    };
    expect(gains("pickLock:B1")).toEqual({ bonusDamage: 0, extraLocks: 0 });
    g.choose("spider", "pickLock:B1");
    const play = (defId: string) => `play:${inHand(g, "spider", defId)}`;
    expect(gains(play("finesse"))).toEqual({ bonusDamage: 0, extraLocks: 1 });
    g.choose("spider", play("finesse"));
    expect(gains(play("finesse"))).toEqual({ bonusDamage: 0, extraLocks: 1 });
    expect(gains(play("skillful"))).toEqual({ bonusDamage: 0, extraLocks: 0 });
  });
});

describe("a roll already made", () => {
  /** A lock pick of Spider's rolled, with cards in hand to answer it. */
  function rolled(dice: [number, number], ...cards: string[]): Game {
    const g = game({}, gear(), ...cards.map((c) => give(c)), { op: "forceDice", values: dice });
    g.choose("spider", "pickLock:B1");
    roll(g);
    return g;
  }

  it("comes out for certain: saved, or still short", () => {
    const saved = rolled([2, 2], "all-according-to-plan");
    const plan = preview(saved, `play:${inHand(saved, "spider", "all-according-to-plan")}`);
    expect(plan).toMatchObject({
      kind: "outcome",
      now: { status: { result: { success: false, margin: -2 } } },
      chosen: { status: { chance: 1, result: { success: true, margin: 0 } } },
    });
    const short = rolled([1, 2], "sleight-of-hand");
    expect(preview(short, `play:${inHand(short, "spider", "sleight-of-hand")}`)).toMatchObject({
      chosen: { status: { result: { success: true, total: 10 } } },
    });
    // Passing leaves it as it stands.
    expect(told(preview(short, "pass:spider"))).toEqual([
      { made: false, damage: 0 },
      { made: false, damage: 0 },
    ]);
  });

  it("says the damage each margin would deal: Hail of Arrows, asked about a Dodge or not", () => {
    for (const dodge of [false, true]) {
      const g = game(
        { encounters: ["hail-of-arrows", "heightened-security"] },
        gear(),
        give("sleight-of-hand"),
        { op: "placeRogue", rogue: "spider", cell: "B4" },
        ...(dodge ? [give("dodge")] : []),
      );
      endTurn(g);
      g.choose("lydia", "endTurn");
      // 1 + 2 + 1 is 6 short of 10; with a 6 for the 1, 1 short.
      g.debug({ op: "forceDice", values: [1, 2] });
      g.choose("spider", "roll");
      expect(told(preview(g, `play:${inHand(g, "spider", "sleight-of-hand")}`))).toEqual([
        { made: false, damage: 2 },
        { made: false, damage: 1 },
      ]);
    }
  });

  it("says the damage an enemy that strikes back would deal", () => {
    const g = game({}, gear(), give("all-according-to-plan"), guard("B1", "varick"), {
      op: "forceDice",
      values: [1, 2],
    });
    g.choose("spider", `attack:${g.state.enemies[0]?.uid}`);
    roll(g);
    expect(told(preview(g, `play:${inHand(g, "spider", "all-according-to-plan")}`))).toEqual([
      { made: false, damage: 2 },
      { made: true, damage: 0 },
    ]);
  });
});

describe("what a preview never tells", () => {
  it("is that a face-down room is a trap: it has none, whichever room it is", () => {
    const g = game(
      {},
      { op: "setLocks", cell: "B1", locks: 0 },
      { op: "setLocks", cell: "B2", locks: 0 },
      give("quick"),
    );
    expect(g.state.locations.find((l) => l.cell === "B2")).toMatchObject({
      front: "trapped-hallway",
      revealed: false,
    });
    expect(preview(g, "move:B2")).toBeNull();
    expect(preview(g, `play:${inHand(g, "spider", "quick")}`)).toBeNull();
  });

  it("is anything past a draw, a shuffle or a die", () => {
    const g = game({ encounters: ["raise-the-alarm", "raise-the-alarm"] });
    expect(preview(g, "draw")).toBeNull();
    g.choose("spider", "endTurn");
    // The turn's end leads to an encounter that rolls: nobody knows that yet.
    expect(preview(g, "endTurn")).toBeNull();
  });

  it("is what Not Today would bring, though what passing leads to is known", () => {
    const g = game(
      { encounters: ["raise-the-alarm", "crack-under-pressure"] },
      gear(),
      give("not-today"),
    );
    endTurn(g);
    g.choose("lydia", "endTurn");
    expect(pending(g).trigger?.kind).toBe("encounterDrawn");
    expect(preview(g, `play:${inHand(g, "spider", "not-today")}`)).toBeNull();
    expect(told(preview(g, "pass:spider"))).toBe("12 vs +1");
  });

  it("is anything of what a choice with no roll in it does", () => {
    const g = game({}, gear(), give("first-aid"), { op: "setHealth", rogue: "spider", value: 3 });
    expect(preview(g, `play:${inHand(g, "spider", "first-aid")}`)).toBeNull();
  });
});

describe("in every game", () => {
  const REVEALS: GameEvent["type"][] = ["rolled", "shuffled", "revealed", "encounterDrawn"];

  it("a preview is what choosing the option then does, changes nothing, and is behind no reveal", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const g = new Game({ seed, rogues: ["spider", "lydia", "zara", "falo"] });
      const random = randomSource(seed);
      for (let n = 0; n < 150 && g.state.pending; n++) {
        const previews = optionPreviews(g);
        const chosen = randomOption(pending(g), random);
        const before = stateFingerprint(g.state);
        const p = previews(chosen);
        expect(stateFingerprint(g.state)).toBe(before);
        const { log } = g.state;
        const from = log.length;
        answer(g, chosen, random);
        const done = log.slice(from);
        const trigger = g.state.pending?.trigger;
        const waiting = trigger?.kind === "beforeTest" ? trigger.test : null;
        const revealed = done.some((e) => REVEALS.includes(e.type));
        if (p?.kind === "test") expect(waiting).toEqual(p.test);
        else if (waiting && !revealed) throw new Error(`${chosen.id} starts a roll untold`);
        if (p && p.kind !== "outcome") expect(revealed).toBe(false);
        if (p?.kind === "choice") expect(g.state.pending?.message).toBe(p.message);
        // What the game does next leaves a prompt's previews as they were.
        expect(previews(chosen)).toBe(p);
      }
    }
  }, 30_000);
});
