/**
 * The shape of a game: rounds of refresh, player turns, the end of the player
 * phase and the threat phase, until it ends. Round 1 has no refresh: it begins
 * with the opening hands.
 */
import { getLocationDef } from "../content/registry.ts";
import type { GameState, Option, RogueState } from "../types.ts";
import { actionsLeftText, performTurnOption, rogueActions, turnOptions } from "./actions.ts";
import {
  discardFromPlay,
  drawCards,
  endRoundTestBonuses,
  gainGear,
  raiseAlarm,
  setFreeMove,
  unhide,
} from "./effects.ts";
import { enemiesMoveAndAttack } from "./enemies.ts";
import { releaseRooms } from "./leaving.ts";
import { missionScore } from "./objectives.ts";
import { openingHands } from "./openingHands.ts";
import { resolvingEffect } from "./play.ts";
import type { Gen } from "./prompt.ts";
import {
  activeRogues,
  burdensOn,
  dangerDefOf,
  getLocation,
  getRogue,
  isOver,
  log,
  nextRogue,
  playerDefOf,
  rogueDef,
  rollFavours,
  visibleSide,
} from "./state.ts";
import { drawThreat, threatsEach } from "./threats.ts";
import { moveCard, THREAT_DISCARD } from "./zones.ts";

export function* runGame(state: GameState): Gen {
  while (!isOver(state)) yield* playRound(state);
  finish(state);
}

function* playRound(state: GameState): Gen {
  state.round++;
  for (const rogue of state.rogues) rogue.turn = "waiting";
  for (const enemy of state.enemies) enemy.favours = rollFavours(state);
  log(state, { type: "roundStarted", round: state.round });

  // Refresh; in round 1, the opening hands in its place
  const opening = state.round === 1;
  setPhase(state, opening ? "openingHands" : "refresh");
  if (opening) yield* openingHands(state);
  endRoundTestBonuses(state);
  releaseRooms(state);
  for (const rogue of activeRogues(state)) {
    unhide(state, rogue);
    rogue.eventsPlayedThisRound = 0;
    rogue.usedThisRound = [];
  }
  if (!opening) {
    for (const rogue of activeRogues(state)) {
      const here = rogue.location === null ? null : visibleSide(getLocation(state, rogue.location));
      if (!here?.noRefreshDraw) yield* drawCards(state, rogue, 1);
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
      if (!attachment?.endOfPlayerPhase) continue;
      const outcome = yield* attachment.endOfPlayerPhase(state, uid, location.cell);
      if (outcome === "discard") {
        moveCard(state, uid, THREAT_DISCARD, { kind: "attached", cell: location.cell });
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
  if (isOver(state)) return;
  log(state, { type: "threatStep", step: "threats" });
  const each = threatsEach(state);
  for (const rogue of state.rogues) {
    for (let i = 0; i < each && rogue.status === "active"; i++) {
      yield* drawThreat(state, rogue);
    }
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
  const { any, event } = rogueActions(rogue);
  rogue.actionsLeft = any.each;
  rogue.eventActionsLeft = event?.each ?? 0;
  rogue.movedThisTurn = false;
  rogue.turn = nextRogue(state) === null ? "acting" : "offered";
  log(state, { type: "turnStarted", rogue: rogue.id });

  while (rogue.status === "active") {
    const answer = yield {
      kind: "action",
      players: [rogue.id],
      message: `${rogueDef(rogue).name}: ${actionsLeftText(rogue)}`,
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
    spendActions(state, rogue, answer);
    yield* performTurnOption(state, rogue, answer);
  }

  if (rogue.status === "active") yield* endOfTurn(state, rogue);
  setFreeMove(state, rogue, false);
  rogue.turn = "done";
}

/**
 * What happens at the end of a turn that was taken: the rule of each danger in
 * front of the rogue, then what the cards played in it still have to do, then
 * the room's own rule. A danger that lasts for the turn goes when all of that is
 * done.
 */
function* endOfTurn(state: GameState, rogue: RogueState): Gen {
  for (const { uid, does } of burdensOn(state, rogue)) {
    if (does.endOfTurn && rogue.status === "active") {
      yield* does.endOfTurn({ state, rogue, uid });
    }
  }
  while (rogue.status === "active") {
    const uid = rogue.owed.shift();
    if (uid === undefined) break;
    log(state, { type: "owedDue", rogue: rogue.id, card: uid });
    const due = playerDefOf(state, uid).action?.endOfTurn;
    if (!due) throw new Error(`Card ${uid} has nothing to do at the end of a turn`);
    yield* resolvingEffect(state, { kind: "card", card: uid }, due.resolve({ state, rogue, uid }));
  }
  const cell = rogue.location;
  const room = cell === null ? null : getLocationDef(getLocation(state, cell).front);
  if (rogue.status === "active" && cell !== null && room?.endOfTurn) {
    yield* resolvingEffect(
      state,
      { kind: "location", cell },
      room.endOfTurn({ state, rogue, cell }),
    );
  }
  for (const { uid, does } of burdensOn(state, rogue)) {
    if (does.untilTurnEnds && rogue.status === "active") discardFromPlay(state, rogue, uid);
  }
}

function spendActions(state: GameState, rogue: RogueState, option: Option): void {
  const amount = option.actionCost ?? 0;
  if (amount === 0) return;
  if (option.eventAction) {
    rogue.eventActionsLeft -= amount;
    log(state, { type: "actionsSpent", rogue: rogue.id, amount, eventOnly: true });
    return;
  }
  rogue.actionsLeft -= amount;
  log(state, { type: "actionsSpent", rogue: rogue.id, amount });
}

function setPhase(state: GameState, phase: GameState["phase"]): void {
  state.phase = phase;
  log(state, { type: "phase", phase });
}

function finish(state: GameState): void {
  state.activeRogue = null;
  setPhase(state, "over");
  state.result = {
    escaped: state.rogues.filter((r) => r.status === "escaped").map((r) => r.id),
    dead: state.rogues.filter((r) => r.status === "dead").map((r) => r.id),
    ...missionScore(state),
  };
  log(state, { type: "gameOver", result: state.result });
}
