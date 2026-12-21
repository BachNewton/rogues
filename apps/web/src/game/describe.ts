/** Turning engine ids into what players read. */
import {
  type CardClass,
  type CardDef,
  type CellId,
  type GameState,
  getCardDef,
  getLocationDef,
  getRogueDef,
  type LocationDef,
  type LocationState,
  type RogueState,
  type Uid,
} from "@rogues/engine";

export function cardDef(state: GameState, uid: Uid): CardDef {
  const card = state.cards[uid];
  if (!card) throw new Error(`No card ${uid}`);
  return getCardDef(card.defId);
}

export function location(state: GameState, cell: CellId): LocationState {
  const l = state.locations.find((x) => x.cell === cell);
  if (!l) throw new Error(`No location at ${cell}`);
  return l;
}

/** The side of a location players can see. */
export function shownSide(l: LocationState): LocationDef {
  return getLocationDef(l.revealed || l.back === null ? l.front : l.back);
}

export function rogueName(rogue: RogueState): string {
  return getRogueDef(rogue.defId).name;
}

export function rogueById(state: GameState, id: string): RogueState {
  const r = state.rogues.find((x) => x.id === id);
  if (!r) throw new Error(`No rogue ${id}`);
  return r;
}

export const CLASS_NAMES: Record<CardClass, string> = {
  mastermind: "Mastermind",
  brute: "Brute",
  burglar: "Burglar",
  grifter: "Grifter",
  neutral: "Neutral",
};

export function percent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

/** The rogue the screen is about: whoever is being asked, else whoever's turn it is. */
export function focusRogue(state: GameState): RogueState | null {
  const id = state.pending?.players[0] ?? state.activeRogue;
  return id ? (state.rogues.find((r) => r.id === id) ?? null) : null;
}

export function enemyName(state: GameState, uid: Uid): string {
  return cardDef(state, uid).name;
}

/**
 * The rogue whose hand and table are on screen. Online, the rogue this player
 * sits as (`seat`), always: a player never sees another seat's hand. Otherwise,
 * while a window, test or choice waits on several rogues: the one picked in the
 * panel (`picked`), else the tester, else the active rogue if it's asked, else
 * the first asked; and the active rogue the rest of the time.
 */
export function viewedRogue(
  state: GameState,
  picked: string | null,
  seat: string | null = null,
): RogueState | null {
  const prompt = state.pending;
  const byId = (id: string | null | undefined) =>
    id ? (state.rogues.find((r) => r.id === id) ?? null) : null;
  const seated = byId(seat);
  if (seated) return seated;
  if (prompt && prompt.kind !== "action") {
    if (picked && prompt.players.includes(picked)) return byId(picked);
    if (prompt.kind !== "test" && state.activeRogue && prompt.players.includes(state.activeRogue))
      return byId(state.activeRogue);
    return byId(prompt.players[0]);
  }
  return (
    byId(state.activeRogue) ??
    focusRogue(state) ??
    state.rogues.find((r) => r.status === "active") ??
    null
  );
}
