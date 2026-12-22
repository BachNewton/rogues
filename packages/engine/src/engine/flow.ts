/**
 * The shape of a game: rounds of refresh, player turns, the end of the player
 * phase and the threat phase, until it ends. Round 1 has no refresh: it begins
 * with the opening hands.
 */
import { getScenario } from "../content/registry.ts";
import type { GameState, RogueState } from "../types.ts";
import { performTurnOption, turnOptions } from "./actions.ts";
import { drawCards, gainGear, raiseAlarm, setRoundTestBonus, unhide } from "./effects.ts";
import { drawEncounter } from "./encounters.ts";
import { enemiesMoveAndAttack } from "./enemies.ts";
import { openingHands } from "./openingHands.ts";
import type { Gen } from "./prompt.ts";
import {
  activeRogues,
  dangerDefOf,
  defOf,
  getRogue,
  isOver,
  log,
  nextRogue,
  rogueDef,
} from "./state.ts";
import { ENCOUNTER_DISCARD, moveCard } from "./zones.ts";

export function* runGame(state: GameState): Gen {
  while (!isOver(state)) yield* playRound(state);
  finish(state);
}

function* playRound(state: GameState): Gen {
  state.round++;
  for (const rogue of state.rogues) rogue.turn = "waiting";
  log(state, { type: "roundStarted", round: state.round });

  // Refresh; in round 1, the opening hands in its place
  const opening = state.round === 1;
  setPhase(state, opening ? "openingHands" : "refresh");
  if (opening) yield* openingHands(state);
  setRoundTestBonus(state, 0);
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
      for (const item of rogue.inPlay) {
        if (!item.exhausted) continue;
        item.exhausted = false;
        log(state, { type: "readied", rogue: rogue.id, card: item.uid });
      }
    }
    if (isOver(state)) return;
  }

  // Player turns: round the seats until every rogue has taken theirs
  setPhase(state, "turns");
  let turn = activeRogues(state)[0]?.id ?? null;
  while (turn !== null) {
    yield* offerTurn(state, getRogue(state, turn));
    if (isOver(state)) return;
    turn = nextRogue(state);
  }
  state.activeRogue = null;

  // End of the player phase: attachments resolve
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

  // Threat phase
  setPhase(state, "threat");
  yield* enemiesMoveAndAttack(state);
  if (isOver(state)) return;
  log(state, { type: "threatStep", step: "alarm" });
  yield* raiseAlarm(state, 1);
  log(state, { type: "threatStep", step: "encounters" });
  for (const rogue of state.rogues) {
    if (rogue.status === "active") yield* drawEncounter(state, rogue);
    if (isOver(state)) return;
  }
}

/**
 * The turn comes to a rogue. They may hold it, for as long as someone else is
 * still to act and they have done nothing with it; anything else they answer
 * makes it theirs to finish. It is theirs to end: with nothing left to do, it
 * waits for them to.
 */
function* offerTurn(state: GameState, rogue: RogueState): Gen {
  state.activeRogue = rogue.id;
  rogue.actionsLeft = 4;
  rogue.movedThisTurn = false;
  rogue.turn = nextRogue(state) === null ? "acting" : "offered";
  log(state, { type: "turnStarted", rogue: rogue.id });

  while (rogue.status === "active") {
    const answer = yield {
      kind: "action",
      players: [rogue.id],
      message: `${rogueDef(rogue).name}: ${rogue.actionsLeft} action${rogue.actionsLeft === 1 ? "" : "s"} left`,
      options: turnOptions(state, rogue),
    };
    if (answer.kind === "refresh") continue;
    if (answer.kind === "hold") {
      rogue.turn = "held";
      log(state, { type: "turnHeld", rogue: rogue.id });
      return;
    }
    if (rogue.turn === "offered") {
      rogue.turn = "acting";
      log(state, { type: "turnTaken", rogue: rogue.id });
    }
    if (answer.kind === "endTurn") break;
    spendActions(state, rogue, answer.actionCost ?? 0);
    yield* performTurnOption(state, rogue, answer);
  }

  if (rogue.status === "active") yield* endOfTurn(state, rogue);
  rogue.turn = "done";
}

/** What happens at the end of a turn that was taken: each injury's own rule. */
function* endOfTurn(state: GameState, rogue: RogueState): Gen {
  for (const card of [...rogue.inPlay]) {
    const def = defOf(state, card.uid);
    if (def.category === "danger" && def.injury?.endOfTurn) {
      yield* def.injury.endOfTurn({ state, rogue, uid: card.uid });
    }
  }
}

function spendActions(state: GameState, rogue: RogueState, amount: number): void {
  if (amount === 0) return;
  rogue.actionsLeft -= amount;
  log(state, { type: "actionsSpent", rogue: rogue.id, amount });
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
  setPhase(state, "over");
  state.result = {
    escaped: state.rogues.filter((r) => r.status === "escaped").map((r) => r.id),
    dead: state.rogues.filter((r) => r.status === "dead").map((r) => r.id),
    objectives,
    xp: objectives.filter((o) => o.achieved).reduce((sum, o) => sum + o.xp, 0),
  };
  log(state, { type: "gameOver", result: state.result });
}
