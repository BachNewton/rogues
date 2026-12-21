/** The engine's card states (`cardStates`), arranged for the cards on screen. */
import { type CardState, cardStates, type GameState, type Uid } from "@rogues/engine";

const RANK: Record<CardState["status"], number> = { ready: 0, waiting: 1, blocked: 2 };

/**
 * Each card's state, by uid. A card in play with several abilities shows the
 * most hopeful of them: ready if any is, else waiting, else blocked.
 */
export function statesByCard(state: GameState, rogueId: string): Map<Uid, CardState> {
  const out = new Map<Uid, CardState>();
  for (const s of cardStates(state, rogueId)) {
    const seen = out.get(s.uid);
    if (!seen || RANK[s.status] < RANK[seen.status]) out.set(s.uid, s);
  }
  return out;
}

/** The state of one card, whoever holds it; null for a card no rogue holds or one without abilities. */
export function stateOfCard(state: GameState, uid: Uid): CardState | null {
  const owner = state.rogues.find(
    (r) => r.hand.includes(uid) || r.inPlay.some((c) => c.uid === uid),
  );
  return owner ? (statesByCard(state, owner.id).get(uid) ?? null) : null;
}

/** The line a card's state shows players: plain, or the rules' wording in detail mode. */
export function reasonLine(card: CardState, detail: boolean): string {
  return detail ? card.detail : card.plain;
}
