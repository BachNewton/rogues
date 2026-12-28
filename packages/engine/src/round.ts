/**
 * Where a round stands, for a UI that lays the round out as steps: Refresh
 * (in round 1, the opening hands), each rogue's turn (`turnState` and
 * `nextRogue` in `preview.ts`), the end of the player phase, and the threat phase with its own steps. Lives in the engine so
 * the client never works out the order of play.
 */
import { keeperName } from "./content/explain.ts";
import { planMove, visibleRogues } from "./engine/enemies.ts";
import { activeRogues, dangerDefOf } from "./engine/state.ts";
import { enemyMove } from "./sight.ts";
import type { EnemyState, GameState, RogueId, ThreatStep } from "./types.ts";
import { listed } from "./why.ts";

/** A step of the round: finished, happening now, or still to come. */
export type StepStatus = "done" | "now" | "next";

export interface RoundProgress {
  round: number;
  /** The round's first step: Refresh, or in round 1 the opening hands (`opening`). */
  refresh: StepStatus;
  /** Whether this round begins with the opening hands, not a Refresh: round 1. */
  opening: boolean;
  /** The end of the player phase, once every rogue has had a turn. */
  phaseEnd: StepStatus;
  threat: StepStatus;
  /** The threat phase's steps, in the order they happen. */
  threatSteps: { id: ThreatStep; label: string; status: StepStatus }[];
}

/** The round's steps in order, and the phases each one is. */
const PHASES: GameState["phase"][][] = [
  ["refresh", "openingHands"],
  ["turns"],
  ["endOfPlayerPhase"],
  ["threat"],
];

const THREAT_STEPS: { id: ThreatStep; label: string }[] = [
  { id: "move", label: "Move" },
  { id: "attack", label: "Attack" },
  { id: "alarm", label: "Alarm" },
  { id: "encounters", label: "Encounters" },
];

function status(at: number, now: number): StepStatus {
  return at < now ? "done" : at === now ? "now" : "next";
}

/**
 * The rogue who goes first of those still in the game: they take a round's
 * first turn, and draw its first encounter. Null with none left.
 */
export function firstRogue(state: GameState): RogueId | null {
  return activeRogues(state)[0]?.id ?? null;
}

/** The threat phase's step being played, from the log; null outside the threat phase. */
function threatStepNow(state: GameState): ThreatStep | null {
  if (state.phase !== "threat") return null;
  for (let i = state.log.length - 1; i >= 0; i--) {
    const e = state.log[i];
    if (e?.type === "threatStep") return e.step;
    if (e?.type === "phase") break;
  }
  return null;
}

/** Where the round stands. A game that is over has every step done. */
export function roundProgress(state: GameState): RoundProgress {
  const now =
    state.phase === "over"
      ? PHASES.length
      : PHASES.findIndex((phases) => phases.includes(state.phase));
  const threat = status(3, now);
  const step = threatStepNow(state);
  const stepNow = step === null ? -1 : THREAT_STEPS.findIndex((s) => s.id === step);
  return {
    round: state.round,
    refresh: status(0, now),
    opening: state.round <= 1,
    phaseEnd: status(2, now),
    threat,
    threatSteps: THREAT_STEPS.map((s, i) => ({
      ...s,
      status: threat === "now" ? status(i, stepNow) : threat,
    })),
  };
}

/** The parts of a round, in the order they come; the opening hands stand in Refresh's place in round 1. */
export type RoundPhase = "openingHands" | "refresh" | "turns" | "phaseEnd" | ThreatStep;

/** What each part of a round is, for a player who asks. */
export const PHASE_RULES: Record<RoundPhase, string> = {
  openingHands: "Each rogue may replace cards of their first hand.",
  refresh: "Each rogue draws a card, gains 1 gear and readies their exhausted items.",
  turns: "Each rogue takes one turn, of up to four actions.",
  phaseEnd: "Cards on the map that act once every turn is done take effect.",
  move: "Each enemy goes to a rogue it sees, unless one is already in its room.",
  attack: "Each enemy attacks every rogue in its room who isn't hidden.",
  alarm: "The Alarm rises by 1. A marked level sets something off.",
  encounters: "Each rogue draws an encounter card.",
};

/** What a step of the round still has to do as things stand, or why it has nothing to. */
export interface StepOutlook {
  /** How many things it will do: enemies moving, enemies attacking, cards. None: it passes with nothing. */
  count: number;
  /** In two to four words: "1 will move", "No one in reach". */
  short: string;
  /** In a sentence. */
  text: string;
}

/** An attached card acts on the rogues in its room, so with none there it does nothing. */
function phaseEndOutlook(state: GameState): StepOutlook {
  const attached = state.locations.flatMap((l) =>
    l.attachments
      .map((uid) => dangerDefOf(state, uid))
      .filter((def) => def.attachment)
      .map((def) => ({
        name: def.name,
        acts: activeRogues(state).some((r) => r.location === l.cell),
      })),
  );
  if (attached.length === 0) {
    return { count: 0, short: "Nothing to resolve", text: "No card on the map acts then." };
  }
  const acting = attached.filter((a) => a.acts);
  const names = [...new Set((acting.length > 0 ? acting : attached).map((a) => a.name))].join(", ");
  return acting.length > 0
    ? { count: acting.length, short: names, text: `${names} has a rogue in its room.` }
    : { count: 0, short: "No one there", text: `${names} has no rogue in its room.` };
}

/** The enemies the threat step being played has already dealt with. */
function handled(state: GameState, step: "move" | "attack"): Set<number> {
  if (threatStepNow(state) !== step) return new Set();
  const from = state.log.findLastIndex((e) => e.type === "threatStep");
  return new Set(
    state.log
      .slice(from)
      .flatMap((e) => (e.type === "enemyMoved" || e.type === "enemyAttacked" ? [e.enemy] : [])),
  );
}

/** Whether an enemy is with a rogue it sees once enemies have moved: in its room now, or in every room it may move to. */
function willAttack(state: GameState, enemy: EnemyState): boolean {
  const move = enemyMove(state, enemy.uid);
  if (!move.moves) return move.why === "attacks";
  const seen = visibleRogues(state);
  return move.rooms.every((cell) => seen.some((r) => r.location === cell));
}

function moveOutlook(state: GameState): StepOutlook {
  if (state.enemies.length === 0) {
    return { count: 0, short: "No enemies", text: "There are no enemies on the map." };
  }
  const done = handled(state, "move");
  const plans = state.enemies.filter((e) => !done.has(e.uid)).map((e) => planMove(state, e));
  const count = plans.filter((p) => p.kind !== "stays").length;
  if (count > 0) {
    return {
      count,
      short: `${count} will move`,
      text: `${count === 1 ? "1 enemy has" : `${count} enemies have`} a rogue to go to.`,
    };
  }
  const why = (reason: string) => plans.every((p) => p.kind === "stays" && p.why === reason);
  if (why("attacks")) {
    return { count, short: "All stay to attack", text: "Every enemy has a rogue in its own room." };
  }
  if (why("noRogue")) {
    return { count, short: "No one in reach", text: "No enemy sees a rogue to go to." };
  }
  const keepers = plans.flatMap((p) =>
    p.kind === "stays" && (p.why === "kept" || p.why === "keptOut") ? [p.keeper] : [],
  );
  if (keepers.length > 0 && keepers.length === plans.length) {
    const names = [...new Set(keepers.map((k) => keeperName(state, k)))];
    const hidden = keepers.filter((k) => k.by === "rogue").length;
    const until =
      hidden === 0 ? " until the round ends" : hidden === keepers.length ? " while hidden" : "";
    return {
      count,
      short: "None can move",
      text: `${listed(names)} ${names.length === 1 ? "keeps" : "keep"} every enemy where it is${until}.`,
    };
  }
  return { count, short: "None can move", text: "No enemy can move, or has a rogue to go to." };
}

function attackOutlook(state: GameState): StepOutlook {
  if (state.enemies.length === 0) {
    return { count: 0, short: "No enemies", text: "There are no enemies on the map." };
  }
  const done = handled(state, "attack");
  // Once enemies have moved, only one already with a rogue can attack.
  const moved = threatStepNow(state) === "attack";
  const count = state.enemies.filter((e) =>
    done.has(e.uid)
      ? false
      : moved
        ? visibleRogues(state).some((r) => r.location === e.location)
        : willAttack(state, e),
  ).length;
  if (count > 0) {
    return {
      count,
      short: `${count} will attack`,
      text:
        count === 1
          ? "1 enemy will be in a room with a rogue it sees."
          : `${count} enemies will be in a room with a rogue they see.`,
    };
  }
  const beside = state.enemies.some((e) =>
    activeRogues(state).some((r) => r.location === e.location),
  );
  return beside
    ? { count, short: "No one they see", text: "The rogues in enemies' rooms are hidden." }
    : { count, short: "No one beside them", text: "No enemy is in a room with a rogue." };
}

/**
 * What the round's coming steps will do as things stand, and when that is
 * nothing, why: for a UI to say what to expect, and to say why a step passed.
 * It only reads the state. A step being played counts only what it has left.
 * Where the rules pick at random, only what is certain is counted, and what an
 * Alarm threshold does is never told before the Alarm reaches it.
 */
export function roundOutlook(state: GameState): Record<"phaseEnd" | ThreatStep, StepOutlook> {
  const level = state.alarm + 1;
  const cards = activeRogues(state).length;
  return {
    phaseEnd: phaseEndOutlook(state),
    move: moveOutlook(state),
    attack: attackOutlook(state),
    alarm: {
      count: 1,
      short: `Rises to ${level}`,
      text: `It rises to ${level}.`,
    },
    encounters: {
      count: cards,
      short: `${cards} card${cards === 1 ? "" : "s"}`,
      text: `Each rogue draws a card: ${cards} in all.`,
    },
  };
}
