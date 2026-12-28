/**
 * The one place that decides which rogue is on screen, and that a hand-over is
 * happening: the band was showing one rogue's piles, hand and cards in play,
 * and is about to show another's. That happens to a player who holds several rogues
 * (one's turn ends and the next one's begins, a window asks the other, they
 * bring another up) and to one who is watching. It is never silent: the
 * hand-over is put in the UI store, and `view/HandOver.tsx` presents it.
 */
import type { GameState, RogueId } from "@rogues/engine";
import { viewedRogue } from "../game/describe.ts";
import { useGame } from "../game/store.ts";
import { useOnline } from "../net/online.ts";
import { type HandOver, useUi } from "./store.ts";

function reason(state: GameState, to: RogueId, picked: RogueId | null): HandOver["why"] {
  if (picked === to) return "shown";
  const prompt = state.pending;
  if (prompt && prompt.kind !== "action") return prompt.players.includes(to) ? "asked" : "shown";
  return state.activeRogue === to ? "turn" : "shown";
}

function settle(): void {
  const { state, seats, source } = useGame.getState();
  const ui = useUi.getState();
  if (source === "none") {
    if (ui.shownRogue !== null || ui.handOver !== null) {
      useUi.setState({ shownRogue: null, handOver: null });
    }
    return;
  }
  // A room's game hasn't arrived yet: whoever it shows first is no hand-over.
  if (source === "room" && ui.shownRogue === null && useOnline.getState().connection !== "online") {
    return;
  }
  const viewer = { held: seats, picked: ui.viewRogue, last: ui.shownRogue };
  const to = viewedRogue(state, viewer)?.id ?? null;
  const from = ui.shownRogue;
  if (to === from) return;
  useUi.setState({
    shownRogue: to,
    // A pile's list is of the rogue who was on screen, and so is what was picked up.
    pileOpen: null,
    taken: null,
    handOver:
      from && to
        ? { from, to, why: reason(state, to, ui.viewRogue), n: (ui.handOver?.n ?? 0) + 1 }
        : null,
  });
}

useGame.subscribe(settle);
useOnline.subscribe((now, before) => {
  if (now.connection !== before.connection) settle();
});
useUi.subscribe((now, before) => {
  if (now.viewRogue !== before.viewRogue) settle();
});
