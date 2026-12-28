/**
 * What each player is on: the card their pointer rests on, a room they're
 * aiming at, a card they've picked up. A player's own is worked out from
 * the UI (`attentionOf`) and sent to the room when it changes; everyone
 * else's arrives from the room. None of it is part of the game: it is never
 * stored, ordered or replayed, and a player who joins late sees nothing until
 * the next change.
 */
import type { RogueId } from "@rogues/engine";
import type { Attention } from "@rogues/server/protocol";
import { create } from "zustand";
import { type WeighingGame, type WeighingUi, weighedOption } from "../ui/weighing.ts";

/** Another player's attention, for one of the rogues they hold. */
export interface Watching {
  /** The connection it came from. */
  player: string;
  on: Attention;
}

export interface AttentionStore {
  /** By rogue: what another player is on for that rogue. The latest wins when several hold it. */
  others: Partial<Record<RogueId, Watching>>;
}

export const useAttention = create<AttentionStore>(() => ({ others: {} }));

/** Another player's attention arrived: what they're on now for `rogue`, or nothing. */
export function attentionArrived(player: string, rogue: RogueId, on: Attention | null): void {
  useAttention.setState((s) => {
    const others = { ...s.others };
    if (on) others[rogue] = { player, on };
    else if (others[rogue]?.player === player) delete others[rogue];
    return { others };
  });
}

/** Who is in the room changed: what those who left were on goes with them. */
export function keepAttentionOf(present: readonly string[]): void {
  useAttention.setState((s) => {
    const kept = Object.entries(s.others).filter(([, w]) => w && present.includes(w.player));
    return kept.length === Object.keys(s.others).length ? s : { others: Object.fromEntries(kept) };
  });
}

/** Forgets everyone's attention: leaving the room, or a game shown afresh. */
export function clearAttention(): void {
  useAttention.setState({ others: {} });
}

/**
 * What the player has picked up, as the others see it: the card itself, or,
 * for a basic action or their piece, the thing they are aiming it at. The
 * deck's top card is face down: others see the deck.
 */
function takenOn({ taken }: Pick<WeighingUi, "taken">): Attention["target"] | null {
  if (!taken) return null;
  const { source } = taken;
  if (source.kind === "card") return { kind: "card", card: source.card };
  if (source.kind === "deck") return { kind: "pile", pile: "deck" };
  if (source.kind === "ability") return { kind: "ability" };
  const place = taken.targets.find((t) => t.key === taken.over)?.place;
  if (place?.at === "enemy") return { kind: "enemy", enemy: place.enemy };
  return place?.at === "cell" ? { kind: "location", cell: place.cell } : null;
}

/**
 * What this player is on, for the rogue on their screen: what they have picked
 * up, then what the pointer rests on, then the keyboard or
 * gamepad cursor; and with it the option they are weighing there. Null when they hold no rogue on screen, or are on nothing.
 */
export function attentionOf(
  ui: WeighingUi,
  game: WeighingGame,
): { rogue: RogueId; on: Attention | null } | null {
  const { state, seats } = game;
  const rogue = ui.shownRogue;
  if (!rogue || !seats.includes(rogue)) return null;
  const me = state.rogues.find((r) => r.id === rogue);
  const on = ((): Attention | null => {
    const taken = takenOn(ui);
    if (taken) return { target: taken, how: "drag" };
    if (ui.hover) return { target: ui.hover, how: "point" };
    if (!ui.cursorVisible) return null;
    const c = ui.cursor;
    if (c.zone === "map") return { target: { kind: "location", cell: c.cell }, how: "point" };
    if (c.zone === "hand") {
      const card = me?.hand[c.index];
      return card ? { target: { kind: "card", card }, how: "point" } : null;
    }
    if (c.zone === "table") {
      const card = me?.inPlay[c.index]?.uid;
      return card ? { target: { kind: "card", card }, how: "point" } : null;
    }
    if (c.zone === "sheet") return { target: { kind: "ability" }, how: "point" };
    if (c.zone === "action") return null;
    if (c.zone === "pile") return { target: { kind: "pile", pile: c.pile }, how: "point" };
    return { target: { kind: "pile", pile: "deck" }, how: "point" };
  })();
  const option = weighedOption(game, ui);
  if (option?.player !== rogue) return { rogue, on };
  const at: Attention = on ?? { target: { kind: "answer" }, how: "point" };
  return { rogue, on: { ...at, option: option.id } };
}

/** Whether two attentions say the same thing, so an unchanged one isn't sent again. */
export function sameAttention(
  a: { rogue: RogueId; on: Attention | null } | null,
  b: { rogue: RogueId; on: Attention | null } | null,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
