/**
 * The moments of a command: the stretches of what it did that are each one
 * thing to a player, such as one enemy's attack, a room's On Reveal or a test
 * and what came of it. The engine keeps the state after every event
 * (`Game.updates`); where one moment ends and the next begins is decided here,
 * from the order of the events and from where the rules stopped to ask
 * something. Which moments a player is shown is `playback`'s (`steps.ts`).
 *
 * A moment ends only where the rules have finished something: at a prompt,
 * after an event that says something is over, or before one that begins
 * something else. So the state at its end is whole: never the damage without
 * the death it caused.
 *
 * To make moments finer or coarser, change `ROUND`, which says how each part
 * of the round divides, or `endsHere`, for what is a moment wherever it
 * happens: a test, a reveal, what hurts a rogue for what they did and what an Alarm
 * threshold set off.
 */
import type { Game, GameEvent, GameState, ThreatStep } from "@rogues/engine";

export interface Moment {
  /**
   * "test" is a test and what came of it, where that isn't told as part of
   * something larger. "reveal" is a room turned over, from the move into it.
   * "backfire" is one thing that hurt a rogue for what they did: an enemy's
   * attack as they move out of its room, or a danger in play taking effect.
   * "threshold" is what an Alarm threshold set off, whatever raised the Alarm,
   * with what was left of that. "round" is what the round itself does, as
   * `ROUND` divides it.
   */
  kind: "round" | "reveal" | "test" | "backfire" | "threshold";
  /** The game as it stood when it ended, with nobody asked. */
  state: GameState;
  /** What was logged in it, which may have begun before the command. */
  events: GameEvent[];
}

type EventType = GameEvent["type"];

/** The parts of a round, in the order they come. */
type Part =
  | "openingHands"
  | "refresh"
  | "turns"
  | "endOfPlayerPhase"
  | ThreatStep
  /** The game has ended. */
  | "over";

/**
 * How a part of the round divides into moments. With no field the part is
 * one moment. What the part begins with (`phase`, `threatStep`) belongs to its
 * first moment.
 */
interface Division {
  /** Each of these begins a moment of its own. A part with none of them is one moment. */
  each?: EventType;
  /** Each of these ends a moment. What comes after the last isn't one. */
  upTo?: EventType;
}

/** Each part's division; null for one with no moments but the tests and reveals in it, and the death that ends the game. */
const ROUND: Record<Part, Division | null> = {
  openingHands: { each: "handReplaced" },
  refresh: {},
  turns: null,
  endOfPlayerPhase: {},
  move: { each: "enemyMoved" },
  attack: { each: "enemyAttacked" },
  alarm: {},
  threats: { upTo: "threatResolved" },
  over: null,
};

/** The part of the round an event begins, if it begins one. */
function partBegun(e: GameEvent | undefined): Part | null {
  switch (e?.type) {
    case "roundStarted":
      return "refresh";
    case "phase":
      // `roundStarted` has begun the Refresh already.
      if (e.phase === "refresh" || e.phase === "setup") return null;
      return e.phase === "threat" ? "move" : e.phase;
    case "threatStep":
      // The threat phase begins with its enemies moving.
      return e.step === "move" ? null : e.step;
    default:
      return null;
  }
}

/** Where the rules stopped to ask something: "free" when a player was asked what to do next, with nothing under way. */
type Stop = "free" | "midway";

/** Every place in the log where the rules stopped, the prompt waiting now included. */
function stops(game: Game): Map<number, Stop> {
  const { log, pending } = game.state;
  const asked = game.marks.map((mark) => ({ at: mark.log, prompt: mark.prompt }));
  if (pending) asked.push({ at: log.length, prompt: pending.kind });
  const found = new Map<number, Stop>();
  for (const { at, prompt } of asked) {
    const free = prompt === "action" || prompt === "mulligan" || found.get(at) === "free";
    found.set(at, free ? "free" : "midway");
  }
  return found;
}

const has = (events: readonly GameEvent[], type: EventType | undefined) =>
  events.some((e) => e.type === type);

/** Whether an event is something that hurts a rogue for what they did: an enemy's attack as they move out of its room, or a danger in play (Razor Wire, Best Served Cold). */
const backfires = (e: GameEvent) =>
  (e.type === "enemyAttacked" && e.leaving === true) || e.type === "dangerActed";

/**
 * Whether the event at `at` is an Alarm threshold that set something off, which
 * the engine logs right after it. One that did nothing (Varick already in play)
 * is part of whatever raised the Alarm.
 */
function setsOff(log: readonly GameEvent[], at: number): boolean {
  const then = log[at + 1];
  return (
    log[at]?.type === "alarmThreshold" &&
    (then?.type === "died" ||
      then?.type === "locks" ||
      then?.type === "threatsEach" ||
      (then?.type === "cardMoved" && then.to.kind === "enemies"))
  );
}

/** Whether the event at `at` is a move into a room that then turned over. */
function movesToReveal(log: readonly GameEvent[], at: number): boolean {
  if (log[at]?.type !== "moved") return false;
  const then = log.find((e, i) => i > at && (e.type === "moved" || e.type === "revealed"));
  return then?.type === "revealed";
}

/** Whether what has happened since the last moment ended, `events`, ends at `at`, where `log[at]` comes next. */
function endsHere(
  log: readonly GameEvent[],
  at: number,
  events: readonly GameEvent[],
  division: Division | null,
  stop: Stop | undefined,
): boolean {
  const last = events.at(-1)?.type;
  const next = log[at];
  if (!next || stop === "free" || next.type === "turnStarted" || partBegun(next)) return true;
  if (last === "revealResolved" || movesToReveal(log, at)) return true;
  // What a threshold sets off is told apart from what raised the Alarm, and is
  // over before anything is asked or anything else begins.
  if (setsOff(log, at)) return true;
  const threshold = events[0]?.type === "alarmThreshold";
  if (threshold && (stop || next.type === "testStarted" || next.type === division?.each)) {
    return true;
  }
  // Each attack on the way out is over before the next one, and before the move
  // itself. What a threat sets off stays with that threat.
  const drawn = has(events, "threatDrawn");
  if (
    !drawn &&
    (threshold || events.some(backfires)) &&
    (backfires(next) || next.type === "moved")
  ) {
    return true;
  }
  // A test's outcome is known before anything else is asked, and before another test.
  if (has(events, "testResolved") && (stop || next.type === "testStarted")) return true;
  if (division?.upTo) return last === division.upTo;
  return next.type === division?.each && has(events, division.each);
}

/** Whether `events`, followed by `log[at]`, are all of a moment of their part of the round. */
function finished(
  log: readonly GameEvent[],
  at: number,
  events: readonly GameEvent[],
  division: Division | null,
  stop: Stop | undefined,
): boolean {
  const next = log[at];
  const over = partBegun(next) === "over";
  // What killed the last rogue is a moment, wherever it happened; a test on a turn is one already.
  if (over && has(events, "died")) return division !== null || !has(events, "testResolved");
  if (!division) return false;
  if (setsOff(log, at)) return true;
  if (division.upTo) return events.at(-1)?.type === division.upTo;
  // Otherwise a part that is one moment never got to its end if the game ended in it.
  if (over) return has(events, division.each);
  if (stop === "free" || partBegun(next) !== null) return true;
  return !!next && next.type === division.each;
}

/** What `events` are a moment of, and which of them are in it; null for none. `waiting`: the rules have stopped in the middle of them, to ask something. */
function momentIn(
  events: GameEvent[],
  whole: boolean,
  waiting: boolean,
): Omit<Moment, "state"> | null {
  if (events[0]?.type === "alarmThreshold") return { kind: "threshold", events };
  if (events.at(-1)?.type === "revealResolved") return { kind: "reveal", events };
  const hurt = events.findIndex(backfires);
  const ownPart = !has(events, "threatDrawn") && !has(events.slice(0, hurt), "testResolved");
  if (hurt >= 0 && ownPart) {
    return waiting ? null : { kind: "backfire", events: events.slice(hurt) };
  }
  if (whole) return { kind: "round", events };
  const resolved = events.findLast((e) => e.type === "testResolved");
  if (resolved?.type !== "testResolved") return null;
  const { id } = resolved.test;
  const started = events.findIndex((e) => e.type === "testStarted" && e.test.id === id);
  return { kind: "test", events: events.slice(Math.max(0, started)) };
}

/**
 * The moments that ended during the game's last command, in order. They never
 * overlap. One may have begun before the command: its start is found in the
 * log, so a game rebuilt from its commands has the same ones. None unless the
 * command was recorded (`Game.record`).
 */
export function moments(game: Game): Moment[] {
  const { log } = game.state;
  const before = log.length - game.updates.length;
  if (before === log.length) return [];
  const asked = stops(game);

  // Read from the start of what was under way: the part of the round, or the
  // turn's latest choice.
  const part = log.findLastIndex((e, i) => i <= before && partBegun(e) !== null);
  let start = Math.max(part, 0);
  for (const [at, stop] of asked) if (stop === "free" && at <= before && at > start) start = at;
  let division = ROUND[partBegun(log[part]) ?? "turns"];

  const found: Moment[] = [];
  for (let at = start + 1; at <= log.length; at++) {
    const events = log.slice(start, at);
    const stop = asked.get(at);
    if (!endsHere(log, at, events, division, stop)) continue;
    const moment = momentIn(
      events,
      finished(log, at, events, division, stop),
      at === log.length && stop === "midway",
    );
    const update = game.updates[at - 1 - before];
    if (moment && update) found.push({ ...moment, state: update.state });
    start = at;
    const begun = partBegun(log[at]);
    if (begun) division = ROUND[begun];
  }
  return found;
}
