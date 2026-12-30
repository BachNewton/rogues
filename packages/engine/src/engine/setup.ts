/** Building a game's starting state from a scenario and the chosen rogues. */
import { getLocationDef, getRogueDef, getScenario } from "../content/registry.ts";
import type { ScenarioDef } from "../defs.ts";
import type { CellId, GameState, LocationState, RogueState } from "../types.ts";
import { scaledLocks, shuffle } from "./state.ts";
import {
  createCard,
  deckOf,
  handOf,
  moveCard,
  SET_ASIDE,
  shufflePile,
  stackOnTop,
  THREAT_DECK,
  topOf,
} from "./zones.ts";

export interface GameSetup {
  seed: number;
  /** Scenario id; Jailbreak by default. */
  scenario?: string;
  /** Rogue def ids in seat order: one to `MAX_ROGUES` of them, each at most once. */
  rogues: string[];
  /** Fixes what setup would otherwise shuffle, for tests and debugging. */
  arrange?: {
    /** Per rogue: card def ids to put on top of their deck, in draw order (the first five are the opening hand). */
    decks?: Record<string, string[]>;
    /** Threat card def ids to put on top of the threat deck, in draw order. */
    threats?: string[];
    /** Per pool: location def ids in the order they fill the pool's cells. */
    pools?: Record<string, string[]>;
    /** The bosses' card def ids in the order they are found. */
    bosses?: string[];
  };
  /** Dice values to use before the RNG. */
  dice?: number[];
}

/** A scenario's connections, checked: each joins two of its cells and is listed once. */
function checkedConnections(scenario: ScenarioDef): [CellId, CellId][] {
  const cells = new Set(scenario.cells.map((c) => c.cell));
  const seen = new Set<string>();
  for (const [a, b] of scenario.connections) {
    const pair = `${a}-${b}`;
    if (!cells.has(a) || !cells.has(b)) {
      throw new Error(`${scenario.id}: connection ${pair} joins a cell with no location`);
    }
    if (a === b) throw new Error(`${scenario.id}: connection ${pair} joins a cell to itself`);
    const key = [a, b].sort().join("-");
    if (seen.has(key)) throw new Error(`${scenario.id}: connection ${pair} is listed twice`);
    seen.add(key);
  }
  return scenario.connections.map(([a, b]) => [a, b]);
}

/** The most rogues a game has: there are more to choose from. */
export const MAX_ROGUES = 4;

/** A game's rogues, checked: one to four, each a rogue there is, none twice. */
function checkedRogues(rogues: readonly string[]): void {
  if (rogues.length === 0) throw new Error("A game needs at least one rogue");
  if (rogues.length > MAX_ROGUES) throw new Error(`A game has at most ${MAX_ROGUES} rogues`);
  const seen = new Set<string>();
  for (const id of rogues) {
    getRogueDef(id);
    if (seen.has(id)) throw new Error(`${id} is in the game twice: each rogue plays at most once`);
    seen.add(id);
  }
}

export function createState(setup: GameSetup): GameState {
  checkedRogues(setup.rogues);
  const scenario = getScenario(setup.scenario ?? "jailbreak");
  const state: GameState = {
    scenario: scenario.id,
    rng: setup.seed >>> 0,
    forcedDice: [...(setup.dice ?? [])],
    round: 0,
    phase: "setup",
    activeRogue: null,
    rogues: [],
    startingRogues: setup.rogues.length,
    cards: [],
    threatDeck: [],
    threatDiscard: [],
    resolving: [],
    effects: [],
    setAside: [],
    enemies: [],
    locations: [],
    connections: [],
    alarm: 0,
    alarmThresholdsReached: [],
    hunters: [],
    holds: [],
    roundTestBonuses: [],
    humansKilled: 0,
    defeated: [],
    removed: [],
    bonusXp: 0,
    usedByGroup: [],
    nextTestId: 1,
    pending: null,
    result: null,
    log: [],
  };

  // Locations
  const pools: Record<string, string[]> = {};
  for (const [pool, ids] of Object.entries(scenario.pools)) {
    const arranged = setup.arrange?.pools?.[pool];
    const order = arranged ? [...arranged] : [...ids];
    if (!arranged) shuffle(state, order);
    pools[pool] = order;
  }
  for (const spec of scenario.cells) {
    let front: string;
    if ("pool" in spec) {
      const next = pools[spec.pool]?.shift();
      if (!next) throw new Error(`Pool ${spec.pool} ran out for ${spec.cell}`);
      front = next;
    } else {
      front = spec.front;
    }
    const back = spec.back;
    const shown = getLocationDef(back ?? front);
    const location: LocationState = {
      cell: spec.cell,
      front,
      back,
      revealed: back === null,
      locks: scaledLocks(state, shown.locks),
      attachments: [],
      disabled: [],
    };
    state.locations.push(location);
  }
  state.connections = checkedConnections(scenario);

  // Rogues: each one's cards start in their deck, which is shuffled, then five are dealt.
  for (const rogueId of setup.rogues) {
    const def = getRogueDef(rogueId);
    const rogue: RogueState = {
      id: def.id,
      defId: def.id,
      status: "active",
      health: def.health,
      maxHealth: def.health,
      gear: 5,
      location: scenario.startCell,
      deck: [],
      hand: [],
      discard: [],
      removed: [],
      inPlay: [],
      hidden: false,
      turn: "waiting",
      actionsLeft: 0,
      eventActionsLeft: 0,
      owed: [],
      movedThisTurn: false,
      freeMove: false,
      eventsPlayedThisRound: 0,
      usedThisRound: [],
      usedThisGame: [],
      withBarlo: false,
    };
    state.rogues.push(rogue);
    const deck = deckOf(rogue.id);
    for (const [cardId, count] of def.deck) {
      for (let i = 0; i < count; i++) createCard(state, cardId, rogue.id, deck);
    }
    shufflePile(state, deck);
    const arranged = setup.arrange?.decks?.[def.id];
    if (arranged) stackOnTop(state, deck, arranged);
    for (let i = 0; i < 5; i++) {
      const uid = topOf(state, deck);
      if (uid !== undefined) moveCard(state, uid, handOf(rogue.id));
    }
  }

  // Threat deck and set-aside cards
  for (const [cardId, count] of scenario.threatDeck) {
    for (let i = 0; i < count; i++) createCard(state, cardId, null, THREAT_DECK);
  }
  shufflePile(state, THREAT_DECK);
  if (setup.arrange?.threats) stackOnTop(state, THREAT_DECK, setup.arrange.threats);
  for (const cardId of scenario.setAside) createCard(state, cardId, null, SET_ASIDE, true);
  if (scenario.bosses) {
    const bosses = [...(setup.arrange?.bosses ?? scenario.bosses)];
    if (!setup.arrange?.bosses) shuffle(state, bosses);
    for (const cardId of bosses) createCard(state, cardId, null, SET_ASIDE, true);
  }

  return state;
}
