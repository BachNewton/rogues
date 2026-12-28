/**
 * What each player is holding something over: the room, or the enemy in one,
 * under a card, a basic action or their piece that they have picked up. A
 * player's own is worked out from the UI (`attentionOf`) and sent to the room
 * when it changes; everyone else's arrives from the room. Where a pointer or a
 * cursor merely is, and what it would choose, is that player's own and is
 * never sent. None of it is part of the game: it is never stored, ordered or
 * replayed, and a player who joins late sees nothing until the next change.
 */
import type { RogueId } from "@rogues/engine";
import type { Attention } from "@rogues/server/protocol";
import { create } from "zustand";
import type { UiStore } from "../ui/store.ts";

/** What another player is holding something over, for one of the rogues they hold. */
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
 * What this player is holding something over, for the rogue on their screen:
 * nothing until what they picked up is over a room or an enemy. Null when they
 * hold no rogue on screen.
 */
export function attentionOf(
  { taken, shownRogue: rogue }: Pick<UiStore, "taken" | "shownRogue">,
  { seats }: { seats: readonly RogueId[] },
): { rogue: RogueId; on: Attention | null } | null {
  if (!rogue || !seats.includes(rogue)) return null;
  const place = taken?.targets.find((t) => t.key === taken.over)?.place;
  if (place?.at === "enemy") return { rogue, on: { kind: "enemy", enemy: place.enemy } };
  if (place?.at === "cell") return { rogue, on: { kind: "location", cell: place.cell } };
  return { rogue, on: null };
}

/** Whether two attentions say the same thing, so an unchanged one isn't sent again. */
export function sameAttention(
  a: { rogue: RogueId; on: Attention | null } | null,
  b: { rogue: RogueId; on: Attention | null } | null,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
