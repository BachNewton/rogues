/**
 * Which steps of the rules the screen shows, and which it passes over: a
 * player acknowledges what is unexpected, not everything that happens. Where
 * each step begins and ends is `moments.test.ts`; choosing is `playback`'s.
 */
import { Game, type Prompt, stepNote } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  answer,
  endTurn,
  inHand,
  newGame,
  pending,
  randomOption,
  randomSource,
  type TestSetup,
} from "../../../../packages/engine/src/testing.ts";
import { kindOf, playback, stepHolds, stepKind, stepPace, stepTime } from "./steps.ts";

/** The steps the screen shows of the last command, but for the dice landing, which every roll has. */
const shown = (game: Game) =>
  playback(game, game.state.log.length).steps.filter((s) => stepKind(s.events) !== "roll");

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
    const { steps, lastResult } = playback(game, 0);
    expect(steps).toHaveLength(1);
    const [step] = steps;
    if (!step) throw new Error("No step");
    expect(step.events.map((e) => e.type)).toEqual(["rolled"]);
    expect(stepHolds(step.events)).toBe(false);
    expect(stepTime(step.events)).toBe(0);
    // Nobody is asked anything yet, and the lock is still there.
    expect(step.state.pending).toBeNull();
    const locks = (state: typeof step.state) => state.locations.find((l) => l.cell === "B1")?.locks;
    expect(locks(game.state)).toBe((locks(step.state) ?? 0) - 1);
    expect(lastResult?.result.success).toBe(true);
  });

  it("is seen to land before a card can answer it", () => {
    const game = rolled([2, 2], "all-according-to-plan");
    expect(pending(game).kind).toBe("window");
    const { steps } = playback(game, 0);
    expect(steps.map((s) => stepKind(s.events))).toEqual(["roll"]);
    // Passing throws no dice.
    game.choose("spider", "pass:spider");
    expect(playback(game, 0).steps).toEqual([]);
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
  /** What each step of the last command logged. */
  const told = (game: Recorded) => shown(game).map(({ events }) => events.map((e) => e.type));
  const resolved = (steps: string[][]) =>
    steps.filter((types) => types.includes("testResolved")).length;
  it("isn't a step when the tester's own turn goes on", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    rollDice(game, 6, 5);
    expect(pending(game)).toMatchObject({ kind: "action", players: ["spider"] });
    expect(shown(game)).toEqual([]);
    // Ending the turn afterwards doesn't bring it back.
    game.choose("spider", "endTurn");
    expect(shown(game)).toEqual([]);
  });

  it("isn't a step when the roll spent the last action: the turn waits for its rogue to end it", () => {
    const game = recorded();
    for (let i = 0; i < 3; i++) game.choose("spider", "draw");
    game.choose("spider", "pickLock:B1");
    rollDice(game, 6, 5);
    expect(pending(game).options.map((o) => o.id)).toEqual(["endTurn"]);
    expect(shown(game)).toEqual([]);
    game.choose("spider", "endTurn");
    expect(pending(game).players).toEqual(["lydia"]);
    expect(shown(game)).toEqual([]);
  });

  it("comes before the steps that follow the last turn of the round", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    endTurn(game);
    endTurn(game);
    rollDice(game, 1, 2);
    const steps = told(game);
    expect(steps[0]).toContain("testResolved");
    expect(steps[1]).toEqual(["phase", "threatStep"]);
    expect(resolved(steps)).toBe(1);
  });

  it("is a step when the roll got the tester killed, the end of the game included", () => {
    const game = recorded({ rogues: ["spider"] });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(game.over).toBe(true);
    expect(told(game)).toHaveLength(1);
    expect(told(game)[0]).toEqual(expect.arrayContaining(["testResolved", "damage", "died"]));
    expect(shown(game)[0]?.state.result).toBeNull();
  });

  it("is a step before a choice the same thing asks (Holding Cells), which answering doesn't repeat", () => {
    const game = recorded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
    game.choose("spider", "location:deal");
    rollDice(game, 6, 6);
    expect(pending(game).message).toBe("Your end of the deal");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved"]]);
    game.choose("spider", pending(game).options[0]?.id ?? "");
    expect(pending(game).kind).toBe("action");
    expect(shown(game)).toEqual([]);
  });

  it("is a step before the damage window an attack back opens", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "enemyAttacked"]]);
    game.choose("spider", "pass:spider");
    expect(shown(game)).toEqual([]);
  });

  it("is no step after a move's own test, or an item's Sneak: the turn goes on", () => {
    const game = recorded({ rogues: ["lydia", "spider"] });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const boots = inHand(game, "lydia", "silent-boots");
    game.choose("lydia", `play:${boots}`);
    game.choose("lydia", "move:B2");
    rollDice(game, 1, 2);
    expect(pending(game).kind).toBe("action");
    expect(resolved(told(game))).toBe(0);
    game.choose("lydia", `ability:${boots}:sneak`);
    rollDice(game, 6, 6);
    expect(pending(game).kind).toBe("action");
    expect(shown(game)).toEqual([]);
  });

  it("is told once in every game: in one step, or on the tester's own turn", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const game = new Game({ seed, rogues: ["spider", "lydia", "zara", "falo"] });
      game.record = true;
      const random = randomSource(seed);
      for (let n = 0; n < 400 && game.state.pending; n++) {
        const before = game.state.log.length;
        answer(game, randomOption(game.state.pending, random), random);
        const last = game.state.log.slice(before).find((e) => e.type === "testResolved");
        if (last?.type !== "testResolved") continue;
        const showing = told(game).filter((types) => types.includes("testResolved")).length;
        const next: Prompt | null = game.state.pending;
        const ownTurn = next?.kind === "action" && next.players[0] === last.test.rogue;
        if (showing === 0) expect(ownTurn).toBe(true);
        else expect(showing).toBe(1);
      }
    }
  });

  it("is a step after Sprained Ankle's test, at the end of the turn", () => {
    const game = recorded();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    expect(pending(game).message).toContain("Sprained Ankle");
    rollDice(game, 6, 5);
    expect(pending(game).players).toEqual(["lydia"]);
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "cardMoved"]]);
    expect(shown(game)[0]?.state.activeRogue).toBe("spider");
  });
});

describe("the step that killed the last rogue", () => {
  it("is shown, and holds, before the game is over", () => {
    const game = newGame({ rogues: ["spider"], encounters: ["grasping-shadows"] });
    game.record = true;
    endTurn(game);
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    endTurn(game);
    expect(game.over).toBe(true);
    const [step, ...rest] = shown(game);
    expect(rest).toEqual([]);
    expect(step?.state.result).toBeNull();
    expect(step?.events.map((e) => e.type)).toContain("died");
    expect(stepHolds(step?.events ?? [])).toBe(true);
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
    expect(shown(game).map(({ events }) => events.map((e) => e.type))).toEqual([
      ["damage", "died", ...Array.from({ length: 5 }, () => "objectiveSettled")],
    ]);
  });
});

describe("a round's end in which nothing happens", () => {
  it("goes on by itself, a phase at a time, passing over the end of the player phase", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.record = true;
    endTurn(game);
    endTurn(game);
    const steps = shown(game).map(({ events }) => ({
      kind: stepKind(events),
      ms: stepHolds(events) ? null : stepTime(events),
    }));
    expect(steps).toEqual([
      { kind: "noMove", ms: 2000 },
      { kind: "noAttack", ms: 2000 },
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
    expect(refresh && stepHolds(refresh.events)).toBe(false);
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
  const note = (game: Recorded) => {
    const [step] = shown(game);
    return step ? stepNote(step.state, step.events) : null;
  };

  it("is a step when it did something, from the move on, though the mover's turn goes on", () => {
    const portcullis = beside("D4", "C4");
    portcullis.choose("spider", "move:C4");
    expect(told(portcullis)).toEqual([["moved", "revealed", "locks", "revealResolved"]]);
    expect(shown(portcullis)[0]?.state.pending).toBeNull();
    expect(pending(portcullis)).toMatchObject({ kind: "action", players: ["spider"] });
    expect(note(portcullis)).toBe("Sudden Portcullis now has 2 locks to pick.");

    const patrol = beside("D2", "C2");
    patrol.choose("spider", "move:C2");
    expect(told(patrol)).toEqual([["moved", "revealed", "cardMoved", "revealResolved"]]);
    expect(note(patrol)).toMatch(/^It attacks Spider in the threat phase/);

    const barracks = beside("D4", "E4");
    barracks.choose("spider", "move:E4");
    expect(told(barracks)).toEqual([
      ["moved", "revealed", "cardMoved", "cardMoved", "shuffled", "revealResolved"],
    ]);
    expect(note(barracks)).toMatch(/^They attack Spider in the threat phase/);
  });

  it("is a step when it moved an enemy in: Barracks, and Front Office with Varick elsewhere", () => {
    const barracks = beside("D4", "E4");
    barracks.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    barracks.choose("spider", "move:E4");
    expect(told(barracks)).toEqual([["moved", "revealed", "enemyMoved", "revealResolved"]]);
    expect(note(barracks)).toMatch(/^It attacks Spider/);

    const office = beside("C4", "B4");
    office.debug({ op: "spawnEnemy", defId: "varick", cell: "A1" });
    office.choose("spider", "move:B4");
    expect(told(office)).toEqual([["moved", "revealed", "enemyMoved", "revealResolved"]]);
  });

  it("is a step in the Front Office with the Alarm low, and none with it high", () => {
    const low = beside("C4", "B4");
    low.choose("spider", "move:B4");
    expect(told(low)).toEqual([["moved", "revealed", "cardMoved", "revealResolved"]]);

    const high = beside("C4", "B4");
    high.debug({ op: "setAlarm", value: 10 });
    high.choose("spider", "move:B4");
    expect(high.state.enemies).toEqual([]);
    expect(shown(high)).toEqual([]);
  });

  it("is no step in a room without one, nor in a room already face up", () => {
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

  it("is a step for a move made by a card, and for one a roll made free", () => {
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
    expect(told(lydia)).toEqual([]);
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
    const { steps, lastResult } = playback(game, 0);
    expect(steps.map(kindOf)).toEqual(["ahead", "roll"]);
    const [ahead, roll] = steps;
    if (!ahead || !roll) throw new Error("No steps");
    // The damage is done, no die has been thrown, and nothing has come of the test.
    expect(ahead.events.map((e) => e.type)).not.toContain("rolled");
    expect(varick(ahead.state)).toBe(2);
    expect(health(ahead.state)).toBe(7);
    expect(stepPace(ahead).hold).toBe(false);
    expect(health(roll.state)).toBe(7);
    expect(health(game.state)).toBe(6);
    expect(lastResult?.result.success).toBe(false);
  });

  it("is the same on a success, which costs nothing", () => {
    const game = lanced([6, 6]);
    expect(playback(game, 0).steps.map(kindOf)).toEqual(["ahead", "roll"]);
    expect(varick(game.state)).toBe(2);
    expect(health(game.state)).toBe(7);
  });
});
