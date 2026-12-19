/** The options in whatever menu or prompt is open, in the order they're shown. */
import type { GameState, Option, Prompt } from "@rogues/engine";
import { cardOptions, cellOptions } from "../game/options.ts";
import type { Menu } from "./store.ts";

/** A window or choice prompt's options grouped by player, each player's Pass last. */
export function promptOptions(prompt: Prompt): Option[] {
  return prompt.players.flatMap((player) => {
    const mine = prompt.options.filter((o) => o.player === player);
    return [...mine.filter((o) => o.kind !== "pass"), ...mine.filter((o) => o.kind === "pass")];
  });
}

export function isModal(state: GameState): boolean {
  return state.pending !== null && state.pending.kind !== "action";
}

export function openOptions(state: GameState, menu: Menu): Option[] {
  const prompt = state.pending;
  if (prompt && prompt.kind !== "action") return promptOptions(prompt);
  if (menu?.kind === "cell") return cellOptions(state, prompt, menu.cell);
  if (menu?.kind === "card") return cardOptions(prompt, menu.uid);
  return [];
}
