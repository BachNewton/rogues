/**
 * What a recorded command leaves behind: an update for each event it logged,
 * with the state as it stood just after. Whoever presents the game has only
 * these to go by, so every change a player can see must come with an event, and
 * be applied in full by the time that event is logged.
 */
import { describe, expect, it } from "vitest";
import { Game, type Update } from "./game.ts";
import {
  answer,
  endTurn,
  exitBotChoice,
  fingerprint,
  inHand,
  newGame,
  onlyAnswer,
  pending,
  randomOption,
  randomSource,
  rogue,
  stateFingerprint,
  type TestSetup,
} from "./testing.ts";
import type { GameEvent, GameState, RogueState, Zone } from "./types.ts";

const TEAMS: string[][] = [
  ["falo"],
  ["spider", "lydia"],
  ["lydia", "zara", "spider"],
  ["zara", "spider", "falo", "lydia"],
  ["whisper", "grav"],
];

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

const types = (game: Game) => game.updates.map((u) => u.event.type);

/** The last command's one update of this type. */
function only<T extends GameEvent["type"]>(game: Game, type: T) {
  const found = game.updates.filter((u) => u.event.type === type);
  if (found.length !== 1) throw new Error(`${found.length} ${type} in ${types(game).join(", ")}`);
  return found[0] as { event: Extract<GameEvent, { type: T }>; state: GameState };
}

/** Ends turns, and answers whatever else is asked as briefly as can be, until the next round: every update on the way. */
function toNextRound(game: Game): Update[] {
  const { round } = game.state;
  const updates: Update[] = [];
  while (game.state.round === round) {
    const { options } = pending(game);
    const brief = options.find((o) => ["endTurn", "roll", "pass"].includes(o.kind)) ?? options[0];
    if (!brief) throw new Error("Nothing to answer with");
    game.choose(brief.player, brief.id);
    updates.push(...game.updates);
  }
  return updates;
}

const rogueIn = (state: GameState, id: string) =>
  state.rogues.find((r) => r.id === id) as RogueState;

/** Plays a whole game with a bot, with `each` called after every command. */
function playOut(
  seed: number,
  rogues: string[],
  bot: "random" | "exit",
  each: (game: Game) => void = () => {},
  record = true,
): Game {
  const game = new Game({ seed, rogues });
  game.record = record;
  const random = randomSource(seed);
  while (game.state.pending) {
    if (bot === "random") answer(game, randomOption(game.state.pending, random), random);
    else answer(game, exitBotChoice(game, game.state.pending));
    each(game);
  }
  return game;
}

describe("updates", () => {
  it("are kept only for a recorded command, and none for a debug change", () => {
    const game = newGame();
    game.choose("spider", "draw");
    expect(game.updates).toEqual([]);
    game.record = true;
    expect(game.updates).toEqual([]);
    game.choose("spider", "draw");
    expect(types(game)).toEqual(["actionsSpent", "cardMoved"]);
    // This one logs an event, and still leaves none.
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" });
    expect(game.updates).toEqual([]);
    game.choose("spider", "draw");
    expect(game.updates).toHaveLength(2);
    game.record = false;
    game.choose("spider", "endTurn");
    expect(game.updates).toEqual([]);
  });

  it("are one for each event the command logged, in order, each with the state just after it", () => {
    for (const team of TEAMS) {
      let from = new Game({ seed: 5, rogues: team }).state.log.length;
      playOut(5, team, "random", (game) => {
        const { log } = game.state;
        expect(game.updates.map((u) => u.event)).toEqual(log.slice(from));
        for (const [i, { event, state }] of game.updates.entries()) {
          expect(state.log).toHaveLength(from + i + 1);
          expect(state.log.at(-1)).toBe(event);
          expect(state.pending).toBeNull();
        }
        from = log.length;
      });
    }
  });

  it("change nothing: a recorded game and an unrecorded one are the same game", () => {
    const play = (record: boolean) =>
      JSON.stringify(playOut(8, ["spider", "falo"], "random", undefined, record).state);
    expect(play(true)).toBe(play(false));
  });

  it("stay as they were, whatever the game does next", () => {
    const said = ({ event, state }: Update) =>
      `${fingerprint(event)} ${state.log.length} ${stateFingerprint(state)}`;
    const kept: { update: Update; as: string }[] = [];
    const events: string[] = [];
    const game = playOut(8, ["spider", "lydia"], "random", (g) => {
      for (const update of g.updates) kept.push({ update, as: said(update) });
      // Every event as it was when the command that logged it was over.
      for (const e of g.state.log.slice(events.length)) events.push(JSON.stringify(e));
    });
    expect(kept.length).toBeGreaterThan(300);
    for (const { update, as } of kept) expect(said(update)).toBe(as);
    expect(game.state.log.map((e) => JSON.stringify(e))).toEqual(events);
  });
});

describe("the state beside an event", () => {
  it("has the enemy in its new room at enemyMoved: walking, called to Barracks, sent to the Front Office", () => {
    const guard = recorded({ encounters: ["heightened-security", "heightened-security"] });
    guard.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    endTurn(guard);
    endTurn(guard);
    const walked = only(guard, "enemyMoved");
    expect(walked.event).toMatchObject({ from: "B2", to: "B1" });
    expect(walked.state.enemies[0]?.location).toBe("B1");

    for (const [defId, from, to] of [
      ["imperial-guard", "D4", "E4"],
      ["varick", "C4", "B4"],
    ] as const) {
      const game = recorded();
      game.debug({ op: "placeRogue", rogue: "spider", cell: from });
      game.debug({ op: "reveal", cell: from });
      game.debug({ op: "setLocks", cell: to, locks: 0 });
      game.debug({ op: "spawnEnemy", defId, cell: "A1" });
      game.choose("spider", `move:${to}`);
      expect(types(game)).toEqual([
        "turnTaken",
        "actionsSpent",
        "moved",
        "revealed",
        "enemyMoved",
        "revealResolved",
      ]);
      const moved = only(game, "enemyMoved");
      expect(moved.event).toMatchObject({ from: "A1", to });
      expect(moved.state.enemies[0]?.location).toBe(to);
    }
  });

  it("has the rogue's four actions at turnStarted", () => {
    const game = recorded();
    endTurn(game);
    const { state } = only(game, "turnStarted");
    expect(state.activeRogue).toBe("lydia");
    expect(rogueIn(state, "lydia")).toMatchObject({ actionsLeft: 4, movedThisTurn: false });
  });

  it("has the lock still there when its test resolves, and gone at locks", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    const locks = (state: GameState) => state.locations.find((l) => l.cell === "B1")?.locks;
    const before = locks(game.state) ?? 0;
    rollDice(game, 6, 5);
    expect(types(game)).toEqual(["rolled", "testResolved", "locks"]);
    expect(locks(only(game, "testResolved").state)).toBe(before);
    expect(locks(only(game, "locks").state)).toBe(before - 1);
  });

  it("has each rogue's health as that attack left it, one attack at a time", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    const hits = game.updates.filter((u) => u.event.type === "damage");
    expect(hits.map(({ state }) => state.rogues.map((r) => r.health))).toEqual([
      [7, 6],
      [7, 5],
    ]);
  });

  it("has the rogue alive with no health at the damage that kills, and dead at died", () => {
    const game = recorded();
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    // Varick deals 2.
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(types(game).slice(0, 5)).toEqual([
      "rolled",
      "testResolved",
      "enemyAttacked",
      "damage",
      "died",
    ]);
    expect(rogueIn(only(game, "damage").state, "spider")).toMatchObject({
      status: "active",
      health: 0,
    });
    expect(rogueIn(only(game, "died").state, "spider")).toMatchObject({
      status: "dead",
      health: 0,
      location: null,
    });
  });

  it("has the game's result at gameOver, and not before", () => {
    const game = playOut(1, ["zara"], "random");
    const [phase, over] = game.updates.slice(-2);
    expect(phase?.event).toEqual({ type: "phase", phase: "over" });
    expect(phase?.state.result).toBeNull();
    expect(over?.event.type).toBe("gameOver");
    expect(over?.state.result).toEqual(game.state.result);
  });
});

describe("actionsSpent", () => {
  it("comes before anything an option of a turn does, with the actions paid", () => {
    const game = recorded();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "setLocks", cell: "B2", locks: 0 });
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "move:B2");
    // Only that the turn is his to finish comes before it.
    const [taken, paid] = game.updates;
    expect(taken?.event).toEqual({ type: "turnTaken", rogue: "spider" });
    expect(paid?.event).toEqual({ type: "actionsSpent", rogue: "spider", amount: 2 });
    expect(paid && rogueIn(paid.state, "spider")).toMatchObject({ actionsLeft: 2, location: "B1" });
  });

  it("is logged for an action that asks something before it does anything", () => {
    const game = recorded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    game.debug({ op: "reveal", cell: "A1" });
    game.choose("spider", "location:convince");
    expect(pending(game).kind).toBe("choice");
    expect(types(game)).toEqual(["turnTaken", "actionsSpent"]);
  });

  it("isn't logged for what costs no action", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.choose("spider", `play:${inHand(game, "spider", "quick")}`);
    // His first event of the round costs 1 less: nothing.
    expect(types(game)).toEqual(["turnTaken", "played", "cardMoved"]);
    game.choose("spider", "choice:B2");
    expect(types(game)[0]).toBe("moved");
    expect(rogue(game, "spider").actionsLeft).toBe(4);
  });
});

describe("readied", () => {
  it("is logged at Refresh for each exhausted item, and for no other", () => {
    const game = recorded();
    for (const defId of ["crowbar", "stolen-uniform"]) {
      game.debug({ op: "giveCard", rogue: "spider", defId });
      game.debug({ op: "setGear", rogue: "spider", value: 9 });
      game.choose("spider", `play:${inHand(game, "spider", defId)}`);
    }
    const crowbar = rogue(game, "spider").inPlay[0]?.uid as number;
    game.choose("spider", `ability:${crowbar}:pick`);
    expect(only(game, "ability").state.rogues[0]?.inPlay[0]).toMatchObject({
      exhausted: true,
      usesLeft: null,
    });
    onlyAnswer(game);
    rollDice(game, 6, 6);
    const readied = (updates: Update[]) => updates.filter((u) => u.event.type === "readied");
    const [first, ...others] = readied(toNextRound(game));
    expect(others).toEqual([]);
    expect(first?.event).toEqual({ type: "readied", rogue: "spider", card: crowbar });
    const items = first && rogueIn(first.state, "spider").inPlay;
    expect(items?.find((c) => c.uid === crowbar)?.exhausted).toBe(false);
    // Nothing is exhausted by the next one.
    expect(readied(toNextRound(game))).toEqual([]);
  });
});

describe("roundTestBonus", () => {
  it("is logged when Masterstroke raises it and when the next round ends it, and otherwise not", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.choose("spider", `play:${inHand(game, "spider", "masterstroke")}`);
    expect(types(game)).toEqual([
      "turnTaken",
      "actionsSpent",
      "gear",
      "played",
      "cardMoved",
      "roundTestBonus",
    ]);
    expect(only(game, "roundTestBonus")).toMatchObject({
      event: { bonuses: [{ amount: 2 }] },
      state: { roundTestBonuses: [{ amount: 2 }] },
    });
    const bonus = (updates: Update[]) => updates.filter((u) => u.event.type === "roundTestBonus");
    expect(bonus(toNextRound(game))).toMatchObject([
      { event: { bonuses: [] }, state: { roundTestBonuses: [], phase: "refresh", round: 2 } },
    ]);
    expect(bonus(toNextRound(game))).toEqual([]);
  });
});

describe("a room revealed", () => {
  function moveIn(from: string, to: string): Game {
    const game = recorded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: from });
    game.debug({ op: "reveal", cell: from });
    game.debug({ op: "setLocks", cell: from, locks: 0 });
    game.debug({ op: "setLocks", cell: to, locks: 0 });
    game.choose("spider", `move:${to}`);
    return game;
  }

  it("logs revealResolved once its On Reveal is over, having one or not", () => {
    // Sudden Portcullis, then Empty Hall.
    const portcullis = moveIn("D4", "C4");
    expect(types(portcullis)).toEqual([
      "turnTaken",
      "actionsSpent",
      "moved",
      "revealed",
      "locks",
      "revealResolved",
    ]);
    expect(only(portcullis, "revealResolved").event).toEqual({
      type: "revealResolved",
      cell: "C4",
    });
    expect(types(moveIn("B2", "A2"))).toEqual([
      "turnTaken",
      "actionsSpent",
      "moved",
      "revealed",
      "revealResolved",
    ]);
    // A room already face up has nothing to resolve.
    portcullis.debug({ op: "setLocks", cell: "C4", locks: 0 });
    portcullis.choose("spider", "move:D4");
    expect(types(portcullis)).not.toContain("revealResolved");
  });

  it("logs abilityLost when Trapped Hallway's test fails, and not when it succeeds", () => {
    const failed = moveIn("B1", "B2");
    // The On Reveal is over before the room's own test.
    expect(types(failed).slice(-2)).toEqual(["revealResolved", "testStarted"]);
    rollDice(failed, 1, 2);
    expect(types(failed)).toEqual(["rolled", "testResolved", "alarm", "abilityLost"]);
    const { event, state } = only(failed, "abilityLost");
    expect(event).toEqual({ type: "abilityLost", cell: "B2", ability: "onEnter" });
    expect(state.locations.find((l) => l.cell === "B2")?.disabled).toEqual(["onEnter"]);

    const passed = moveIn("B1", "B2");
    rollDice(passed, 6, 6);
    expect(types(passed)).toEqual(["rolled", "testResolved"]);
  });
});

/**
 * What no event accounts for, because no player sees it change: the counters
 * behind use limits and the first event's discount, the effects being resolved,
 * which only say whose question a prompt is, and what the dice and tests to come
 * are drawn from. The state's `log` and `pending` aren't compared either: the
 * log is the events themselves, and an update has nobody asked.
 */
const UNSEEN: ReadonlySet<string> = new Set([
  "log",
  "pending",
  "rng",
  "forcedDice",
  "nextTestId",
  "effects",
  "usedByGroup",
  "usedThisRound",
  "usedThisGame",
  "eventsPlayedThisRound",
]);

/** Everything else in a state, a piece at a time: each field, each rogue's, item's, enemy's and room's. */
function pieces(state: GameState): Map<string, string> {
  const all = new Map<string, string>();
  const add = (path: string, thing: object, apart: string[] = []) => {
    for (const [field, value] of Object.entries(thing)) {
      if (UNSEEN.has(field) || apart.includes(field)) continue;
      all.set(`${path}${field}`, JSON.stringify(value));
    }
  };
  add("", state, ["rogues", "enemies", "locations"]);
  for (const r of state.rogues) {
    add(`${r.id}.`, r, ["inPlay"]);
    all.set(`${r.id}.inPlay`, r.inPlay.map((c) => c.uid).join());
    for (const item of r.inPlay) add(`item ${item.uid}.`, item);
  }
  all.set("enemies", state.enemies.map((e) => e.uid).join());
  for (const enemy of state.enemies) add(`enemy ${enemy.uid}.`, enemy);
  for (const location of state.locations) add(`${location.cell}.`, location);
  return all;
}

/** The pieces that differ. A card in only one of the two states differs by the zone it left or reached. */
function changes(before: Map<string, string>, after: Map<string, string>): string[] {
  return [...after].flatMap(([path, value]) => {
    const was = before.get(path);
    return was === undefined || was === value ? [] : [path];
  });
}

function zonePiece(zone: Zone): string {
  if (zone.kind === "enemies") return "enemies";
  if (zone.kind === "attached") return `${zone.cell}.attachments`;
  if ("rogue" in zone && zone.rogue !== null) return `${zone.rogue}.${zone.kind}`;
  return zone.kind;
}

/** The pieces an event says changed. */
function accountsFor(e: GameEvent, rogues: readonly string[], state: GameState): string[] {
  // A turn is over when the next one, or the next phase, begins.
  const turns = rogues.map((id) => `${id}.turn`);
  switch (e.type) {
    case "roundStarted":
      return ["round", ...turns, ...state.enemies.map((x) => `enemy ${x.uid}.favours`)];
    case "phase":
      return ["phase", "activeRogue", ...turns];
    case "turnStarted":
      return [
        "activeRogue",
        ...["actionsLeft", "eventActionsLeft", "movedThisTurn"].map((f) => `${e.rogue}.${f}`),
        ...turns,
      ];
    case "turnHeld":
    case "turnTaken":
      return [`${e.rogue}.turn`];
    case "actionsSpent":
      return [`${e.rogue}.${e.eventOnly ? "eventActionsLeft" : "actionsLeft"}`];
    case "owed":
    case "owedDue":
      return [`${e.rogue}.owed`];
    case "cardMoved":
      return [zonePiece(e.from), zonePiece(e.to)];
    case "shuffled":
      return [zonePiece(e.zone)];
    case "cardCreated":
      return ["cards", zonePiece(e.zone)];
    case "gear":
      return [`${e.rogue}.gear`];
    case "readied":
      return [`item ${e.card}.exhausted`];
    case "ability":
      return [`item ${e.card}.exhausted`, `item ${e.card}.usesLeft`];
    case "moved":
      return [`${e.rogue}.location`, `${e.rogue}.movedThisTurn`];
    case "revealed":
      return [`${e.cell}.revealed`];
    case "abilityLost":
      return [`${e.cell}.disabled`];
    case "locks":
      return [`${e.cell}.locks`];
    case "hidden":
    case "unhidden":
      return [`${e.rogue}.hidden`];
    case "freeMove":
      return [`${e.rogue}.freeMove`];
    case "roomHeld":
    case "roomReleased":
      return ["holds"];
    case "roundTestBonus":
      return ["roundTestBonuses"];
    case "damage":
    case "healed":
      return [`${e.rogue}.health`];
    case "died":
      return ["status", "location", "owed"].map((field) => `${e.rogue}.${field}`);
    case "escaped":
      return ["status", "location", "hidden", "owed"].map((field) => `${e.rogue}.${field}`);
    case "alarm":
      return ["alarm"];
    case "alarmThreshold":
      return ["alarmThresholdsReached"];
    case "enemyMoved":
      return [`enemy ${e.enemy}.location`];
    case "enemyDamaged":
      return [`enemy ${e.enemy}.damage`];
    case "enemyDefeated":
      return ["defeated", "humansKilled"];
    case "barloJoined":
      return [`${e.rogue}.withBarlo`];
    case "xp":
      return ["bonusXp"];
    case "gameOver":
      return ["result"];
    // These say why something happens, or that something is over: the state is as it was.
    case "handReplaced":
    case "threatStep":
    case "fatigue":
    case "revealResolved":
    case "testStarted":
    case "rolled":
    case "testResolved":
    case "played":
    case "damagePrevented":
    case "encounterDrawn":
    case "encounterCancelled":
    case "encounterResolved":
    case "enemyAttacked":
    case "enemyDiscarded":
    case "objectiveSettled":
      return [];
  }
}

describe.each(TEAMS.map((team) => [team.join(" + "), team] as const))(
  "every update of whole games: %s",
  (_, team) => {
    it("has an event for everything a player can see change", () => {
      for (const bot of ["random", "exit"] as const) {
        for (let seed = 1; seed <= 4; seed++) {
          let last = pieces(new Game({ seed, rogues: team }).state);
          playOut(seed, team, bot, (game) => {
            const at = `${bot} bot, seed ${seed}, command ${game.commands.length}`;
            for (const { event, state } of game.updates) {
              const now = pieces(state);
              const said = accountsFor(event, team, state);
              const unsaid = changes(last, now).filter((path) => !said.includes(path));
              expect(unsaid, `${at}: changed at ${event.type}`).toEqual([]);
              last = now;
            }
            // Nothing has changed since the last event, whether this command logged it or an earlier one.
            expect(changes(last, pieces(game.state)), `${at}: at its end`).toEqual([]);
          });
        }
      }
    });
  },
);
