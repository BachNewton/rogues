/** Turning engine ids into what players read. */
import {
  allRogueDefs,
  type CardDef,
  type CellId,
  type GameState,
  getCardDef,
  getLocationDef,
  getRogueDef,
  type LocationDef,
  type LocationState,
  type RogueId,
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

/** The name of the place players can see at a cell. */
export function placeName(state: GameState, cell: CellId): string {
  return shownSide(location(state, cell)).name;
}

export function rogueName(state: GameState, id: string): string {
  return getRogueDef(rogueById(state, id).defId).name;
}

export function rogueById(state: GameState, id: string): RogueState {
  const r = state.rogues.find((x) => x.id === id);
  if (!r) throw new Error(`No rogue ${id}`);
  return r;
}

/** A rogue's name, from their card; its id, for one this version doesn't have, which a room can still name. */
export function rogueCalled(defId: string): string {
  return allRogueDefs().find((def) => def.id === defId)?.name ?? defId;
}

/** A phase's name for people. */
export const PHASE_NAMES: Record<string, string> = {
  setup: "Setup",
  openingHands: "Opening hands",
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

/** A noun after a number: "lock" after 1, "locks" after any other. */
export function plural(n: number, one: string): string {
  return n === 1 ? one : `${one}s`;
}

/** So many of something: "1 lock", "3 locks". */
export function counted(n: number, one: string): string {
  return `${n} ${plural(n, one)}`;
}

/** What a test adds to its dice, as a sum reads: "+ 3 Dexterity + 1 Good Luck Charm", "+ 3 Might (Crowbar)" for a stat a card adds. */
export function termsText(terms: TestTerm[]): string {
  return terms
    .map((t) => `${signed(t.value)} ${t.label}${t.lentBy ? ` (${t.lentBy})` : ""}`)
    .join(" ");
}

export function percent(chance: number): string {
  return `${Math.round(chance * 100)}%`;
}

/** Whose move it is: whoever is being asked, their own turn's action included, else whoever's turn it is. */
export function roguesToMove(state: GameState): readonly RogueId[] {
  return state.pending?.players ?? (state.activeRogue ? [state.activeRogue] : []);
}

/**
 * Whom a window, a test or a choice asks. Not the rogue who has a turn to
 * take, nor those settling their opening hands, which everyone does at once.
 */
export function roguesAsked(state: GameState): readonly RogueId[] {
  const prompt = state.pending;
  return !prompt || prompt.kind === "action" || prompt.kind === "mulligan" ? [] : prompt.players;
}

/** The rogue the screen is about: whoever is being asked, else whoever's turn it is. */
export function focusRogue(state: GameState): RogueState | null {
  const [id] = roguesToMove(state);
  return id ? (state.rogues.find((r) => r.id === id) ?? null) : null;
}

/** Who is looking at the game, for deciding which rogue their screen shows. */
export interface Viewer {
  /** The rogues they hold. None: they are watching. */
  held: readonly string[];
  /** A rogue they asked to see (`[` and `]`, Switch, the panel's "can respond"); null: none. */
  picked: string | null;
  /** The rogue their screen showed last; null: none yet. */
  last: string | null;
}

/**
 * Whether a player can bring this rogue on screen now: one they hold who is
 * still in the game, except while a window, test or choice waits, when only
 * the rogues it asks can be, since only they can answer it.
 */
export function canView(state: GameState, held: readonly string[], rogue: string): boolean {
  if (!held.includes(rogue)) return false;
  const r = state.rogues.find((x) => x.id === rogue);
  if (r?.status !== "active") return false;
  const prompt = state.pending;
  return !prompt || prompt.kind === "action" || prompt.players.includes(rogue);
}

/**
 * The rogue whose hand and cards in play are on screen: always one the player
 * holds. In order: the one they picked, while `canView` allows it; one a
 * window, test or choice asks (the tester, else the active rogue, else the
 * first asked); the active rogue; the one shown last. A player who holds none
 * watches whoever is asked, else whoever acts.
 */
export function viewedRogue(state: GameState, { held, picked, last }: Viewer): RogueState | null {
  const prompt = state.pending;
  const byId = (id: string | null | undefined) =>
    id ? (state.rogues.find((r) => r.id === id) ?? null) : null;
  const watching = held.length === 0;
  const theirs = (id: string) => watching || held.includes(id);
  if (picked && canView(state, held, picked)) return byId(picked);
  if (prompt && prompt.kind !== "action") {
    const asked = prompt.players.filter(theirs);
    const active = state.activeRogue;
    if (prompt.kind !== "test" && active && asked.includes(active)) return byId(active);
    if (asked[0]) return byId(asked[0]);
  }
  if (state.activeRogue && theirs(state.activeRogue)) return byId(state.activeRogue);
  if (watching) {
    return focusRogue(state) ?? state.rogues.find((r) => r.status === "active") ?? null;
  }
  const mine = state.rogues.filter((r) => held.includes(r.id));
  return (
    mine.find((r) => r.id === last) ?? mine.find((r) => r.status === "active") ?? mine[0] ?? null
  );
}

/** What a pointer or a cursor can be on: a card (in hand or in play), a room, an enemy in a room, the rogue's ability, one of their piles, or an answer that is nothing on the table (a button of the "now" box). */
export type Pointed =
  | { kind: "card"; card: Uid }
  | { kind: "location"; cell: CellId }
  | { kind: "enemy"; enemy: Uid }
  | { kind: "ability" }
  | { kind: "pile"; pile: "deck" | "discard" }
  | { kind: "answer" };

/** The room something pointed at is in, or is itself; null for what is in none. An enemy is found where it stands now. */
export function roomPointedAt(state: GameState, target: Pointed): CellId | null {
  if (target.kind === "location") return target.cell;
  if (target.kind !== "enemy") return null;
  return state.enemies.find((e) => e.uid === target.enemy)?.location ?? null;
}
