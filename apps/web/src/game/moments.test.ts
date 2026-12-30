/**
 * Where the moments of a command begin and end. Which of them the screen shows
 * is `playback.test.ts`.
 */
import { Game, type GameEvent, type GameState } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  answer,
  endTurn,
  exitBotChoice,
  inHand,
  newGame,
  onlyAnswer,
  pending,
  randomOption,
  randomSource,
  type TestSetup,
} from "../../../../packages/engine/src/testing.ts";
import { type Moment, moments } from "./moments.ts";
import { playback } from "./steps.ts";

function recorded(setup: TestSetup = {}): Game {
  const game = newGame(setup);
  game.record = true;
  return game;
}

/** Rolls these dice for the test waiting. */
function rollDice(game: Game, a: number, b: number): void {
  game.debug({ op: "forceDice", values: [a, b] });
  game.choose(pending(game).players[0] as string, "roll");
}

/** Spider defeats a guard with Chokehold, which asks whether to spare it. */
function chokes(game: Game): void {
  game.debug({ op: "setGear", rogue: "spider", value: 5 });
  game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
  game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
  game.choose("spider", `play:${inHand(game, "spider", "chokehold")}`);
  onlyAnswer(game);
  rollDice(game, 6, 6);
  expect(pending(game).message).toMatch(/^Spare Imperial Guard/);
}

/** Discards every card left in Spider's deck, so his next draw deals him damage. */
function emptyDeck(game: Game): void {
  const { deck } = game.state.rogues[0] as GameState["rogues"][number];
  for (let uid = deck.at(-1); uid !== undefined; uid = deck.at(-1)) {
    game.debug({ op: "discardCard", rogue: "spider", defId: game.state.cards[uid]?.defId ?? "" });
  }
}

const has = (events: readonly GameEvent[], type: GameEvent["type"]) =>
  events.some((e) => e.type === type);
const types = (events: readonly GameEvent[]) => events.map((e) => e.type);
/** Each moment of the last command: its kind, and what was logged in it. */
const told = (game: Game) => moments(game).map(({ kind, events }) => [kind, types(events)]);
/** Where a moment is in the log: from its first event up to, not including, `end`. */
const span = ({ state, events }: Moment) => ({
  start: state.log.length - events.length,
  end: state.log.length,
});

/** The last rogue's end settles every objective still open, right after it: all five, in a game that had settled none. */
const ALL_SETTLED = Array.from({ length: 5 }, () => "objectiveSettled");

describe("a test on a turn", () => {
  it("is a moment from its start, at an earlier prompt, to all it did", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    expect(told(game)).toEqual([]);
    rollDice(game, 6, 5);
    expect(told(game)).toEqual([["test", ["testStarted", "rolled", "testResolved", "locks"]]]);
    game.choose("spider", "pickLock:B1");
    rollDice(game, 1, 2);
    expect(told(game)).toEqual([["test", ["testStarted", "rolled", "testResolved"]]]);
  });

  it("ends with the tester's death, before the next rogue's turn", () => {
    const game = recorded();
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(pending(game).players).toEqual(["lydia"]);
    expect(told(game)).toEqual([
      [
        "test",
        [
          "testStarted",
          "rolled",
          "testResolved",
          "enemyAttacked",
          "damage",
          "died",
          "objectiveSettled",
        ],
      ],
    ]);
    expect(moments(game)[0]?.state.activeRogue).toBe("spider");
  });

  it("ends before the next one starts: two injuries at the end of a turn", () => {
    const game = recorded();
    game.debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" });
    game.debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    rollDice(game, 6, 5);
    expect(pending(game).kind).toBe("test");
    const healed = [["test", ["testStarted", "rolled", "testResolved", "cardMoved"]]];
    expect(told(game)).toEqual(healed);
    rollDice(game, 6, 5);
    expect(pending(game).players).toEqual(["lydia"]);
    expect(told(game)).toEqual(healed);
  });

  it("ends before what the same action goes on to ask, and isn't in what the answer does", () => {
    const game = recorded();
    chokes(game);
    expect(told(game)).toEqual([
      ["test", ["testStarted", "rolled", "testResolved", "enemyDamaged"]],
    ]);
    game.choose("spider", pending(game).options[0]?.id ?? "");
    expect(pending(game).kind).toBe("action");
    expect(moments(game)).toEqual([]);
  });

  it("isn't there for a choice with no test in it", () => {
    const game = recorded();
    game.choose("spider", "draw");
    expect(moments(game)).toEqual([]);
    game.choose("spider", "endTurn");
    expect(moments(game)).toEqual([]);
  });
});

describe("a room revealed", () => {
  it("is a moment from the move into it, having an On Reveal or not", () => {
    const game = recorded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    game.debug({ op: "reveal", cell: "B2" });
    game.debug({ op: "setLocks", cell: "B2", locks: 0 });
    game.debug({ op: "setLocks", cell: "A2", locks: 0 });
    game.choose("spider", "move:A2");
    // Paying for the move comes before it, and nothing comes after.
    expect(told(game)).toEqual([["reveal", ["moved", "revealed", "revealResolved"]]]);
  });
});

describe("an opening hand", () => {
  it("is a moment for each rogue's answer, changed or kept", () => {
    const game = recorded({ opening: true });
    game.choose("spider", "replace", game.state.rogues[0]?.hand.slice(0, 1));
    const changed = ["handReplaced", "cardMoved", "cardMoved", "shuffled"];
    expect(told(game)).toEqual([["round", changed]]);
    game.choose("lydia", "replace");
    expect(told(game)).toEqual([["round", ["handReplaced"]]]);
  });
});

describe("the round's own moments", () => {
  it("are each part of the round, and each enemy's move and attack, with nothing left out", () => {
    const game = recorded({ threats: ["heightened-security", "imperial-guard"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    endTurn(game);
    endTurn(game);
    const played = moments(game);
    expect(played.every((m) => m.kind === "round")).toBe(true);
    expect(played.slice(0, -1).map((m) => types(m.events))).toEqual([
      ["phase"],
      ["phase", "threatStep", "enemyMoved"],
      ["threatStep", "enemyAttacked", "damage"],
      ["enemyAttacked", "damage"],
      ["threatStep", "alarm"],
      ["threatStep", "threatDrawn", "cardMoved", "locks", "cardMoved", "threatResolved"],
      ["threatDrawn", "cardMoved", "cardMoved", "threatResolved"],
    ]);
    expect(types(played.at(-1)?.events ?? []).slice(0, 2)).toEqual(["roundStarted", "phase"]);
  });

  it("include the steps in which nothing moves and nothing attacks", () => {
    const game = recorded({ threats: ["heightened-security", "heightened-security"] });
    endTurn(game);
    endTurn(game);
    expect(told(game).slice(1, 3)).toEqual([
      ["round", ["phase", "threatStep"]],
      ["round", ["threatStep"]],
    ]);
  });

  it("go back to before a prompt they asked: an attack that waited on a response", () => {
    const game = recorded({ threats: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    game.choose("lydia", "endTurn");
    // The attack on Spider is over; the one on Lydia waits on her Dodge.
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(told(game).at(-1)).toEqual(["round", ["threatStep", "enemyAttacked", "damage"]]);
    game.choose("lydia", "pass:lydia");
    expect(told(game)[0]).toEqual(["round", ["enemyAttacked", "damage"]]);
  });

  it("include the part the last rogue died in: the end of the player phase", () => {
    const game = recorded({ rogues: ["spider"], threats: ["grasping-shadows"] });
    endTurn(game);
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    endTurn(game);
    expect(game.over).toBe(true);
    expect(told(game)).toEqual([
      ["round", ["phase", "damage", "died", ...ALL_SETTLED, "cardMoved"]],
    ]);
    expect(moments(game)[0]?.state.result).toBeNull();
  });

  it("include the Refresh the last rogue died in", () => {
    const game = recorded({ rogues: ["spider"], threats: ["heightened-security"] });
    emptyDeck(game);
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    endTurn(game);
    expect(game.over).toBe(true);
    expect(told(game).at(-1)).toEqual([
      "round",
      ["roundStarted", "phase", "fatigue", "damage", "died", ...ALL_SETTLED],
    ]);
  });

  it("include a last death on a turn, with no test in it", () => {
    const game = recorded({ rogues: ["spider"] });
    emptyDeck(game);
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", "draw");
    expect(game.over).toBe(true);
    expect(told(game)).toEqual([
      ["round", ["actionsSpent", "fatigue", "damage", "died", ...ALL_SETTLED]],
    ]);
  });
});

describe("attacks on a rogue leaving a room", () => {
  /** Spider in an open Cell Block A with these enemies, about to move next door. */
  function guarded(...enemies: string[]): Game {
    const game = recorded();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    for (const defId of enemies) game.debug({ op: "spawnEnemy", defId, cell: "B1" });
    return game;
  }

  it("are a moment each, over before the rogue moves", () => {
    const game = guarded("imperial-guard", "imperial-official");
    game.choose("spider", "move:B2");
    expect(told(game)).toEqual([
      ["backfire", ["enemyAttacked", "damage"]],
      ["backfire", ["enemyAttacked", "alarm"]],
      ["reveal", ["moved", "revealed", "revealResolved"]],
    ]);
    const spider = moments(game).map((m) => m.state.rogues[0]);
    expect(spider.map((r) => [r?.location, r?.health])).toEqual([
      ["B1", 7],
      ["B1", 7],
      ["B2", 7],
    ]);
  });

  it("go back to before the window they opened", () => {
    const game = guarded("imperial-guard");
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.choose("spider", "move:B2");
    expect(told(game)).toEqual([]);
    game.choose("spider", `play:${inHand(game, "spider", "dodge")}`);
    expect(moments(game).map((m) => m.kind)).toEqual(["backfire", "reveal"]);
    expect(types(moments(game)[0]?.events ?? []).at(0)).toBe("enemyAttacked");
    expect(types(moments(game)[0]?.events ?? []).at(-1)).toBe("damagePrevented");
  });

  it("tell an Alarm threshold they reach apart from the attack", () => {
    const game = guarded("imperial-official");
    game.debug({ op: "setAlarm", value: 9 });
    game.choose("spider", "move:B2");
    expect(told(game).slice(0, 2)).toEqual([
      ["backfire", ["enemyAttacked", "alarm"]],
      ["threshold", ["alarmThreshold", "cardMoved"]],
    ]);
  });
});

describe("a danger in play that takes effect", () => {
  /** Spider alone in an alley of The Warrens (F4), next to another and to the start. */
  function among(setup: TestSetup = {}): Game {
    const game = recorded({ scenario: "warrens", rogues: ["spider"], ...setup });
    for (const cell of ["F4", "E4"] as const) game.debug({ op: "reveal", cell });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "F4" });
    return game;
  }

  it("is a moment of its own before the move it hurts, and after the one that sets it off", () => {
    const game = among();
    game.debug({ op: "attachDanger", cell: "F4", defId: "razor-wire" });
    game.debug({ op: "giveDanger", rogue: "spider", defId: "best-served-cold" });
    game.choose("spider", "move:G4");
    expect(told(game)).toEqual([["backfire", ["dangerActed", "damage"]]]);
    expect(moments(game)[0]?.state.rogues[0]?.location).toBe("F4");
    game.choose("spider", "move:F4");
    expect(told(game)).toEqual([["backfire", ["dangerActed", "cardMoved"]]]);
    expect(moments(game)[0]?.state.rogues[0]?.location).toBe("F4");
  });

  it("belongs to the attack that set it off", () => {
    const game = among();
    game.debug({ op: "spawnEnemy", defId: "hit-man", cell: "F4" });
    game.debug({ op: "giveDanger", rogue: "spider", defId: "dig-two-graves" });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 6, 5);
    const [attack, ...others] = moments(game);
    expect(others).toEqual([]);
    expect(attack?.kind).toBe("test");
    expect(types(attack?.events ?? [])).toContain("dangerActed");
    expect(attack?.state.rogues[0]?.health).toBe(6);
  });

  it("belongs to the threat that moved the rogue", () => {
    const game = among({ threats: ["turned-around"] });
    game.debug({ op: "attachDanger", cell: "F4", defId: "razor-wire" });
    game.debug({ op: "spawnEnemy", defId: "urchin", cell: "F4" });
    game.choose("spider", "endTurn");
    const threat = moments(game).find((m) => has(m.events, "threatDrawn"));
    expect(types(threat?.events ?? [])).toEqual(
      expect.arrayContaining(["enemyAttacked", "dangerActed", "moved", "threatResolved"]),
    );
    expect(moments(game).some((m) => m.kind === "backfire")).toBe(false);
  });
});

describe("an Alarm threshold", () => {
  const TEST = ["testStarted", "rolled", "testResolved"];

  /** Raise the Alarm drawn at Alarm 9 and failed. */
  function raised(before: (game: Game) => void = () => {}): Game {
    const game = recorded({ threats: ["raise-the-alarm", "heightened-security"] });
    // One goes up by itself first, in the alarm step.
    game.debug({ op: "setAlarm", value: 8 });
    before(game);
    endTurn(game);
    endTurn(game);
    rollDice(game, 1, 2);
    return game;
  }

  it("reached by a failed test is apart from it, with what was left of what raised the Alarm", () => {
    const game = recorded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B1" });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "setAlarm", value: 9 });
    game.choose("spider", "move:B2");
    rollDice(game, 1, 2);
    expect(told(game)).toEqual([
      ["test", [...TEST, "alarm"]],
      ["threshold", ["alarmThreshold", "cardMoved", "abilityLost"]],
    ]);
  });

  it("reached by a threat is apart from the threat, told from its draw", () => {
    expect(told(raised()).slice(0, 2)).toEqual([
      ["round", ["threatStep", "threatDrawn", "cardMoved", ...TEST, "alarm"]],
      ["threshold", ["alarmThreshold", "cardMoved", "cardMoved", "threatResolved"]],
    ]);
  });

  it("that did nothing is part of what reached it", () => {
    const game = raised((g) => g.debug({ op: "spawnEnemy", defId: "varick", cell: "A1" }));
    expect(told(game)[0]?.[1]).toEqual([
      ...["threatStep", "threatDrawn", "cardMoved", ...TEST],
      ...["alarm", "alarmThreshold", "cardMoved", "threatResolved"],
    ]);
  });
});

describe("a threat with a test", () => {
  const TEST = ["testStarted", "rolled", "testResolved"];

  /** Hail of Arrows drawn for Spider and missed, with or without a Dodge to ask about. */
  function hail(dodge: boolean, record = true): Game {
    const game = newGame({ threats: ["hail-of-arrows", "heightened-security"] });
    if (dodge) game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.record = record;
    endTurn(game);
    game.choose("lydia", "endTurn");
    rollDice(game, 1, 2);
    return game;
  }

  it("is one moment, from the draw, when nothing is asked after the roll", () => {
    expect(told(hail(false))[0]).toEqual([
      "round",
      [
        ...["threatStep", "threatDrawn", "cardMoved", ...TEST],
        ...["damage", "cardMoved", "threatResolved"],
      ],
    ]);
  });

  it("is the test, then the rest, when something is: in a game rebuilt in between too", () => {
    const game = hail(true);
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(told(game)).toEqual([["test", TEST]]);
    const rebuilt = hail(true, false);
    rebuilt.record = true;
    for (const g of [game, rebuilt]) {
      g.choose("spider", "pass:spider");
      expect(told(g)[0]).toEqual(["round", ["damage", "cardMoved", "threatResolved"]]);
    }
    expect(moments(rebuilt)).toEqual(moments(game));
  });
});

describe("in every game", () => {
  const TEAMS = [
    ["falo"],
    ["spider", "lydia"],
    ["lydia", "zara", "spider"],
    ["zara", "spider", "falo", "lydia"],
  ];

  /** The phases the rules play by themselves after the last turn. */
  const ROUND_PHASES: GameState["phase"][] = ["endOfPlayerPhase", "threat"];
  /** Some of what a player must not miss in them. */
  const NEWS: GameEvent["type"][] = [
    ...(["enemyMoved", "enemyAttacked", "damage", "damagePrevented", "died"] as const),
    ...(["alarm", "alarmThreshold", "locks"] as const),
  ];

  /** Plays a bot's game, checking every command. */
  function check(seed: number, rogues: string[], exitSeeking: boolean): void {
    let game = new Game({ seed, rogues });
    game.record = true;
    const random = randomSource(seed);
    let end = 0;
    const untold = new Set<number>();
    for (let n = 0; n < 300 && game.state.pending; n++) {
      if (n % 100 === 50) {
        game = Game.replay(game.setup, game.commands);
        game.record = true;
      }
      const prompt = pending(game);
      const from = game.state.log.length;
      const option = exitSeeking ? exitBotChoice(game, prompt) : randomOption(prompt, random);
      answer(game, option, random);
      const { log } = game.state;
      const found = moments(game);
      if (game.updates.length === 0) expect(found).toEqual([]);
      for (const moment of found) {
        const at = span(moment);
        // In order, after every moment before it, and with something in it.
        expect(at.start).toBeGreaterThanOrEqual(end);
        expect(at.end).toBeGreaterThan(at.start);
        end = at.end;
        // Its state is the update of its last event, with nothing half told.
        expect(game.updates.find((u) => u.state === moment.state)?.event).toBe(log[at.end - 1]);
        expect(moment.events).toEqual(log.slice(at.start, at.end));
        expect(log[at.end]?.type).not.toBe("died");
      }
      // A threat and a reveal each end a moment, where they say they are over.
      for (const [i, { event, state }] of game.updates.entries()) {
        if (event.type === "threatResolved" || event.type === "revealResolved") {
          expect(found.some((m) => span(m).end === from + i + 1)).toBe(true);
        }
        if (ROUND_PHASES.includes(state.phase) && NEWS.includes(event.type)) untold.add(from + i);
      }
      // Once the round has gone on, all that it did to the players is in a moment.
      for (const { start, end } of found.map(span)) {
        for (let at = start; at < end; at++) untold.delete(at);
      }
      if (!ROUND_PHASES.includes(game.state.phase)) expect([...untold]).toEqual([]);
      // A game that ends in a death tells it before it is over.
      if (game.over && game.updates.some((u) => u.event.type === "died")) {
        expect(types(found.at(-1)?.events ?? [])).toContain("died");
      }
      // A test resolved is in one moment, and told once: played back, or resting.
      const { steps, rest } = playback(game, from);
      const tests = [...steps, ...(rest ? [rest] : [])]
        .flatMap((s) => s.events)
        .flatMap((e) => (e.type === "testResolved" ? [e.test.id] : []))
        .sort();
      const resolved = game.updates.flatMap(({ event: e }) =>
        e.type === "testResolved" ? [e.test.id] : [],
      );
      expect(tests).toEqual(resolved);
      const inMoments = found
        .flatMap((m) => m.events)
        .flatMap((e) => (e.type === "testResolved" ? [e.test.id] : []));
      expect(inMoments).toEqual(resolved);
    }
  }

  it("moments are in order, never overlap, end on an update, and leave nothing untold", () => {
    for (let seed = 1; seed <= 16; seed++) {
      check(seed, TEAMS[seed % TEAMS.length] as string[], seed % 8 < 4);
    }
  });
});
