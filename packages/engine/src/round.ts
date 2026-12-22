/**
 * Where a round stands, for a UI that lays the round out as steps: Refresh
 * (in round 1, the opening hands), each rogue's turn (`turnState` and
 * `nextRogue` in `preview.ts`), the end of the player phase, and the threat phase with its own steps. Lives in the engine so
 * the client never works out the order of play.
 */
import { visibleRogues } from "./engine/enemies.ts";
import type { GameState, ThreatStep } from "./types.ts";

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
