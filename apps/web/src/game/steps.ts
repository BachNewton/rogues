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
 * The engine says where each step ends (its beats) and what happened in it
 * (the events it logged); this only sorts those events into the two kinds.
 */
import type { CellId, GameEvent, GameState } from "@rogues/engine";

/** A step of the rules' own that the screen is showing: what happened between two beats. */
export interface StepShown {
  /** Counts the steps shown, so each one's presentation starts afresh. */
  n: number;
  /** What the engine logged in it. */
  events: GameEvent[];
  /** It waits for the player; otherwise it passes after `ms`. */
  hold: boolean;
  ms: number;
}

/**
 * How long after the screen catches up with the game a press of the control
 * that moves on is still taken as meant for the last step, in milliseconds: a
 * player running through steps must not answer the prompt that follows them by
 * pressing once too often.
 */
export const PLAYBACK_GUARD_MS = 350;

/** What a step is, for how the "now" box words it. */
export type StepKind =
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

export function stepKind(events: readonly GameEvent[]): StepKind {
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
 * round moving on, and what Refresh gives every rogue every round. Anything
 * else (an enemy moving, attacking or appearing, an encounter card, a test's
 * outcome, damage, locks, an Alarm threshold) is news.
 */
function quiet(e: GameEvent): boolean {
  switch (e.type) {
    case "phase":
    case "threatStep":
    case "roundStarted":
    case "turnStarted":
    case "alarm":
    case "unhidden":
    case "shuffled":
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

/** How long a step that doesn't hold stays on screen, in milliseconds: long enough to see the round pass through it. */
export function stepTime(events: readonly GameEvent[]): number {
  switch (stepKind(events)) {
    case "refresh":
      return 1100;
    case "alarm":
      return 900;
    default:
      return 450;
  }
}

/** The room where a step happened, if it happened in one: the room revealed, where an enemy moved to or attacked, where an encounter landed. */
export function stepCell(state: GameState, events: readonly GameEvent[]): CellId | null {
  const revealed = events.find((e) => e.type === "revealed");
  if (revealed?.type === "revealed") return revealed.cell;
  const where = (rogue: string) => state.rogues.find((r) => r.id === rogue)?.location ?? null;
  for (const e of events.toReversed()) {
    if (e.type === "enemyMoved") return e.to;
    if (e.type === "cardMoved" && e.to.kind === "enemies") return e.to.cell;
    if (e.type === "cardMoved" && e.to.kind === "attached") return e.to.cell;
    if (e.type === "locks") return e.cell;
    if (e.type === "enemyAttacked") {
      return state.enemies.find((x) => x.uid === e.enemy)?.location ?? where(e.rogue);
    }
    if (e.type === "testResolved") return e.test.cell;
    if (e.type === "encounterResolved") return where(e.rogue);
  }
  return null;
}
