/**
 * The scenario's objectives as the game stands. The one definition of each is
 * the scenario's (`ScenarioDef.objectives`): what a player reads during play,
 * the events that say one was settled and the result at the end all come from
 * it, so they can't disagree.
 */
import { getScenario } from "../content/registry.ts";
import type { GameState, MissionScore } from "../types.ts";
import { log } from "./state.ts";

/** Each objective, in the scenario's order, where it stands now, and the XP secured so far. */
export function missionScore(state: GameState): MissionScore {
  const objectives = getScenario(state.scenario).objectives.map(({ check, ...objective }) => ({
    ...objective,
    ...check(state),
  }));
  const done = objectives.filter((o) => o.standing === "done");
  return {
    objectives,
    foundXp: state.bonusXp,
    xp: done.reduce((sum, o) => sum + o.xp, state.bonusXp),
  };
}

/**
 * Makes a change that can settle an objective (a death, an escape, an enemy
 * leaving play), which logs its own events, then logs each objective it settled.
 */
export function settlingObjectives(state: GameState, change: () => void): void {
  const before = missionScore(state).objectives;
  change();
  missionScore(state).objectives.forEach(({ id, standing }, i) => {
    if (standing === "open" || standing === before[i]?.standing) return;
    log(state, { type: "objectiveSettled", objective: id, standing });
  });
}
