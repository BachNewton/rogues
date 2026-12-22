/**
 * Sorting the engine's current options by what they are about, so each can be
 * offered where the player looks: a location's menu, a card's menu, or the
 * general turn controls.
 */
import type { CellId, GameState, Option, Prompt, RogueId, Uid } from "@rogues/engine";

/** Options about a map cell: moving there, picking its locks, attacking an enemy there, sneaking or a location action while standing there. */
export function cellOptions(state: GameState, prompt: Prompt | null, cell: CellId): Option[] {
  if (prompt?.kind !== "action") return [];
  const here = state.rogues.find((r) => r.id === prompt.players[0])?.location;
  return prompt.options.filter((o) => {
    if (o.kind === "attack")
      return state.enemies.some((e) => e.uid === o.enemy && e.location === cell);
    if (o.kind === "sneak") return cell === here;
    if (o.kind === "move" || o.kind === "pickLock" || o.kind === "locationAction")
      return o.cell === cell;
    return false;
  });
}

/**
 * Options about one card: playing it from hand, or using it in play.
 * Scrapping it is dropping it on the discard pile (`scrapOption`), not one of
 * its uses.
 */
export function cardOptions(prompt: Prompt | null, uid: Uid): Option[] {
  if (prompt?.kind !== "action") return [];
  return prompt.options.filter((o) => o.card === uid && o.kind !== "scrap");
}

/** The option to scrap this card from hand for gear, when the engine offers it now. */
export function scrapOption(prompt: Prompt | null, uid: Uid): Option | null {
  if (prompt?.kind !== "action") return null;
  return prompt.options.find((o) => o.kind === "scrap" && o.card === uid) ?? null;
}

/** Turn controls not tied to a location or card. */
export function generalOptions(prompt: Prompt | null): Option[] {
  if (prompt?.kind !== "action") return [];
  return prompt.options.filter(
    (o) => o.kind === "draw" || o.kind === "hold" || o.kind === "endTurn",
  );
}

/** The option to draw a card, when the engine offers it to this rogue now. */
export function drawOption(prompt: Prompt | null, rogue: RogueId | undefined): Option | null {
  return generalOptions(prompt).find((o) => o.kind === "draw" && o.player === rogue) ?? null;
}

/** Cells that have something to do right now. */
export function activeCells(state: GameState, prompt: Prompt | null): Set<CellId> {
  const cells = new Set<CellId>();
  for (const l of state.locations)
    if (cellOptions(state, prompt, l.cell).length > 0) cells.add(l.cell);
  return cells;
}

/** A state as a player holding these seats is shown it: with only their rogues' options. */
export function offeredTo(state: GameState, seats: readonly RogueId[]): GameState {
  const pending = state.pending && {
    ...state.pending,
    options: state.pending.options.filter((o) => seats.includes(o.player)),
  };
  return { ...state, pending };
}
