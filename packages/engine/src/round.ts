/**
 * Where a round stands, for a UI that lays the round out as steps: Refresh
 * (in round 1, the opening hands), each rogue's turn (`turnState` and
 * `nextRogue` in `preview.ts`), the end of the player phase, and the threat phase with its own steps. Lives in the engine so
 * the client never works out the order of play.
 */
import { getScenario } from "./content/registry.ts";
import { planMove, visibleRogues } from "./engine/enemies.ts";
import { activeRogues, dangerDefOf } from "./engine/state.ts";
import { enemyMove } from "./sight.ts";
import type { EnemyState, GameState, ThreatStep } from "./types.ts";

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

/**
 * The enemies on the map in one line, for the threat phase's step: how many
 * there are, and how many stand with a rogue they can see. Those stay where
 * they are and attack; the rest move first.
 */
export function threatSummary(state: GameState): string {
  const total = state.enemies.length;
  if (total === 0) return "No enemies";
  const attacking = state.enemies.filter((enemy) =>
    visibleRogues(state).some((r) => r.location === enemy.location),
  ).length;
  const count = `${total} ${total === 1 ? "enemy" : "enemies"}`;
  return attacking === 0 ? count : `${count}, ${attacking} will attack`;
}

/** What a step of the round still has to do as things stand, or why it has nothing to. */
export interface StepOutlook {
  /** How many things it will do: enemies moving, enemies attacking, cards. None: it passes with nothing. */
  count: number;
  /** In two to four words: "1 will move", "No one in reach". */
  short: string;
  /** In a sentence. */
  text: string;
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
          ? "1 enemy will have a rogue it sees in its room."
          : `${count} enemies will have a rogue they see in their rooms.`,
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
 * Where the rules pick at random, only what is certain is counted.
 */
export function roundOutlook(state: GameState): Record<"phaseEnd" | ThreatStep, StepOutlook> {
  const attached = state.locations.flatMap((l) =>
    l.attachments.map((uid) => dangerDefOf(state, uid)).filter((def) => def.attachment),
  );
  const names = [...new Set(attached.map((def) => def.name))].join(", ");
  const level = state.alarm + 1;
  const threshold = getScenario(state.scenario).alarmThresholds.find((t) => t.level === level);
  const cards = activeRogues(state).length;
  return {
    phaseEnd: {
      count: attached.length,
      short: attached.length > 0 ? names : "Nothing to resolve",
      text:
        attached.length > 0
          ? `${names} resolves before the threat phase.`
          : "No card on the map takes effect now.",
    },
    move: moveOutlook(state),
    attack: attackOutlook(state),
    alarm: {
      count: 1,
      short: `Rises to ${level}`,
      text: threshold?.text ? `It reaches ${level}: ${threshold.text}` : `It rises to ${level}.`,
    },
    encounters: {
      count: cards,
      short: `${cards} card${cards === 1 ? "" : "s"}`,
      text: `Each rogue draws a card: ${cards} in all.`,
    },
  };
}
