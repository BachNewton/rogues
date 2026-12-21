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
  type TestTerm,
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

/** A phase's name for people. */
export const PHASE_NAMES: Record<string, string> = {
  setup: "Setup",
  refresh: "Refresh",
  turns: "Turns",
  endOfPlayerPhase: "End of player phase",
  threat: "Threat phase",
  over: "Game over",
};

/** A number with its sign, spaced as a sum reads: "+ 3", "− 1". */
export function signed(n: number): string {
  return n < 0 ? `− ${-n}` : `+ ${n}`;
}

/** What a test adds to its dice, as a sum reads: "+ 3 Dexterity + 1 Good Luck Charm". */
export function termsText(terms: TestTerm[]): string {
  return terms.map((t) => `${signed(t.value)} ${t.label}`).join(" ");
}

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
 * Whether a hotseat player can bring this rogue on screen now. Any rogue still
 * in the game, except while a window, test or choice waits: then only the
 * rogues it asks, since only they can answer it.
 */
export function canView(state: GameState, rogue: string): boolean {
  const r = state.rogues.find((x) => x.id === rogue);
  if (r?.status !== "active") return false;
  const prompt = state.pending;
  return !prompt || prompt.kind === "action" || prompt.players.includes(rogue);
}

/**
 * The rogue whose hand and table are on screen. Online, the rogue this player
 * sits as (`seat`), always: a player never sees another seat's hand. Otherwise
 * the one picked (`picked`: a party frame, [ and ], or the panel's "can
 * respond") while `canView` allows it; else, while a window, test or choice
 * waits, the tester, else the active rogue if it's asked, else the first asked;
 * and the active rogue the rest of the time.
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
  if (picked && canView(state, picked)) return byId(picked);
  if (prompt && prompt.kind !== "action") {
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
