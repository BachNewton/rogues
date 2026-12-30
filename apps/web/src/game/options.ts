/**
 * Sorting the engine's current options by what they are about, so each can be
 * offered where the player looks: on a location, or with the general turn
 * controls.
 */
import type { CellId, GameState, Option, OptionKind, Prompt, RogueId, Uid } from "@rogues/engine";

/** What the rogue can do in their room that is written on it: the location's own action, and what an enemy or a danger there lets them do about it. */
const ROOM_ACTIONS: ReadonlySet<OptionKind> = new Set([
  "locationAction",
  "enemyAction",
  "dangerAction",
]);

export function isRoomAction(option: Option): boolean {
  return ROOM_ACTIONS.has(option.kind);
}

/** Options about a map cell: moving there, picking its locks, attacking an enemy there, sneaking or one of the room's actions while standing there. */
export function cellOptions(state: GameState, prompt: Prompt | null, cell: CellId): Option[] {
  if (prompt?.kind !== "action") return [];
  const here = state.rogues.find((r) => r.id === prompt.players[0])?.location;
  return prompt.options.filter((o) => {
    if (o.kind === "attack")
      return state.enemies.some((e) => e.uid === o.enemy && e.location === cell);
    if (o.kind === "sneak") return cell === here;
    if (o.kind === "move" || o.kind === "pickLock" || isRoomAction(o)) return o.cell === cell;
    return false;
  });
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

/** A state as a player holding these seats is shown it: with only their rogues' options. */
export function offeredTo(state: GameState, seats: readonly RogueId[]): GameState {
  const pending = state.pending && {
    ...state.pending,
    options: state.pending.options.filter((o) => seats.includes(o.player)),
  };
  return { ...state, pending };
}
