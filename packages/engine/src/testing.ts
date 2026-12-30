/** Helpers for engine tests. Not part of the package's public API. */
import type { GameSetup } from "./engine/setup.ts";
import { cellsOfType, distancesFrom, getLocation } from "./engine/state.ts";
import { allZones, cardsIn, deckOf, SET_ASIDE, THREAT_DECK, zoneOf } from "./engine/zones.ts";
import { Game } from "./game.ts";
import { provokedBy } from "./provoked.ts";
import { nextRandom } from "./random.ts";
import type { GameState, Option, Prompt, RogueId, Uid, Zone } from "./types.ts";

/** Opening hands (and the draws after them) with no Fast cards, so no reaction windows open unasked. */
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
    "lure",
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
    "lure",
    "stolen-uniform",
    "shiv",
    "lockpicks",
    "hidden-cache",
    "they-went-that-way",
    "cool-head",
    "plans-within-plans",
  ],
  whisper: [
    "knock",
    "blood-lance",
    "arcane-focus",
    "lockpicks",
    "transmutation",
    "invisibility",
    "hidden-cache",
    "shiv",
  ],
  grav: [
    "transmutation",
    "invisibility",
    "arcane-focus",
    "lure",
    "knock",
    "blood-lance",
    "shiv",
    "hidden-cache",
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
  threats?: string[];
  /** The bosses in the order they are found. */
  bosses?: string[];
  /** Pools to arrange in place of the fixed map's. */
  pools?: Record<string, string[]>;
  /** Leave the opening hands to be settled: the game starts at that prompt, not at the first turn. */
  opening?: boolean;
}

/**
 * A game with quiet opening hands and a fixed map: Spider + Lydia unless
 * `rogues` says otherwise, the fixed pools unless `pools` does. Every rogue
 * keeps their hand, so it starts at the first turn, unless `opening` is set.
 */
export function newGame(setup: TestSetup = {}): Game {
  const game = startGame(setup);
  if (!setup.opening) game.keepHands();
  return game;
}

function startGame(setup: TestSetup): Game {
  return new Game({
    seed: setup.seed ?? 1,
    ...(setup.scenario ? { scenario: setup.scenario } : {}),
    rogues: setup.rogues ?? ["spider", "lydia"],
    dice: setup.dice ?? [],
    arrange: {
      decks: { ...QUIET_DECKS, ...setup.decks },
      pools: { ...FIXED_POOLS, ...setup.pools },
      ...(setup.threats ? { threats: setup.threats } : {}),
      ...(setup.bosses ? { bosses: setup.bosses } : {}),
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

/** Gives the choice waiting its one answer (an item's only target). Throws if it has several. */
export function onlyAnswer(game: Game): void {
  const { kind, message, options } = pending(game);
  const [answer, ...others] = options;
  if (kind !== "choice" || !answer || others.length > 0) {
    throw new Error(`Not a choice with one answer: "${message}", ${options.length} options`);
  }
  game.choose(answer.player, answer.id);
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

/**
 * The zones each card is in, read from every zone of the game. A sound game
 * has every card in exactly one.
 */
export function cardZones(state: GameState): Map<Uid, Zone[]> {
  const zones = new Map<Uid, Zone[]>(state.cards.map((card) => [card.uid, []]));
  for (const zone of allZones(state)) {
    for (const uid of cardsIn(state, zone)) zones.set(uid, [...(zones.get(uid) ?? []), zone]);
  }
  return zones;
}

/** The first card that is in no zone or in several, as a message; null when every card is in exactly one. */
export function misplacedCard(state: GameState): string | null {
  for (const [uid, zones] of cardZones(state)) {
    if (zones.length === 1) continue;
    const where = zones.map((zone) => JSON.stringify(zone)).join(", ") || "no zone";
    return `card ${uid} (${state.cards[uid]?.defId}) is in ${where}`;
  }
  return null;
}

/**
 * Checks a game's logged moves against its cards. From the opening (every card
 * in its owner's deck, the threat deck or set aside), each `cardMoved` must
 * take its card from where the moves before it left it, and after the last one
 * every card must be where the state has it. So no card changes zone without
 * a move, and no move misstates where a card was. Returns the first problem as
 * a message, or null.
 */
export function checkMoves(state: GameState): string | null {
  const same = (a: Zone, b: Zone) => JSON.stringify(a) === JSON.stringify(b);
  const where = new Map<Uid, Zone>(
    state.cards.map((card) => [
      card.uid,
      card.owner !== null ? deckOf(card.owner) : card.scenario ? SET_ASIDE : THREAT_DECK,
    ]),
  );
  for (const [index, event] of state.log.entries()) {
    if (event.type === "cardCreated") where.set(event.card, event.zone);
    if (event.type === "enemyMoved") {
      const zone: Zone = { kind: "enemies", cell: event.from };
      if (!same(where.get(event.enemy) as Zone, zone)) {
        return `event ${index}: enemy ${event.enemy} moved from ${event.from}, but was in ${JSON.stringify(where.get(event.enemy))}`;
      }
      where.set(event.enemy, { kind: "enemies", cell: event.to });
    }
    if (event.type === "cardMoved") {
      const was = where.get(event.card) as Zone;
      if (!same(was, event.from)) {
        return `event ${index}: card ${event.card} moved from ${JSON.stringify(event.from)}, but was in ${JSON.stringify(was)}`;
      }
      where.set(event.card, event.to);
    }
  }
  for (const [uid, zone] of where) {
    const actual = zoneOf(state, uid);
    if (!same(zone, actual)) {
      return `card ${uid} is in ${JSON.stringify(actual)}, but its moves end in ${JSON.stringify(zone)}`;
    }
  }
  return null;
}

/** Answers the prompt with an option as a bot does: one answered with cards gets some of them, picked with `random` (none without it). */
export function answer(game: Game, option: Option, random?: () => number): void {
  const cards = option.pick
    ?.filter(() => random !== undefined && random() < 0.4)
    .slice(0, option.pickMax);
  game.choose(option.player, option.id, cards);
}

/**
 * Picks a random option, avoiding ending the turn early most of the time.
 * Holding the turn is one option among all the rogue could do, so the bot does
 * it now and then, and never for long.
 */
export function randomOption(prompt: Prompt, random: () => number): Option {
  const options = prompt.options;
  const nonEnd = options.filter((o) => o.kind !== "endTurn");
  const pool = nonEnd.length > 0 && random() < 0.85 ? nonEnd : options;
  return pool[Math.floor(random() * pool.length)] as Option;
}

/** A seeded source of random numbers for a bot's choices, apart from the game's own RNG. */
export function randomSource(seed: number): () => number {
  let state = seed * 7919;
  return () => {
    const [value, next] = nextRandom(state);
    state = next;
    return value;
  };
}

/**
 * A simple bot: plays every reaction and boost, rolls once it has none left, says
 * yes to every question, attacks enemies in its way, picks the locks between it
 * and the exit, and moves toward it, unless leaving would kill it. It never
 * holds a turn.
 */
export function exitBotChoice(game: Game, prompt: Prompt): Option {
  const options = prompt.options;
  const first = (pred: (o: Option) => boolean) => options.find(pred);
  if (prompt.kind !== "action") {
    return (
      first((o) => o.kind !== "pass" && o.kind !== "roll" && o.value !== "no") ??
      first((o) => o.kind === "roll") ??
      (options[0] as Option)
    );
  }
  const state = game.state;
  const toExits = cellsOfType(state, "Exit").map((cell) => distancesFrom(state, cell));
  const dist = (cell: string | undefined) =>
    Math.min(99, ...toExits.map((to) => (cell ? (to.get(cell) ?? 99) : 99)));
  const rogue = state.rogues.find((r) => r.id === prompt.players[0]);
  const here = rogue?.location ?? "";
  const closer = (o: Option) => dist(o.cell) < dist(here);
  return (
    first((o) => o.kind === "move" && closer(o) && !provokedBy(state, o)?.kills) ??
    first((o) => o.kind === "pickLock" && o.cell === here) ??
    first((o) => o.kind === "pickLock" && closer(o)) ??
    first((o) => o.kind === "attack") ??
    first(
      (o) => o.kind === "play" && (o.actionCost ?? 0) > 0 && getLocation(state, here).locks === 0,
    ) ??
    first((o) => o.kind === "draw") ??
    (options.find((o) => o.kind === "endTurn") as Option)
  );
}

/** A value as JSON with every object's keys sorted, so equal values give equal text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** A 53-bit hash of a string (cyrb53), as hex. */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** A fingerprint of any plain data: equal data, equal fingerprint. */
export function fingerprint(value: unknown): string {
  return hash(canonical(value));
}

/**
 * A fingerprint of everything in a game's state but its event log: the cards'
 * places, the map, the RNG, the pending prompt and its options. Two games with
 * the same fingerprint accept the same commands and continue the same way.
 */
export function stateFingerprint(state: GameState): string {
  const { log: _log, ...rest } = state;
  return fingerprint(rest);
}
