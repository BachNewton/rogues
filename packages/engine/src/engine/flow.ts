/**
 * The shape of a game: rounds of refresh, player turns, the end of the player
 * phase and the threat phase, until it ends. Round 1 has no refresh: it begins
 * with the opening hands.
 */
import { getScenario } from "../content/registry.ts";
import type { GameState, RogueState } from "../types.ts";
import { performTurnOption, turnOptions } from "./actions.ts";
import { drawCards, gainGear, raiseAlarm, unhide } from "./effects.ts";
import { drawEncounter } from "./encounters.ts";
import { enemiesMoveAndAttack } from "./enemies.ts";
import { openingHands } from "./openingHands.ts";
import type { Gen } from "./prompt.ts";
import {
  activeRogues,
  beat,
  dangerDefOf,
  defOf,
  isOver,
  log,
  resultBeat,
  rogueDef,
} from "./state.ts";
import { ENCOUNTER_DISCARD, moveCard } from "./zones.ts";

export function* runGame(state: GameState): Gen {
  while (!isOver(state)) yield* playRound(state);
  finish(state);
}

function* playRound(state: GameState): Gen {
  // Where the step being played began in the log, for its beat.
  let from = state.log.length;
  state.round++;
  log(state, { type: "roundStarted", round: state.round });

  // Refresh; in round 1, the opening hands in its place
  const opening = state.round === 1;
  setPhase(state, opening ? "openingHands" : "refresh");
  if (opening) yield* openingHands(state);
  state.roundTestBonus = 0;
  for (const rogue of activeRogues(state)) {
    unhide(state, rogue);
    rogue.eventsPlayedThisRound = 0;
    rogue.usedThisRound = [];
  }
  if (!opening) {
    for (const rogue of activeRogues(state)) {
      yield* drawCards(state, rogue, 1);
      if (rogue.status !== "active") continue;
      gainGear(state, rogue, 1);
      for (const item of rogue.inPlay) item.exhausted = false;
    }
    if (isOver(state)) return;
    beat(state, from);
  }

  // Player turns, in seat order
  setPhase(state, "turns");
  for (const rogue of state.rogues) {
    if (rogue.status === "active") yield* playTurn(state, rogue);
    if (isOver(state)) return;
  }
  state.activeRogue = null;

  // End of the player phase: attachments resolve
  from = state.log.length;
  setPhase(state, "endOfPlayerPhase");
  for (const location of state.locations) {
    for (const uid of [...location.attachments]) {
      const attachment = dangerDefOf(state, uid).attachment;
      if (!attachment) continue;
      const outcome = yield* attachment.endOfPlayerPhase(state, uid, location.cell);
      if (outcome === "discard") {
        moveCard(state, uid, ENCOUNTER_DISCARD, { kind: "attached", cell: location.cell });
      }
      if (isOver(state)) return;
    }
  }
  beat(state, from);

  // Threat phase
  from = state.log.length;
  setPhase(state, "threat");
  yield* enemiesMoveAndAttack(state, from);
  if (isOver(state)) return;
  from = state.log.length;
  log(state, { type: "threatStep", step: "alarm" });
  yield* raiseAlarm(state, 1);
  beat(state, from);
  from = state.log.length;
  log(state, { type: "threatStep", step: "encounters" });
  for (const rogue of state.rogues) {
    if (rogue.status === "active") yield* drawEncounter(state, rogue, from);
    if (isOver(state)) return;
    from = state.log.length;
  }
}

/** A rogue's turn. It is theirs to end: with nothing left to do, it waits for them to. */
function* playTurn(state: GameState, rogue: RogueState): Gen {
  state.activeRogue = rogue.id;
  log(state, { type: "turnStarted", rogue: rogue.id });
  rogue.actionsLeft = 4;
  rogue.movedThisTurn = false;

  while (rogue.status === "active") {
    const answer = yield {
      kind: "action",
      players: [rogue.id],
      message: `${rogueDef(rogue).name}: ${rogue.actionsLeft} action${rogue.actionsLeft === 1 ? "" : "s"} left`,
      options: turnOptions(state, rogue),
    };
    if (answer.kind === "refresh") continue;
    if (answer.kind === "endTurn") break;
    rogue.actionsLeft -= answer.actionCost ?? 0;
    yield* performTurnOption(state, rogue, answer);
  }
  // A roll that killed the rogue ended the turn with nobody asked.
  resultBeat(state);

  if (rogue.status !== "active") return;
  for (const card of [...rogue.inPlay]) {
    const def = defOf(state, card.uid);
    if (def.category === "danger" && def.injury?.endOfTurn) {
      yield* def.injury.endOfTurn({ state, rogue, uid: card.uid });
      resultBeat(state);
    }
  }
}

function setPhase(state: GameState, phase: GameState["phase"]): void {
  state.phase = phase;
  log(state, { type: "phase", phase });
}

function finish(state: GameState): void {
  state.activeRogue = null;
  const objectives = getScenario(state.scenario).objectives(state);
  if (state.bonusXp > 0) {
    objectives.push({
      id: "bonus",
      label: "XP found during the mission",
      xp: state.bonusXp,
      achieved: true,
    });
  }
  state.result = {
    escaped: state.rogues.filter((r) => r.status === "escaped").map((r) => r.id),
    dead: state.rogues.filter((r) => r.status === "dead").map((r) => r.id),
    objectives,
    xp: objectives.filter((o) => o.achieved).reduce((sum, o) => sum + o.xp, 0),
  };
  setPhase(state, "over");
  log(state, { type: "gameOver", result: state.result });
}
