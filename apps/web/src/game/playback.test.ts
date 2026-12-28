/**
 * Which steps of the rules the screen shows, which it passes over, which wait
 * and for whom, and what rests beside what is asked next. Where each step
 * begins and ends is `moments.test.ts`; choosing is `playback`'s.
 */
import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  answer,
  endTurn,
  inHand,
  newGame,
  onlyAnswer,
  pending,
  randomOption,
  randomSource,
  type TestSetup,
} from "../../../../packages/engine/src/testing.ts";
import { kindOf, type PlayedStep, playback, stepKind } from "./steps.ts";

/** What the last command plays back, as the store asks for it: from how long it found the log. */
const lastPlayback = (game: Game) => playback(game, game.marks.at(-1)?.log ?? 0);
/** The steps played back of the last command, but for the dice landing, which every roll has. */
const played = (game: Game) =>
  lastPlayback(game).steps.filter((s) => stepKind(s.events) !== "roll");
/** What rests beside what the game asks next. */
const rest = (game: Game) => lastPlayback(game).rest;
/** All of what the last command did that is told, each once: played back, or resting. */
const shown = (game: Game): PlayedStep[] => [...played(game), ...[rest(game) ?? []].flat()];
/** How each step is paced: what it is, and who it waits for, or null for one that passes. */
const paced = (steps: readonly PlayedStep[]) =>
  steps.map((s) => [stepKind(s.events), s.hold ? s.leader : null]);

describe("a roll", () => {
  /** Spider picks a lock that needs 8, with 2 Dexterity, and rolls these. */
  function rolled(values: [number, number], card?: string) {
    const game = newGame();
    game.record = true;
    if (card) game.debug({ op: "giveCard", rogue: "spider", defId: card });
    game.choose("spider", "pickLock:B1");
    game.debug({ op: "forceDice", values });
    game.choose("spider", "roll");
    return game;
  }

  it("is a step of its own, that passes with its motion, before anything it did", () => {
    const game = rolled([6, 5]);
    const { steps, rest } = playback(game, 0);
    expect(steps).toHaveLength(1);
    const [step] = steps;
    if (!step) throw new Error("No step");
    expect(step.events.map((e) => e.type)).toEqual(["rolled"]);
    expect(step).toMatchObject({ hold: false, ms: 0 });
    // Nobody is asked anything yet, and the lock is still there.
    expect(step.state.pending).toBeNull();
    const locks = (state: typeof step.state) => state.locations.find((l) => l.cell === "B1")?.locks;
    expect(locks(game.state)).toBe((locks(step.state) ?? 0) - 1);
    expect(rest?.events.at(-1)).toMatchObject({ type: "locks", cell: "B1", change: -1 });
  });

  it("is seen to land before a card can answer it", () => {
    const game = rolled([2, 2], "all-according-to-plan");
    expect(pending(game).kind).toBe("window");
    const { steps } = playback(game, 0);
    expect(steps.map((s) => stepKind(s.events))).toEqual(["roll"]);
    // Passing throws no dice.
    game.choose("spider", "pass:spider");
    expect(playback(game, 0).steps).toEqual([]);
    expect(rest(game)).not.toBeNull();
  });
});

describe("a test's result", () => {
  /** A recorded game. */
  function recorded(setup: TestSetup = {}) {
    const game = newGame(setup);
    game.record = true;
    return game;
  }
  type Recorded = ReturnType<typeof recorded>;
  /** Rolls these dice for the test waiting. */
  function rollDice(game: Recorded, a: number, b: number) {
    game.debug({ op: "forceDice", values: [a, b] });
    const [player] = pending(game).players;
    if (!player) throw new Error("nobody to roll");
    game.choose(player, "roll");
  }
  /** Spider defeats a guard with Chokehold, which asks whether to spare it. */
  function chokes(game: Recorded) {
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.choose("spider", `play:${inHand(game, "spider", "chokehold")}`);
    onlyAnswer(game);
    rollDice(game, 6, 6);
    expect(pending(game).message).toMatch(/^Spare Imperial Guard/);
  }
  /** What each step of the last command logged. */
  const told = (game: Recorded) => shown(game).map(({ events }) => events.map((e) => e.type));
  const resolved = (steps: string[][]) =>
    steps.filter((types) => types.includes("testResolved")).length;
  it("rests when the tester's own turn goes on, and holds nothing up", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    rollDice(game, 6, 5);
    expect(pending(game)).toMatchObject({ kind: "action", players: ["spider"] });
    expect(played(game)).toEqual([]);
    expect(rest(game)).toMatchObject({ leader: "spider" });
    // Ending the turn afterwards doesn't bring it back.
    game.choose("spider", "endTurn");
    expect(shown(game)).toEqual([]);
  });

  it("rests when the roll spent the last action: the turn waits for its rogue to end it", () => {
    const game = recorded();
    for (let i = 0; i < 3; i++) game.choose("spider", "draw");
    game.choose("spider", "pickLock:B1");
    rollDice(game, 6, 5);
    expect(pending(game).options.map((o) => o.id)).toEqual(["endTurn"]);
    expect(played(game)).toEqual([]);
    expect(rest(game)).not.toBeNull();
    game.choose("spider", "endTurn");
    expect(pending(game).players).toEqual(["lydia"]);
    expect(shown(game)).toEqual([]);
  });

  it("waits for the tester before the steps that follow the last turn of the round", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    endTurn(game);
    endTurn(game);
    rollDice(game, 1, 2);
    expect(paced(played(game))[0]).toEqual(["result", "lydia"]);
    const steps = told(game);
    expect(steps[0]).toContain("testResolved");
    expect(steps[1]).toEqual(["phase", "threatStep"]);
    expect(resolved(steps)).toBe(1);
  });

  it("waits, with the death in it, when the roll got the tester killed: one press for both", () => {
    const game = recorded({ rogues: ["spider"] });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(game.over).toBe(true);
    expect(told(game)).toHaveLength(1);
    expect(told(game)[0]).toEqual(expect.arrayContaining(["testResolved", "damage", "died"]));
    expect(paced(played(game))).toEqual([["result", "spider"]]);
    expect(shown(game)[0]?.state.result).toBeNull();
  });

  it("passes by itself before a choice the same thing asks (Chokehold), and answering doesn't repeat it", () => {
    const game = recorded();
    chokes(game);
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "enemyDamaged"]]);
    expect(paced(played(game))).toEqual([["result", null]]);
    expect(rest(game)).toBeNull();
    game.choose("spider", pending(game).options[0]?.id ?? "");
    expect(pending(game).kind).toBe("action");
    expect(shown(game)).toEqual([]);
  });

  it("passes by itself before the damage window an attack back opens", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "enemyAttacked"]]);
    expect(paced(played(game))).toEqual([["result", null]]);
    game.choose("spider", "pass:spider");
    expect(shown(game)).toEqual([]);
  });

  it("rests after a move's own test, or an item's Sneak: the turn goes on", () => {
    const game = recorded({ rogues: ["lydia", "spider"] });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const boots = inHand(game, "lydia", "silent-boots");
    game.choose("lydia", `play:${boots}`);
    game.choose("lydia", "move:B2");
    rollDice(game, 1, 2);
    expect(pending(game).kind).toBe("action");
    expect(played(game)).toEqual([]);
    expect(resolved(told(game))).toBe(1);
    game.choose("lydia", `ability:${boots}:sneak`);
    rollDice(game, 6, 6);
    expect(pending(game).kind).toBe("action");
    expect(played(game)).toEqual([]);
    expect(resolved(told(game))).toBe(1);
  });

  it("is told once in every game", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const game = new Game({ seed, rogues: ["spider", "lydia", "zara", "falo"] });
      game.record = true;
      const random = randomSource(seed);
      for (let n = 0; n < 400 && game.state.pending; n++) {
        const before = game.state.log.length;
        answer(game, randomOption(game.state.pending, random), random);
        const last = game.state.log.slice(before).find((e) => e.type === "testResolved");
        if (last?.type !== "testResolved") continue;
        expect(resolved(told(game))).toBe(1);
      }
    }
  });

  it("passes by itself, for everyone, before the next rogue's turn, after Sprained Ankle's test", () => {
    const game = recorded();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    expect(pending(game).message).toContain("Sprained Ankle");
    rollDice(game, 6, 5);
    expect(pending(game).players).toEqual(["lydia"]);
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "cardMoved"]]);
    expect(played(game)).toMatchObject([
      { hold: false, leader: "spider", state: { activeRogue: "spider" } },
    ]);
    expect(rest(game)).toBeNull();
  });
});

describe("the death of the last rogue", () => {
  it("is told, and waits for them, before the game is over", () => {
    const game = newGame({ rogues: ["spider"], encounters: ["grasping-shadows"] });
    game.record = true;
    endTurn(game);
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    endTurn(game);
    expect(game.over).toBe(true);
    // What did it passes, as it does every round; the death waits.
    expect(paced(shown(game))).toEqual([
      ["phaseEnd", null],
      ["death", "spider"],
    ]);
    expect(shown(game).map((s) => s.state.result)).toEqual([null, null]);
  });

  it("is what an attack back did, once the window on it is passed", () => {
    const game = newGame({ rogues: ["spider"] });
    game.record = true;
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    game.debug({ op: "forceDice", values: [1, 2] });
    game.choose("spider", "roll");
    game.choose("spider", "pass:spider");
    expect(game.over).toBe(true);
    const settled = Array.from({ length: 5 }, () => "objectiveSettled");
    expect(shown(game).map(({ events }) => events.map((e) => e.type))).toEqual([
      ["damage", "died", ...settled],
    ]);
    expect(paced(shown(game))).toEqual([["death", "spider"]]);
  });
});

describe("a round's end in which nothing happens", () => {
  it("goes on by itself, a phase at a time, passing over the end of the player phase", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.record = true;
    endTurn(game);
    endTurn(game);
    const steps = shown(game).map(({ events, hold, ms }) => ({
      kind: stepKind(events),
      ms: hold ? null : ms,
    }));
    expect(steps).toEqual([
      { kind: "noMove", ms: 1000 },
      { kind: "noAttack", ms: 1000 },
      { kind: "alarm", ms: 1800 },
      { kind: "encounter", ms: null },
      { kind: "encounter", ms: null },
      { kind: "refresh", ms: 1600 },
    ]);
  });
});

describe("a round's end with Lure in force", () => {
  it("keeps the enemy where it is, and lets go in the next round's Refresh, which is no step of its own", () => {
    const game = newGame({
      rogues: ["lydia", "spider"],
      encounters: ["heightened-security", "heightened-security"],
    });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "lure" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.choose("lydia", `play:${inHand(game, "lydia", "lure")}`);
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "D3" });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    game.record = true;
    endTurn(game);
    endTurn(game);
    const steps = shown(game);
    expect(steps.map((s) => stepKind(s.events))).toEqual([
      "noMove",
      "noAttack",
      "alarm",
      "encounter",
      "encounter",
      "refresh",
    ]);
    const refresh = steps.at(-1);
    expect(refresh?.events.map((e) => e.type)).toContain("roomReleased");
    expect(refresh?.hold).toBe(false);
    expect(steps.map((s) => s.state.holds.length)).toEqual([1, 1, 1, 1, 1, 0]);
  });
});

describe("a room's On Reveal", () => {
  /** Spider about to walk from one room, face up, into the next, with every step recorded. */
  function beside(from: string, to: string, setup: TestSetup = {}) {
    const game = newGame(setup);
    game.debug({ op: "placeRogue", rogue: "spider", cell: from });
    game.debug({ op: "reveal", cell: from });
    game.debug({ op: "setLocks", cell: from, locks: 0 });
    game.debug({ op: "setLocks", cell: to, locks: 0 });
    game.record = true;
    return game;
  }
  type Recorded = ReturnType<typeof beside>;
  const told = (game: Recorded) => shown(game).map(({ events }) => events.map((e) => e.type));

  it("rests when it did something, told from the move on, while the mover's turn goes on", () => {
    const portcullis = beside("D4", "C4");
    portcullis.choose("spider", "move:C4");
    expect(told(portcullis)).toEqual([["moved", "revealed", "locks", "revealResolved"]]);
    expect(played(portcullis)).toEqual([]);
    expect(pending(portcullis)).toMatchObject({ kind: "action", players: ["spider"] });

    const patrol = beside("D2", "C2");
    patrol.choose("spider", "move:C2");
    expect(told(patrol)).toEqual([["moved", "revealed", "cardMoved", "revealResolved"]]);

    const barracks = beside("D4", "E4");
    barracks.choose("spider", "move:E4");
    expect(told(barracks)).toEqual([
      ["moved", "revealed", "cardMoved", "cardMoved", "revealResolved"],
    ]);
  });

  it("is told in the Front Office, whether or not Varick has appeared", () => {
    const first = beside("C4", "B4");
    first.choose("spider", "move:B4");
    expect(told(first)).toEqual([
      ["moved", "revealed", "gainedHunter", "cardMoved", "revealResolved"],
    ]);

    const later = beside("C4", "B4");
    later.debug({ op: "spawnEnemy", defId: "varick", cell: "A1" });
    later.choose("spider", "move:B4");
    expect(told(later)).toEqual([["moved", "revealed", "gainedHunter", "revealResolved"]]);
    expect(played(later)).toEqual([]);
  });

  it("is nothing to tell in a room without one, nor in a room already face up", () => {
    const hall = beside("B2", "A2");
    hall.choose("spider", "move:A2");
    expect(shown(hall)).toEqual([]);

    const trapped = beside("B1", "B2");
    trapped.choose("spider", "move:B2");
    expect(pending(trapped).kind).toBe("test");
    expect(shown(trapped)).toEqual([]);

    const again = beside("D2", "C2");
    again.debug({ op: "reveal", cell: "C2" });
    again.choose("spider", "move:C2");
    expect(shown(again)).toEqual([]);
  });

  it("is told for a move made by a card, and for one a roll made free", () => {
    const quick = beside("D2", "C2");
    quick.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    quick.debug({ op: "setGear", rogue: "spider", value: 9 });
    quick.choose("spider", `play:${inHand(quick, "spider", "quick")}`);
    quick.choose("spider", "choice:C2");
    expect(told(quick)).toEqual([["moved", "revealed", "cardMoved", "revealResolved"]]);

    // Lydia removes the last lock, then moves in for no action: the roll stays with her turn.
    const lydia = beside("D2", "C2", { rogues: ["lydia", "spider"] });
    lydia.debug({ op: "placeRogue", rogue: "lydia", cell: "D2" });
    lydia.debug({ op: "setLocks", cell: "C2", locks: 1 });
    lydia.debug({ op: "forceDice", values: [6, 5] });
    lydia.choose("lydia", "pickLock:C2");
    lydia.choose("lydia", "roll");
    expect(rest(lydia)?.events.map((e) => e.type)).toContain("testResolved");
    lydia.choose("lydia", "move:C2");
    expect(told(lydia)).toEqual([["moved", "freeMove", "revealed", "cardMoved", "revealResolved"]]);
  });
});

describe("a rogue's opening hand", () => {
  it("is a step when it changed, and none when it was kept", () => {
    const game = newGame({ opening: true });
    game.record = true;
    const hand = game.state.rogues[0]?.hand ?? [];
    game.choose("spider", "replace", hand.slice(0, 2));
    const [step] = shown(game);
    expect(step?.events[0]).toEqual({ type: "handReplaced", rogue: "spider", count: 2 });
    // It is that rogue's own.
    expect(step?.leader).toBe("spider");
    game.choose("lydia", "replace");
    expect(shown(game)).toEqual([]);
  });
});

describe("a spell that does its work as it is rolled", () => {
  /** Whisper's Blood Lance on Varick, rolled for these. */
  function lanced(values: [number, number]) {
    const game = newGame({
      rogues: ["whisper", "spider"],
      decks: { whisper: ["blood-lance"] },
    });
    game.record = true;
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.choose("whisper", `play:${inHand(game, "whisper", "blood-lance")}`);
    const target = pending(game).options[0];
    if (!target) throw new Error("No enemy to pick");
    game.choose("whisper", target.id);
    game.debug({ op: "forceDice", values });
    game.choose("whisper", "roll");
    return game;
  }
  const varick = (state: Game["state"]) => state.enemies[0]?.damage;
  const health = (state: Game["state"]) => state.rogues[0]?.health;

  it("shows that work in a step before the dice, and what they cost only after them", () => {
    const game = lanced([1, 2]);
    const { steps, rest } = playback(game, 0);
    expect(steps.map(kindOf)).toEqual(["ahead", "roll"]);
    const [ahead, roll] = steps;
    if (!ahead || !roll) throw new Error("No steps");
    // The damage is done, no die has been thrown, and nothing has come of the test.
    expect(ahead.events.map((e) => e.type)).not.toContain("rolled");
    expect(varick(ahead.state)).toBe(2);
    expect(health(ahead.state)).toBe(7);
    expect(ahead.hold).toBe(false);
    expect(health(roll.state)).toBe(7);
    expect(health(game.state)).toBe(6);
    expect(rest?.events.find((e) => e.type === "testResolved")).toMatchObject({
      result: { success: false },
    });
  });

  it("is the same on a success, which costs nothing", () => {
    const game = lanced([6, 6]);
    expect(playback(game, 0).steps.map(kindOf)).toEqual(["ahead", "roll"]);
    expect(varick(game.state)).toBe(2);
    expect(health(game.state)).toBe(7);
  });
});

describe("who the game waits for", () => {
  /** Both turns over, with these encounters to come: Spider draws the first, Lydia the second. */
  function round(encounters: string[], before: (game: Game) => void = () => {}) {
    const game = newGame({ encounters });
    before(game);
    game.record = true;
    endTurn(game);
    endTurn(game);
    return game;
  }
  const SECURITY = ["heightened-security", "heightened-security"];

  it("waits for each encounter's drawer, and for nothing else the threat phase always does", () => {
    const game = round(SECURITY, (g) =>
      g.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
    );
    expect(paced(shown(game))).toEqual([
      ["enemyMoved", null],
      ["enemyAttacked", null],
      ["enemyAttacked", null],
      ["alarm", null],
      ["encounter", "spider"],
      ["encounter", "lydia"],
      ["refresh", null],
    ]);
  });

  it("asks which item to discard once the failed roll has been seen, and asks for no press after the answer", () => {
    const game = round(["encumbered", "heightened-security"], (g) => {
      g.debug({ op: "setGear", rogue: "spider", value: 9 });
      g.debug({ op: "giveCard", rogue: "spider", defId: "shiv" });
      g.choose("spider", `play:${inHand(g, "spider", "shiv")}`);
    });
    game.debug({ op: "forceDice", values: [1, 2] });
    game.choose("spider", "roll");
    expect(pending(game)).toMatchObject({ kind: "choice", players: ["spider"] });
    expect(paced(played(game))).toEqual([["result", null]]);
    const [item] = pending(game).options;
    game.choose("spider", item?.id ?? "");
    // What was discarded passes by itself, for the others to see.
    expect(paced(shown(game))).toEqual([
      ["encounter", null],
      ["encounter", "lydia"],
      ["refresh", null],
    ]);
  });

  it("lets the Alarm rise to a threshold on its timer, then waits on the card it brings in for whoever draws first", () => {
    const game = round(SECURITY, (g) => g.debug({ op: "setAlarm", value: 9 }));
    expect(paced(shown(game)).slice(2, 5)).toEqual([
      ["alarm", null],
      ["threshold", "spider"],
      ["encounter", "spider"],
    ]);
  });

  it("waits, at Alarm 20, for each rogue it killed, the first of them with what it says", () => {
    const game = round(SECURITY, (g) => g.debug({ op: "setAlarm", value: 19 }));
    expect(game.over).toBe(true);
    expect(paced(shown(game)).slice(-2)).toEqual([
      ["threshold", "spider"],
      ["death", "lydia"],
    ]);
  });

  it("asks nobody to press for the Cell Block Gate's discard", () => {
    const game = newGame();
    game.record = true;
    game.debug({ op: "placeRogue", rogue: "spider", cell: "D2" });
    endTurn(game);
    expect(game.state.rogues[0]?.discard).toHaveLength(1);
    expect(shown(game)).toEqual([]);
  });

  it("passes over a card already read taking effect again", () => {
    const game = round(["grasping-shadows", "heightened-security"]);
    expect(paced(shown(game)).filter(([, leader]) => leader)).toEqual([
      ["encounter", "spider"],
      ["encounter", "lydia"],
    ]);
    endTurn(game);
    endTurn(game);
    expect(paced(shown(game))[0]).toEqual(["phaseEnd", null]);
  });

  it("waits for a dead rogue's own player, after what killed them has passed", () => {
    const game = round(SECURITY, (g) => {
      g.debug({ op: "setHealth", rogue: "spider", value: 1 });
      g.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    });
    const steps = paced(shown(game));
    const death = steps.findIndex(([kind]) => kind === "death");
    expect(steps[death]).toEqual(["death", "spider"]);
    expect(steps[death - 1]).toEqual(["enemyAttacked", null]);
    // Lydia is who is left to draw.
    expect(steps.find(([kind]) => kind === "encounter")).toEqual(["encounter", "lydia"]);
  });

  it("waits, in every game, only for a rogue in it, and tells each death once", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rogues = ["spider", "lydia", "zara", "falo"];
      const game = new Game({ seed, rogues });
      game.record = true;
      const random = randomSource(seed);
      for (let n = 0; n < 400 && game.state.pending; n++) {
        const before = game.state.log.length;
        answer(game, randomOption(game.state.pending, random), random);
        const steps = shown(game);
        for (const step of steps) {
          if (step.hold) expect(rogues).toContain(step.leader);
          else expect(step.ms).toBeGreaterThan(0);
        }
        // An enemy's move or attack never waits, whatever it did.
        for (const step of steps) {
          if (/^enemy|^no/.test(stepKind(step.events))) expect(step.hold).toBe(false);
        }
        const deaths = game.state.log.slice(before).filter((e) => e.type === "died");
        const waited = steps
          .filter((s) => s.hold && s.events.some((e) => e.type === "died"))
          .map((s) => s.leader);
        expect(waited).toEqual(deaths.map((e) => (e.type === "died" ? e.rogue : "")));
      }
    }
  });
});

describe("an Alarm threshold reached outside the alarm phase", () => {
  /** Whisper fails Knock with the Alarm at `value`. */
  function knocked(value: number): Game {
    const game = newGame({ rogues: ["whisper", "spider"], decks: { whisper: ["knock"] } });
    game.record = true;
    game.debug({ op: "setAlarm", value });
    if (value > 10) game.state.alarmThresholdsReached.push(10);
    game.choose("whisper", `play:${inHand(game, "whisper", "knock")}`);
    if (pending(game).kind === "choice") onlyAnswer(game);
    game.debug({ op: "forceDice", values: [1, 2] });
    game.choose("whisper", "roll");
    return game;
  }
  const alarm = (step: PlayedStep | undefined) => step?.events.map((e) => e.type);

  it("waits in a step of its own, after the result, which passes: one press for both", () => {
    const game = knocked(9);
    expect(pending(game)).toMatchObject({ kind: "action", players: ["whisper"] });
    expect(paced(played(game)).slice(-2)).toEqual([
      ["result", null],
      ["threshold", "whisper"],
    ]);
    const [result, threshold] = played(game).slice(-2);
    expect(alarm(result)?.at(-1)).toBe("alarm");
    expect(alarm(threshold)?.[0]).toBe("alarmThreshold");
    // Varick isn't there until the step that says why he is.
    const varick = (step: PlayedStep | undefined) =>
      step?.state.enemies.some((e) => e.defId === "varick");
    expect([varick(result), varick(threshold)]).toEqual([false, true]);
    expect(rest(game)).toBeNull();
  });

  it("is no step when the Alarm stops short of it: the result rests", () => {
    const game = knocked(8);
    expect(stepKind(rest(game)?.events ?? [])).toBe("result");
    expect(paced(played(game)).filter(([, leader]) => leader)).toEqual([]);
  });

  it("is told before the deaths it brings, at Alarm 20", () => {
    const game = knocked(19);
    expect(game.over).toBe(true);
    expect(paced(shown(game)).slice(-3)).toEqual([
      ["result", null],
      ["threshold", "whisper"],
      ["death", "spider"],
    ]);
  });

  it("is told right after the attack that raised it, before the next enemy's", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.record = true;
    game.debug({ op: "setAlarm", value: 9 });
    game.debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    const steps = paced(shown(game));
    const at = steps.findIndex(([kind]) => kind === "threshold");
    expect(steps.slice(at - 1, at + 2)).toEqual([
      ["enemyAttacked", null],
      ["threshold", "spider"],
      ["enemyAttacked", null],
    ]);
    expect(steps.filter(([kind]) => kind === "threshold")).toHaveLength(1);
  });

  it("waits for whoever drew the encounter that raised it, after that encounter's own step", () => {
    const game = newGame({ encounters: ["heightened-security", "raise-the-alarm"] });
    game.record = true;
    game.debug({ op: "setAlarm", value: 8 });
    endTurn(game);
    endTurn(game);
    game.debug({ op: "forceDice", values: [1, 2] });
    game.choose("lydia", "roll");
    expect(paced(shown(game))).toEqual([
      ["result", "lydia"],
      ["threshold", "lydia"],
      ["refresh", null],
    ]);
  });
});

describe("an attack on a rogue leaving a room", () => {
  /** Spider moves out of an open Cell Block A with these enemies in it. */
  function leaves(enemies: string[], change: (game: Game) => void = () => {}): Game {
    const game = newGame();
    game.record = true;
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    for (const defId of enemies) game.debug({ op: "spawnEnemy", defId, cell: "B1" });
    change(game);
    game.choose("spider", "move:B2");
    return game;
  }

  it("passes on its timer, like one in the threat phase: the player chose to leave", () => {
    const game = leaves(["imperial-guard", "imperial-official"]);
    expect(paced(shown(game))).toEqual([
      ["enemyAttacked", null],
      ["enemyAttacked", null],
    ]);
    expect(shown(game).every((s) => s.ms > 0)).toBe(true);
  });

  it("shows nothing for a hidden rogue", () => {
    const game = leaves(["imperial-guard"], (g) => {
      const [spider] = g.state.rogues;
      if (spider) spider.hidden = true;
    });
    expect(shown(game)).toEqual([]);
  });

  it("waits for the rogue it killed, once it has passed", () => {
    const game = leaves(["imperial-guard"], (g) =>
      g.debug({ op: "setHealth", rogue: "spider", value: 1 }),
    );
    expect(paced(shown(game))).toEqual([
      ["enemyAttacked", null],
      ["death", "spider"],
    ]);
  });

  it("waits for whoever is leaving on what the Alarm it raised set off", () => {
    const at = (value: number) =>
      leaves(["imperial-official"], (g) => {
        g.debug({ op: "setAlarm", value });
        // The first threshold was passed on the way up.
        if (value > 10) g.state.alarmThresholdsReached.push(10);
      });
    expect(paced(shown(at(9)))).toEqual([
      ["enemyAttacked", null],
      ["threshold", "spider"],
    ]);
    const over = at(19);
    expect(over.over).toBe(true);
    expect(paced(shown(over))).toEqual([
      ["enemyAttacked", null],
      ["threshold", "spider"],
      ["death", "lydia"],
    ]);
  });
});
