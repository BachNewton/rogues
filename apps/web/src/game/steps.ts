/**
 * The steps the rules play on their own, as the screens play them back: one at
 * a time, each either passing on a timer or waiting for one player's press.
 *
 * The rule is the table's. What is normal and expected goes on by itself. What
 * is new, or has to be read (a card, what a room did, a death), waits, and one
 * player leads: the rogue it is about, whose player's press moves every
 * player's screen on (`leader`). And what a rogue's own action came to blocks
 * nothing while their turn goes on: it rests in the box (`Playback.rest`).
 *
 * The engine keeps the state after every event a command logged, and has no
 * say in what a player sees of them. `moments.ts` finds where each step ends;
 * which steps the screens show, which of those wait, who leads each and what
 * rests is decided here, from the game alone, so every player's screen comes to
 * the same steps.
 */
import {
  type CellId,
  firstRogue,
  type Game,
  type GameEvent,
  type GameState,
  heldEnemies,
  type RogueId,
  type SkillTest,
} from "@rogues/engine";
import { type Moment, moments } from "./moments.ts";

/** A step of the rules' own that the screen is showing. */
export interface StepShown {
  /** Counts the steps shown, so each one's presentation starts afresh. */
  n: number;
  /** What the engine logged in it. */
  events: GameEvent[];
  /** The roll it comes just ahead of (`PlayedStep.ahead`). */
  ahead?: SkillTest;
  /** The rogue whose player moves everyone on from it. */
  leader: RogueId | null;
  /** It waits for its leader; otherwise it passes after `ms`. */
  hold: boolean;
  ms: number;
}

/** A step as the screen shows it, the `n`th. */
export function stepShown(n: number, { state: _state, ...step }: PlayedStep): StepShown {
  return { n, ...step };
}

/** Whether a player holding `seats` is the one who moves a step on. */
export function leads({ leader }: Pick<StepShown, "leader">, seats: readonly RogueId[]): boolean {
  return leader !== null && seats.includes(leader);
}

/**
 * How long after the screen catches up with the game a press of the control
 * that moves on is still taken as meant for the last step, in milliseconds: a
 * player running through steps must not answer the prompt that follows them by
 * pressing once too often.
 */
export const PLAYBACK_GUARD_MS = 350;

/** A step the screen shows: the game as it stood when it ended, and what happened in it. */
export interface PlayedStep extends Omit<StepShown, "n"> {
  state: GameState;
}

export interface Playback {
  /** The steps worth showing, in order. */
  steps: PlayedStep[];
  /**
   * What the last thing the command did came to, when its rogue's turn goes
   * on: it rests on every screen beside that, and nobody has to put it away.
   */
  rest: PlayedStep | null;
}

/**
 * What to show of the game's last command, which found its log `from` events
 * long. A roll is a step of its own, before anything it leads to: the dice,
 * what they add up to and the outcome are seen before what the roll did, and
 * before anyone is asked to answer it. What a Spell does as it is rolled is a
 * step before that, so it is seen to come whatever the dice say.
 */
export function playback(game: Game, from: number): Playback {
  const { pending } = game.state;
  const rolls = game.updates.flatMap(({ event, state }, i): PlayedStep[] => {
    if (event.type !== "rolled") return [];
    const before = game.updates[i - 1];
    const events = game.updates.slice(0, i).map((u) => u.event);
    const ahead = { ...event.test, dice: null };
    const passing = { hold: false, leader: event.test.rogue };
    return [
      // The player chose it, and its roll comes next.
      ...(before ? [{ state: before.state, events, ahead, ...passing, ms: AHEAD_MS }] : []),
      // The dice, their total and the outcome are its motion: once they have played, it goes on.
      { state, events: [event], ...passing, ms: 0 },
    ];
  });
  // What a choice just answered led to: whoever chose it knows, and has read the card that asked.
  const chose = game.marks.at(-1)?.prompt === "choice";
  const played = withDeaths(game, moments(game).filter(isNews)).flatMap(({ state, events }) => {
    const since = events.slice(Math.max(0, from - (state.log.length - events.length)));
    return paced(state, events, since, chose && !has(since, "threatDrawn"));
  });
  const last = played.at(-1);
  const goesOn = last !== undefined && pending !== null && mayRest(last);
  const rests = goesOn && restsOnTurn(game.state, last);
  // Before anything else that is asked (a choice, the next rogue's turn), it has its own moment, and passes.
  if (goesOn && !rests) last.hold = false;
  // So does a roll that brought the Alarm to a threshold: what that set off is
  // what waits. A threat's is the one step its card has, and waits too.
  played.forEach((step, i) => {
    const next = played[i + 1];
    if (!next || stepKind(next.events) !== "threshold") return;
    if (mayRest(step) && !has(step.events, "threatDrawn")) step.hold = false;
  });
  // The dice are thrown at a player's press, so the roll comes before everything else the command did.
  return {
    steps: [...rolls, ...(rests ? played.slice(0, -1) : played)],
    rest: rests ? last : null,
  };
}

/**
 * Whether the screens show a moment, or pass over it: a hand that was kept, a
 * room that only turned over, the end of a player phase in which nothing happened.
 */
function isNews({ kind, events }: Moment): boolean {
  switch (kind) {
    case "reveal":
      // A room turning over is expected; what its On Reveal then did is not. It is
      // logged between `revealed` and `revealResolved`, which ends the moment.
      return events.at(-2)?.type !== "revealed";
    case "test":
    case "backfire":
    case "threshold":
      return true;
    case "round":
      if (events.every((e) => e.type === "phase" && e.phase === "endOfPlayerPhase")) return false;
      return !events.some((e) => e.type === "handReplaced" && e.count === 0);
  }
}

/** Moments, with one more for each rogue who died outside all of them (a turn's last draw from an empty deck). */
function withDeaths(game: Game, found: readonly Moment[]): Pick<PlayedStep, "state" | "events">[] {
  const { updates } = game;
  const shown: Pick<PlayedStep, "state" | "events">[] = [...found];
  updates.forEach(({ event }, i) => {
    if (event.type !== "died" || found.some((m) => m.events.includes(event))) return;
    // With the objectives it settled, which are logged right after it.
    let end = i;
    while (updates[end + 1]?.event.type === "objectiveSettled") end++;
    const state = updates[end]?.state;
    if (state) shown.push({ state, events: updates.slice(0, end + 1).map((u) => u.event) });
  });
  return shown.sort((a, b) => a.state.log.length - b.state.log.length);
}

/**
 * A moment as the steps that tell it: itself, then a step for each death in it
 * that its own leader doesn't already take in with it. `since` is what of it the
 * last command did: a death before that, in a moment that stopped to ask
 * something, was told then. `chosen`: it ended with an answer its rogue picked.
 */
function paced(
  state: GameState,
  events: GameEvent[],
  since: readonly GameEvent[],
  chosen: boolean,
): PlayedStep[] {
  const leader = leaderOf(state, events);
  const hold = waits(events, chosen);
  const step: PlayedStep = { state, events, leader, hold, ms: stepTime(state, events) };
  const deaths = events.flatMap((e, i): PlayedStep[] => {
    if (e.type !== "died" || !since.includes(e) || (hold && e.rogue === leader)) return [];
    const after = events.slice(i + 1);
    const settled = after.findIndex((next) => next.type !== "objectiveSettled");
    const told = [e, ...after.slice(0, settled < 0 ? after.length : settled)];
    return [{ state, events: told, leader: e.rogue, hold: true, ms: 0 }];
  });
  return [step, ...deaths];
}

/** Whether a step waits for its leader: what is new, or has to be read. Everything else is the game going on as it always does. */
function waits(events: readonly GameEvent[], chosen: boolean): boolean {
  switch (stepKind(events)) {
    case "threat":
      return !chosen;
    case "result":
    case "reveal":
    case "threshold":
    case "death":
    case "handReplaced":
      return true;
    default:
      return false;
  }
}

/**
 * Whether a step rests beside what the game asks next, rather than waiting: a
 * roll's result, and what a room's On Reveal did. Not one with a death in it,
 * which always waits.
 */
function mayRest({ events }: PlayedStep): boolean {
  const kind = stepKind(events);
  return (kind === "result" || kind === "reveal") && !has(events, "died");
}

/**
 * The rogue whose player leads through a step: the one it is about (who drew
 * the card, walked in, rolled, died), on a turn whoever is acting, and between
 * turns whoever goes first in what comes next, the threats or the turns.
 */
function leaderOf(state: GameState, events: readonly GameEvent[]): RogueId | null {
  const kind = stepKind(events);
  const about = events.findLast(
    (e) =>
      // A threshold that a threat reached ends with that threat.
      ((kind === "threat" || kind === "threshold") && e.type === "threatResolved") ||
      (kind === "handReplaced" && e.type === "handReplaced") ||
      (kind === "death" && e.type === "died"),
  );
  if (about && "rogue" in about) return about.rogue;
  const drawn = events.findLast((e) => e.type === "threatDrawn");
  if (drawn?.type === "threatDrawn") return drawn.rogue;
  if (kind === "result") {
    const resolved = events.findLast((e) => e.type === "testResolved");
    if (resolved?.type === "testResolved") return resolved.test.rogue;
  }
  if (kind === "reveal") {
    const moved = events.find((e) => e.type === "moved");
    if (moved?.type === "moved") return moved.rogue;
  }
  if (state.phase === "turns" && state.activeRogue) return state.activeRogue;
  // Whoever is left, or with nobody left, who died first.
  const died = events.find((e) => e.type === "died");
  return firstRogue(state) ?? (died?.type === "died" ? died.rogue : null);
}

/** What a step is, for how the "now" box words it. */
export type StepKind =
  | "ahead"
  | "roll"
  | "result"
  | "threat"
  | "enemyAttacked"
  | "dangerActed"
  | "enemyMoved"
  | "alarm"
  | "threshold"
  | "death"
  | "refresh"
  | "phaseEnd"
  | "noMove"
  | "noAttack"
  | "handReplaced"
  | "reveal"
  | "other";

function has(events: readonly GameEvent[], type: GameEvent["type"]): boolean {
  return events.some((e) => e.type === type);
}

/** The kind of a step, with one that comes just ahead of a roll told apart: its events alone don't say so. */
export function kindOf({ events, ahead }: Pick<StepShown, "events" | "ahead">): StepKind {
  return ahead ? "ahead" : stepKind(events);
}

export function stepKind(events: readonly GameEvent[]): StepKind {
  // The dice just thrown, before anything has come of them.
  if (events.at(-1)?.type === "rolled") return "roll";
  // A death told by itself, after what caused it.
  if (events[0]?.type === "died") return "death";
  // What a threshold set off, with what was left of whatever raised the Alarm to it.
  if (events[0]?.type === "alarmThreshold") return "threshold";
  if (has(events, "handReplaced")) return "handReplaced";
  // First of what can happen in a move: a reveal can bring enemies in.
  if (has(events, "revealed")) return "reveal";
  if (has(events, "testResolved")) return "result";
  if (has(events, "threatResolved")) return "threat";
  if (has(events, "enemyAttacked")) return "enemyAttacked";
  if (has(events, "dangerActed")) return "dangerActed";
  if (has(events, "enemyMoved")) return "enemyMoved";
  if (has(events, "alarm")) return "alarm";
  if (has(events, "roundStarted")) return "refresh";
  if (events.some((e) => e.type === "phase" && e.phase === "endOfPlayerPhase")) return "phaseEnd";
  const step = events.findLast((e) => e.type === "threatStep");
  if (step?.type === "threatStep" && step.step === "move") return "noMove";
  if (step?.type === "threatStep" && step.step === "attack") return "noAttack";
  return has(events, "died") ? "death" : "other";
}

/**
 * The rogue whose own business a step is, and nobody else's: a new opening
 * hand, which only whoever holds that rogue is shown. Every hand is settled at
 * once, so nobody leads: everyone else reads it from that rogue's frame and the
 * log, and goes on choosing their own. Null for a step that is everyone's.
 */
export function ownStep(events: readonly GameEvent[]): RogueId | null {
  const replaced = events.find((e) => e.type === "handReplaced");
  return replaced?.type === "handReplaced" ? replaced.rogue : null;
}

/** How long what comes ahead of a roll stays once its motion has played, as designed: a beat, then the dice. */
const AHEAD_MS = 700;
/** How long the enemies' move stays when something held any of them back, as designed: long enough to read what. */
const HELD_BACK_MS = 3200;
/** How long a step that hurt someone, or a card taking effect again, stays at the least, as designed: there is more to read in it. */
const HURT_MS = 2800;

/**
 * How long a step that passes stays on screen once its motion has played, in
 * milliseconds as designed: long enough to see which phase the round is at and
 * read what it did, or why it did nothing, unhurried.
 */
export function stepTime(state: GameState, events: readonly GameEvent[]): number {
  if (heldEnemies(state, events).length > 0) return HELD_BACK_MS;
  const least = has(events, "damage") || has(events, "damagePrevented") ? HURT_MS : 0;
  switch (stepKind(events)) {
    // Nothing to read: only the light on the round's phases to follow.
    case "noMove":
    case "noAttack":
      return 1000;
    case "refresh":
      return Math.max(least, 1600);
    case "alarm":
      return 1800;
    case "phaseEnd":
      return HURT_MS;
    default:
      return Math.max(least, 2000);
  }
}

/** The room where a step happened, if it happened in one: the room revealed, a roll's room, where an enemy moved to or attacked, where a threat landed, where a card attached to a room took effect. */
export function stepCell(state: GameState, events: readonly GameEvent[]): CellId | null {
  const revealed = events.find((e) => e.type === "revealed");
  if (revealed?.type === "revealed") return revealed.cell;
  if (stepKind(events) === "threshold") {
    const brought = events.find((e) => e.type === "cardMoved" && e.to.kind === "enemies");
    return brought?.type === "cardMoved" && brought.to.kind === "enemies" ? brought.to.cell : null;
  }
  const where = (rogue: string) => state.rogues.find((r) => r.id === rogue)?.location ?? null;
  for (const e of events.toReversed()) {
    if (e.type === "enemyMoved") return e.to;
    if (e.type === "cardMoved" && e.to.kind === "enemies") return e.to.cell;
    if (e.type === "cardMoved" && e.to.kind === "attached") return e.to.cell;
    if (e.type === "cardMoved" && e.from.kind === "attached") return e.from.cell;
    if (e.type === "locks") return e.cell;
    if (e.type === "enemyAttacked") {
      return state.enemies.find((x) => x.uid === e.enemy)?.location ?? where(e.rogue);
    }
    if (e.type === "testResolved" || e.type === "rolled") return e.test.cell;
    if (e.type === "threatResolved" || e.type === "dangerActed") return where(e.rogue);
  }
  return null;
}

/** Whether what rests is the acting rogue's own doing on their turn, which goes on: it is still what the turn is about. */
export function restsOnTurn(
  { pending }: Pick<GameState, "pending">,
  { leader, events }: Pick<PlayedStep, "leader" | "events">,
): boolean {
  return pending?.kind === "action" && pending.players[0] === leader && !ownStep(events);
}
