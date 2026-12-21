/** Helpers for engine tests. Not part of the package's public API. */
import type { GameSetup } from "./engine/setup.ts";
import { Game } from "./game.ts";
import type { GameState, Option, Prompt, RogueId, Uid } from "./types.ts";

/** Opening hands (plus the first refresh draws) with no Fast cards, so no reaction windows open unasked. */
export const QUIET_DECKS: Record<string, string[]> = {
  spider: [
    "crowbar",
    "rusty-sword",
    "shiv",
    "lockpicks",
    "hidden-cache",
    "smash-in-the-door",
    "chokehold",
    "cool-head",
  ],
  lydia: [
    "hand-crossbow",
    "silent-boots",
    "lockpicks",
    "shiv",
    "hidden-cache",
    "spycraft",
    "they-went-that-way",
    "stolen-uniform",
  ],
  zara: [
    "crowbar",
    "rusty-sword",
    "shiv",
    "lockpicks",
    "hidden-cache",
    "smash-in-the-door",
    "chokehold",
    "hand-crossbow",
  ],
  falo: [
    "spycraft",
    "stolen-uniform",
    "shiv",
    "lockpicks",
    "hidden-cache",
    "they-went-that-way",
    "cool-head",
    "plans-within-plans",
  ],
};

/**
 * Fixed map: Barlo's Cell at A1, Holding Cells at C1, and passages
 * A2 Empty Hall, B2 Trapped Hallway, C2 Patrol Route, C4 Sudden Portcullis,
 * D3 Empty Hall, D4 Trapped Hallway.
 */
export const FIXED_POOLS: Record<string, string[]> = {
  cells: ["barlos-cell", "holding-cells"],
  passages: [
    "empty-hall",
    "trapped-hallway",
    "patrol-route",
    "sudden-portcullis",
    "empty-hall",
    "trapped-hallway",
    "patrol-route",
    "sudden-portcullis",
  ],
};

export interface TestSetup extends Partial<Omit<GameSetup, "arrange">> {
  decks?: Record<string, string[]>;
  encounters?: string[];
}

/** A game with quiet opening hands and a fixed map: Spider + Lydia unless `rogues` says otherwise. */
export function newGame(setup: TestSetup = {}): Game {
  return new Game({
    seed: setup.seed ?? 1,
    rogues: setup.rogues ?? ["spider", "lydia"],
    dice: setup.dice ?? [],
    arrange: {
      decks: { ...QUIET_DECKS, ...setup.decks },
      pools: FIXED_POOLS,
      ...(setup.encounters ? { encounters: setup.encounters } : {}),
    },
  });
}

export function pending(game: Game): Prompt {
  if (!game.state.pending) throw new Error("No prompt pending: the game is over");
  return game.state.pending;
}

export function optionIds(game: Game, player?: RogueId): string[] {
  return pending(game)
    .options.filter((o) => player === undefined || o.player === player)
    .map((o) => o.id);
}

/** Rolls the skill test waiting for its roll, adding nothing more to it. */
export function roll(game: Game): void {
  const prompt = pending(game);
  if (prompt.kind !== "test") throw new Error(`No test is waiting for its roll: ${prompt.kind}`);
  game.choose(prompt.players[0] as RogueId, "roll");
}

/** Passes every open reaction window and rolls every test waiting for its roll, until something else is asked. */
export function passWindows(game: Game): void {
  while (game.state.pending?.kind === "window" || game.state.pending?.kind === "test") {
    if (game.state.pending.kind === "test") {
      roll(game);
      continue;
    }
    const player = game.state.pending.players[0] as RogueId;
    game.choose(player, `pass:${player}`);
  }
}

/** Ends the active rogue's turn. */
export function endTurn(game: Game): void {
  passWindows(game);
  const player = game.state.activeRogue;
  if (!player) throw new Error("No active rogue");
  game.choose(player, "endTurn");
}

/** A card's uid in a rogue's hand, by def id. */
export function inHand(game: Game, rogue: RogueId, defId: string): Uid {
  const r = game.state.rogues.find((x) => x.id === rogue);
  const uid = r?.hand.find((u) => game.state.cards[u]?.defId === defId);
  if (uid === undefined) throw new Error(`${rogue} has no ${defId} in hand`);
  return uid;
}

export function rogue(game: Game, id: RogueId) {
  const r = game.state.rogues.find((x) => x.id === id);
  if (!r) throw new Error(`No rogue ${id}`);
  return r;
}

export function locks(game: Game, cell: string): number {
  return game.state.locations.find((l) => l.cell === cell)?.locks ?? -1;
}

/** Every card uid's zone, to check none is lost or duplicated. */
export function cardZones(state: GameState): Map<Uid, string[]> {
  const zones = new Map<Uid, string[]>();
  const add = (uid: Uid, zone: string) => zones.set(uid, [...(zones.get(uid) ?? []), zone]);
  for (const r of state.rogues) {
    for (const uid of r.deck) add(uid, `${r.id}.deck`);
    for (const uid of r.hand) add(uid, `${r.id}.hand`);
    for (const uid of r.discard) add(uid, `${r.id}.discard`);
    for (const uid of r.removed) add(uid, `${r.id}.removed`);
    for (const c of r.inPlay) add(c.uid, `${r.id}.inPlay`);
  }
  for (const uid of state.encounterDeck) add(uid, "encounterDeck");
  for (const uid of state.encounterDiscard) add(uid, "encounterDiscard");
  for (const uid of state.setAside) add(uid, "setAside");
  for (const uid of state.removed) add(uid, "removed");
  for (const uid of state.resolving) add(uid, "resolving");
  for (const e of state.enemies) add(e.uid, "enemies");
  for (const l of state.locations) for (const uid of l.attachments) add(uid, `${l.cell}.attached`);
  return zones;
}

/** Picks a random option, avoiding ending the turn early most of the time. */
export function randomOption(prompt: Prompt, random: () => number): Option {
  const options = prompt.options;
  const nonEnd = options.filter((o) => o.kind !== "endTurn");
  const pool = nonEnd.length > 0 && random() < 0.85 ? nonEnd : options;
  return pool[Math.floor(random() * pool.length)] as Option;
}
