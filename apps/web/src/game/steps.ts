/**
 * The steps the rules play on their own, as the screen plays them back: one
 * at a time, each either passing on a timer or holding until the player has
 * taken it in.
 *
 * The rule: a player who is watching should be able to follow everything as it
 * happens. A step that does only what the game always does passes on a timer.
 * A step with something in it that a player couldn't have known before it
 * happened holds until they acknowledge it, with no time limit.
 *
 * The engine keeps the state after every event a command logged, and has no
 * say in what a player sees of them. `moments.ts` finds where each step ends;
 * which steps the screen shows at all (`playback`), and which of those hold
 * (`stepHolds`), is decided here.
 */
import {
  type CellId,
  type Game,
  type GameEvent,
  type GameState,
  heldEnemies,
  type SkillTest,
} from "@rogues/engine";
import { type LastResult, resultIn } from "./lastResult.ts";
import { type Moment, moments } from "./moments.ts";

/** A step of the rules' own that the screen is showing. */
export interface StepShown {
  /** Counts the steps shown, so each one's presentation starts afresh. */
  n: number;
  /** What the engine logged in it. */
  events: GameEvent[];
  /** The roll it comes just ahead of (`PlayedStep.ahead`). */
  ahead?: SkillTest;
  /** It waits for the player; otherwise it passes after `ms`. */
  hold: boolean;
  ms: number;
}

/** A step as the screen shows it, the `n`th. */
export function stepShown(n: number, played: PlayedStep): StepShown {
  const { events, ahead } = played;
  return { n, events, ...(ahead && { ahead }), ...stepPace(played) };
}

/**
 * How long after the screen catches up with the game a press of the control
 * that moves on is still taken as meant for the last step, in milliseconds: a
 * player running through steps must not answer the prompt that follows them by
 * pressing once too often.
 */
export const PLAYBACK_GUARD_MS = 350;

/** A step the screen shows: the game as it stood when it ended, and what happened in it. */
export interface PlayedStep {
  state: GameState;
  events: GameEvent[];
  /** For what a card does as its test is rolled, ahead of the dice (a Spell): the test, still to be rolled. */
  ahead?: SkillTest;
}

/**
 * What to show of the game's last command, which found its log `from` events
 * long: the steps worth showing, in order, then the test's result to show with
 * the game as it stands, if one was resolved after them. A roll is a step of
 * its own, before anything it leads to: the dice, their place on the bar and the outcome are
 * seen before what the roll did, and before anyone is asked to answer it. What a
 * Spell does as it is rolled is a step before that, so it is seen to come
 * whatever the dice say.
 */
export function playback(
  game: Game,
  from: number,
): { steps: PlayedStep[]; lastResult: LastResult | null } {
  const { log, pending } = game.state;
  const rolls = game.updates.flatMap(({ event, state }, i): PlayedStep[] => {
    if (event.type !== "rolled") return [];
    const before = game.updates[i - 1];
    const events = game.updates.slice(0, i).map((u) => u.event);
    const ahead = { ...event.test, dice: null };
    return [
      ...(before ? [{ state: before.state, events, ahead }] : []),
      { state, events: [event] },
    ];
  });
  const played = moments(game)
    .filter((moment) => isNews(moment, moment.state.log.length === log.length ? pending : null))
    .map(({ state, events }): PlayedStep => ({ state, events }));
  // The dice are thrown at a player's press, so the roll comes before everything else the command did.
  const steps = [...rolls, ...played];
  const shown = steps.at(-1)?.state.log.length ?? from;
  return { steps, lastResult: resultIn(log.slice(shown)) };
}

/**
 * Whether the screen shows a moment, or passes over it: what a player chose to
 * do and saw happen, a hand that was kept, a room that only turned over, the
 * end of a player phase in which nothing happened.
 * `next` is the prompt the moment led straight to, if it did.
 */
function isNews({ kind, events }: Moment, next: GameState["pending"]): boolean {
  switch (kind) {
    case "reveal":
      // A room turning over is expected; what its On Reveal then did is not. It is
      // logged between `revealed` and `revealResolved`, which ends the moment.
      return events.at(-2)?.type !== "revealed";
    case "test": {
      // Not on the tester's own turn: the result stays beside the turn as it
      // goes on, and whatever they do next, they have seen it.
      const tester = resultIn(events)?.test.rogue;
      return next?.kind !== "action" || next.players[0] !== tester;
    }
    case "round":
      // The end of the player phase is a step only when something happens in it.
      if (events.every((e) => e.type === "phase" && e.phase === "endOfPlayerPhase")) return false;
      return !events.some((e) => e.type === "handReplaced" && e.count === 0);
  }
}

/** What a step is, for how the "now" box words it. */
export type StepKind =
  | "ahead"
  | "roll"
  | "result"
  | "encounter"
  | "enemyAttacked"
  | "enemyMoved"
  | "alarm"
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
  if (has(events, "handReplaced")) return "handReplaced";
  // First of what can happen in a move: a reveal can bring enemies in, or move them.
  if (has(events, "revealed")) return "reveal";
  if (has(events, "testResolved")) return "result";
  if (has(events, "encounterResolved")) return "encounter";
  if (has(events, "enemyAttacked")) return "enemyAttacked";
  if (has(events, "enemyMoved")) return "enemyMoved";
  if (has(events, "alarm")) return "alarm";
  if (has(events, "roundStarted")) return "refresh";
  if (events.some((e) => e.type === "phase" && e.phase === "endOfPlayerPhase")) return "phaseEnd";
  const step = events.findLast((e) => e.type === "threatStep");
  if (step?.type === "threatStep" && step.step === "move") return "noMove";
  if (step?.type === "threatStep" && step.step === "attack") return "noAttack";
  return "other";
}

/**
 * Whether an event tells a watching player nothing they need to take in: the
 * round and its turns moving on, what Refresh gives every rogue every round, and what only
 * goes with something else in the step (actions paid, an On Reveal finished, a
 * room losing the ability whose test was just failed, an objective settled by a
 * death, an escape or an enemy defeated), and the dice, whose step is their
 * own motion: what came of them is told next. Anything else (an enemy
 * moving, attacking or appearing, an encounter card, a test's outcome, damage,
 * locks, an Alarm threshold) is news.
 */
function quiet(e: GameEvent): boolean {
  switch (e.type) {
    case "phase":
    case "threatStep":
    case "roundStarted":
    case "turnStarted":
    case "turnHeld":
    case "turnTaken":
    case "alarm":
    case "unhidden":
    case "shuffled":
    case "readied":
    case "roundTestBonus":
    case "freeMove":
    case "roomReleased":
    case "actionsSpent":
    case "owed":
    case "owedDue":
    case "revealResolved":
    case "abilityLost":
    case "objectiveSettled":
    case "rolled":
      return true;
    case "gear":
      return e.amount > 0;
    case "cardMoved":
      // A draw, and the encounter deck being refilled from its discard pile.
      return (
        (e.from.kind === "deck" && e.to.kind === "hand") ||
        (e.from.kind === "encounterDiscard" && e.to.kind === "encounterDeck")
      );
    default:
      return false;
  }
}

/**
 * Whether a step is one this player is shown, holding `seats`. A rogue's new
 * opening hand is a step only for whoever holds that rogue: it is their hand
 * that changed. Everyone else reads it from that rogue's frame and the log,
 * and goes on choosing their own.
 */
export function stepIsFor(events: readonly GameEvent[], seats: readonly string[]): boolean {
  const replaced = events.find((e) => e.type === "handReplaced");
  return replaced?.type !== "handReplaced" || seats.includes(replaced.rogue);
}

/** Whether a step holds until the player acknowledges it. */
export function stepHolds(events: readonly GameEvent[]): boolean {
  return !events.every(quiet);
}

/**
 * How long a step that doesn't hold stays on screen once its motion has
 * played, in milliseconds as designed: long enough to see which phase the
 * round is at and read what it did, or why it did nothing, unhurried.
 */
export function stepTime(events: readonly GameEvent[]): number {
  switch (stepKind(events)) {
    // The dice, the bar and the outcome are its motion: once they have played, it goes on.
    case "roll":
      return 0;
    case "refresh":
      return 1600;
    case "alarm":
      return 1800;
    default:
      return 2000;
  }
}

/** How long what comes ahead of a roll stays once its motion has played, as designed: a beat, then the dice. */
const AHEAD_MS = 700;
/** How long the enemies' move stays when something held any of them back, as designed: long enough to read what. */
const HELD_BACK_MS = 3200;

/** Whether a step holds, and how long it stays if it doesn't. */
export function stepPace({ state, events, ahead }: PlayedStep): Pick<StepShown, "hold" | "ms"> {
  // The player chose it, and its roll comes next.
  if (ahead) return { hold: false, ms: AHEAD_MS };
  const ms = heldEnemies(state, events).length > 0 ? HELD_BACK_MS : stepTime(events);
  return { hold: stepHolds(events), ms };
}

/** The room where a step happened, if it happened in one: the room revealed, a roll's room, where an enemy moved to or attacked, where an encounter landed, where a card attached to a room took effect. */
export function stepCell(state: GameState, events: readonly GameEvent[]): CellId | null {
  const revealed = events.find((e) => e.type === "revealed");
  if (revealed?.type === "revealed") return revealed.cell;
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
    if (e.type === "encounterResolved") return where(e.rogue);
  }
  return null;
}
