/**
 * Opens a pile's list when a choice is about the cards in it, and closes it
 * once that is answered. In between it is the player's: they can close it to
 * look at the map, and the pile itself opens it again. Loaded after
 * `handOver.ts` (`main.tsx`), which closes the list of a rogue leaving the
 * screen: a question that comes with another rogue still opens its own.
 */
import { useGame } from "../game/store.ts";
import { pileChoice } from "./menuModel.ts";
import { type PileName, useUi } from "./store.ts";

/** The question whose list was opened: where in the log it was asked, and its pile. */
let asked: { key: string; pile: PileName } | null = null;

function settle(): void {
  const { state } = useGame.getState();
  const choice = pileChoice(state);
  const key = choice && `${state.log.length}:${choice.rogue}:${choice.pile}`;
  if (key === (asked?.key ?? null)) return;
  const before = asked;
  asked = choice && key ? { key, pile: choice.pile } : null;
  if (choice) useUi.setState({ pileOpen: choice.pile, menu: null });
  else if (before && useUi.getState().pileOpen === before.pile) useUi.setState({ pileOpen: null });
}

useGame.subscribe(settle);
