/**
 * Dev only: named example states for each pure view, for the isolation route
 * (`/?render=<Component>&example=<name>`) and its test.
 *
 * Every example is a game setup plus a few steps, run through the real engine:
 * each step becomes an engine command (an answer or a debug change), and a step
 * the engine refuses fails the example. Never write a game state by hand: an
 * example is always one the rules can produce, so a rule change shows up here.
 * Only UI state the engine doesn't own (the cursor, an open menu, the device)
 * is given directly, in `ui`.
 */
import {
  type CellId,
  type Command,
  type DebugChange,
  Game,
  type GameSetup,
  type GameState,
  getScenario,
  type Option,
  type RogueId,
} from "@rogues/engine";
import type { Attention } from "@rogues/server/protocol";
import { onScreen, type Shown } from "../game/onScreen.ts";
import {
  kindOf,
  ownStep,
  type PlayedStep,
  playback,
  type StepKind,
  stepShown,
} from "../game/steps.ts";
import { type Place, type Source, type Taken, targetsOf } from "../ui/acting.ts";
import type { UiStore } from "../ui/store.ts";
import { weighedOption } from "../ui/weighing.ts";
import { detailsKey } from "../view/detailsKey.ts";
import { RESTING_UI, type Scene, type ScenePlayer, type SceneUi, sceneOf } from "../view/scene.ts";

/** One step of an example: the command it sends, worked out from the game as it stands. */
export type Step = (game: Game) => Command;

export interface Example {
  name: string;
  /** What it shows, in a few words, for the index. */
  about: string;
  setup: GameSetup;
  steps: Step[];
  /** UI state the engine doesn't own: the cursor, an open menu, the device, detail mode. */
  ui?: Partial<SceneUi> | ((state: GameState) => Partial<SceneUi>);
  /** For a Room: which room. For a details card: the room whose first enemy it is about. */
  cell?: CellId;
  /** For the band, the piles and a pile's list: whose. Unset, the rogue on screen. */
  rogue?: RogueId;
  /**
   * The game's room: the rogues this player holds (none: watching) and who
   * else is in it. Unset, a game with no room, whose viewer holds every rogue.
   */
  online?: {
    seats: RogueId[];
    players: ScenePlayer[];
  };
  /**
   * Shows a step the rules played on their own during the last command, as the
   * screen plays it back: the first of this kind, with the game as it stood
   * then. Unset, the game as the steps left it.
   */
  step?: StepKind;
  /** Starts at the opening hands, for the steps to settle. Unset, every rogue has kept theirs and the first turn has begun. */
  opening?: boolean;
  /**
   * For a view around the game (the game menu, the title screen, the lobby, a notice):
   * which of its screens or cases to show. Its component says what each is.
   */
  screen?: string;
  /** For Players and seats: the rogue picked up with a click. */
  lifted?: RogueId;
  /** For a details card: the key of the thing it is about (`view/detailsKey.ts`). */
  details?: (state: GameState) => string;
  /** What the other players are on, by the rogue they hold. */
  attention?: Scene["attention"] | ((state: GameState) => Scene["attention"]);
  /** What the player has picked up, dragged or held up by a click, and the place it is over, if any (`ui/acting.ts`). */
  taken?: (state: GameState) => {
    source: Source;
    how: Taken["how"];
    over?: Place["at"] | CellId;
  };
  /** What the player points at: a card, a room, an enemy, or an option itself (`ui/store.ts`). */
  pointing?: (state: GameState) => Partial<Pick<UiStore, "hover" | "over">>;
}

// ── Running an example ───────────────────────────────────────────────────────

/** Runs an example's steps through the engine, as the game store would, into a scene. Throws at a refused step. */
export function runExample(example: Example): { game: Game; scene: Scene } {
  const game = new Game(example.setup);
  if (!example.opening) game.keepHands();
  game.record = true;
  let rest: PlayedStep | null = null;
  let from = 0;
  example.steps.forEach((step, i) => {
    from = game.state.log.length;
    let command: Command;
    try {
      command = step(game);
      game.submit(command);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      throw new Error(`Step ${i + 1} of ${example.name}: ${message}`);
    }
    // As the game store does: what an answer came to rests beside what is asked next; a debug change keeps it.
    if (command.type === "choose") ({ rest } = playback(game, from));
  });
  const { online, attention, step: kind } = example;
  const seats = online?.seats ?? game.state.rogues.map((r) => r.id);
  // The step asked for, of those the screen shows this player of the last command.
  const played = playback(game, from).steps.filter((p) => {
    const own = ownStep(p.events);
    return own === null || seats.includes(own);
  });
  const at = kind ? played.find((p) => kindOf(p) === kind) : undefined;
  if (kind && !at) {
    const kinds = played.map((p) => kindOf(p)).join(", ");
    throw new Error(`${example.name}: the last command played no "${kind}" step (${kinds})`);
  }
  const shown: Shown = at
    ? { state: at.state, step: stepShown(1, at), rest: null }
    : { state: game.snapshot(), step: null, rest };
  const { state } = shown;
  const ui = typeof example.ui === "function" ? example.ui(state) : example.ui;
  const screen = onScreen(game, shown, seats);
  const scene = sceneOf(
    screen,
    {
      ...RESTING_UI,
      ...ui,
      ...(example.taken && { taken: takenIn(screen, example.taken(state)) }),
    },
    online ? { players: online.players } : null,
    typeof attention === "function" ? attention(state) : attention,
  );
  const pointed = example.pointing?.(state);
  const weighing = weighedOption(scene, {
    ...scene.ui,
    hover: null,
    over: null,
    pointing: pointed ? "pointer" : "cursor",
    ...pointed,
  });
  return { game, scene: { ...scene, weighing } };
}

/** An example's thing picked up, with everywhere it can go. */
function takenIn(
  screen: ReturnType<typeof onScreen>,
  { source, how, over }: ReturnType<NonNullable<Example["taken"]>>,
): Taken {
  const targets = targetsOf(screen, source);
  const at = targets.find(
    ({ place }) => place.at === over || (place.at === "cell" && place.cell === over),
  );
  if (over && !at) throw new Error(`It can't go to ${over}`);
  return { source, targets, how, over: at?.key ?? null };
}

// ── Steps ────────────────────────────────────────────────────────────────────

function pendingOption(
  game: Game,
  player: RogueId | null,
  what: string,
  match: (o: Option) => boolean,
): Command {
  const prompt = game.state.pending;
  if (!prompt) throw new Error("The game is over");
  const option = prompt.options.find((o) => (player === null || o.player === player) && match(o));
  if (!option) {
    const offered = prompt.options.map((o) => `${o.player}:${o.id}`).join(", ");
    throw new Error(`No option to ${what} in "${prompt.message}" (offered: ${offered})`);
  }
  return { type: "choose", player: option.player, option: option.id };
}

function uidOf(game: Game, rogue: RogueId, defId: string, zone: "hand" | "inPlay"): number {
  const r = game.state.rogues.find((x) => x.id === rogue);
  const uids = zone === "hand" ? r?.hand : r?.inPlay.map((c) => c.uid);
  const uid = uids?.find((u) => game.state.cards[u]?.defId === defId);
  if (uid === undefined)
    throw new Error(`${rogue} has no ${defId} ${zone === "hand" ? "in hand" : "in play"}`);
  return uid;
}

/** Answers with the option of this id. */
const choose =
  (player: RogueId, option: string): Step =>
  () => ({ type: "choose", player, option });

/** A debug change. */
const debug =
  (change: DebugChange): Step =>
  () => ({ type: "debug", change });

/** Plays a card from hand (on the turn, as a boost, or in a window). */
const play =
  (player: RogueId, defId: string): Step =>
  (game) => {
    const uid = uidOf(game, player, defId, "hand");
    return pendingOption(game, player, `play ${defId}`, (o) => o.kind === "play" && o.card === uid);
  };

/** Uses an ability of a card in play. */
const use =
  (player: RogueId, defId: string): Step =>
  (game) => {
    const uid = uidOf(game, player, defId, "inPlay");
    return pendingOption(
      game,
      player,
      `use ${defId}`,
      (o) => o.kind === "ability" && o.card === uid,
    );
  };

/** Answers a choice with the option that picks this card of the rogue's (in hand). */
const answerCard =
  (player: RogueId, defId: string): Step =>
  (game) => {
    const uid = uidOf(game, player, defId, "hand");
    return pendingOption(game, player, `pick ${defId}`, (o) => o.card === uid);
  };

/** Gives the choice waiting its one answer. */
const onlyAnswer: Step = (game) => {
  const prompt = game.state.pending;
  if (prompt?.kind !== "choice" || prompt.options.length !== 1)
    throw new Error(`"${prompt?.message}" isn't a choice with one answer`);
  return pendingOption(game, null, "answer", () => true);
};

/** Attacks, with the action, an enemy in the rogue's room. */
const attack =
  (player: RogueId): Step =>
  (game) =>
    pendingOption(game, player, "attack", (o) => o.kind === "attack");

/** Rolls the test waiting for its roll. */
const roll: Step = (game) => pendingOption(game, null, "roll", (o) => o.kind === "roll");

/** Passes the open window (the first rogue asked, unless one is named). */
const pass =
  (player?: RogueId): Step =>
  (game) =>
    pendingOption(
      game,
      player ?? game.state.pending?.players[0] ?? null,
      "pass",
      (o) => o.kind === "pass",
    );

/** Uses the rogue's own ability (Falo's). */
const ability =
  (player: RogueId): Step =>
  (game) =>
    pendingOption(game, player, "use their ability", (o) => o.kind === "rogueAbility");

/** Settles a rogue's opening hand, replacing these cards of it (none: they keep it). */
const replace =
  (player: RogueId, ...defIds: string[]): Step =>
  (game) => ({
    type: "choose",
    player,
    option: "replace",
    cards: defIds.map((defId) => uidOf(game, player, defId, "hand")),
  });

/** These cards of a rogue's opening hand, marked to be replaced. */
function marks(rogue: RogueId, ...defIds: string[]) {
  return (state: GameState): Partial<SceneUi> => {
    const hand = state.rogues.find((r) => r.id === rogue)?.hand ?? [];
    return { marked: hand.filter((uid) => defIds.includes(state.cards[uid]?.defId ?? "")) };
  };
}

const give = (rogue: RogueId, ...defIds: string[]): Step[] =>
  defIds.map((defId) => debug({ op: "giveCard", rogue, defId }));

/** Discards the top card of a rogue's deck. */
const discardTop =
  (rogue: RogueId): Step =>
  (game) => {
    const uid = game.state.rogues.find((r) => r.id === rogue)?.deck.at(-1) ?? -1;
    const defId = game.state.cards[uid]?.defId ?? "";
    return { type: "debug", change: { op: "discardCard", rogue, defId } };
  };

/** How many cards are left in Spider's deck once his opening hand is dealt. */
const SPIDERS_DECK = 25;

// ── Setups ───────────────────────────────────────────────────────────────────

/** Opening hands (and the draws after them) with no Fast cards, so no window opens unasked. */
const QUIET_DECKS: Record<string, string[]> = {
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
    "blood-lance",
    "hidden-cache",
    "transmutation",
    "arcane-focus",
    "invisibility",
    "knock",
    "lockpicks",
    "shiv",
  ],
  grav: [
    "transmutation",
    "invisibility",
    "lure",
    "arcane-focus",
    "knock",
    "blood-lance",
    "shiv",
    "hidden-cache",
  ],
};

/**
 * Fixed map: Barlo's Cell at A1, Holding Cells at C1, and passages A2 Empty
 * Hall, B2 Trapped Hallway, C2 Patrol Route, C4 Sudden Portcullis, D3 Empty
 * Hall, D4 Trapped Hallway.
 */
const FIXED_POOLS: Record<string, string[]> = {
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

/**
 * A game on the fixed map with quiet opening hands: Spider and Lydia unless
 * `rogues` says otherwise, Spider's turn, everyone in Cell Block A (B1).
 */
function quiet(
  options: { rogues?: RogueId[]; decks?: Record<string, string[]>; threats?: string[] } = {},
): GameSetup {
  return {
    seed: 1,
    rogues: options.rogues ?? ["spider", "lydia"],
    arrange: {
      decks: { ...QUIET_DECKS, ...options.decks },
      pools: FIXED_POOLS,
      ...(options.threats ? { threats: options.threats } : {}),
    },
  };
}

/**
 * The Warrens with quiet opening hands, everyone at the start (G4), and first of its threats those that
 * ask nothing, unless `threats` says otherwise. Each pool's locations fill its cells in order: Beggar's Row at F4, a Gambling Den at E5, a Bar at G5, and the
 * hideouts at B6, C2, D4 (the Pact Altar), F6 and G2.
 */
function warrens({
  rogues = ["spider", "lydia"],
  threats = Array<string>(4).fill("bar-the-exits"),
  bosses = ["harlowe", "kella", "seva", "mavic", "laris"],
}: {
  rogues?: RogueId[];
  threats?: string[];
  /** In the order they are found. */
  bosses?: string[];
} = {}): GameSetup {
  const copies = (id: string, n: number) => Array<string>(n).fill(id);
  return {
    seed: 1,
    scenario: "warrens",
    rogues,
    arrange: {
      decks: QUIET_DECKS,
      threats,
      bosses,
      pools: {
        alleys: [
          ...copies("nondescript-alley", 6),
          ...copies("busy-sidestreet", 4),
          ...copies("quiet-alley", 2),
          ...copies("shortcut", 2),
          ...copies("tight-squeeze", 2),
          ...copies("beggars-row", 4),
        ],
        storefronts: [
          "inn",
          "inn",
          "market",
          "market",
          "fence",
          "gambling-den",
          "fence",
          "gambling-den",
          "bar",
          "bar",
        ],
        hideouts: ["smugglers-den", "surgeon", "pact-altar", "safehouse", "gang-barracks"],
      },
    },
  };
}

/** Spider in a room of The Warrens, face up and unlocked. */
const foundAt = (cell: CellId): Step[] => [
  debug({ op: "reveal", cell }),
  debug({ op: "setLocks", cell, locks: 0 }),
  debug({ op: "placeRogue", rogue: "spider", cell }),
];

/** Two Urchins beside Spider, who has Loaded Dice in front of them. */
const AGAINST_SPIDER: Step[] = [
  ...foundAt("F4"),
  debug({ op: "spawnEnemy", defId: "urchin", cell: "F4" }),
  debug({ op: "spawnEnemy", defId: "urchin", cell: "F4" }),
  debug({ op: "giveDanger", rogue: "spider", defId: "loaded-dice" }),
];

/** Spider walks into the Smugglers Den (B6) and finds the boss there; `more` comes first. */
const findsBoss = (...more: DebugChange[]): Step[] => [
  ...more.map(debug),
  debug({ op: "reveal", cell: "C6" }),
  debug({ op: "setLocks", cell: "B6", locks: 0 }),
  debug({ op: "placeRogue", rogue: "spider", cell: "C6" }),
  choose("spider", "move:B6"),
];

const FOUR = ["spider", "lydia", "zara", "falo"];

/** Varick in the Trapped Hallway, with Spider in one room next to his and Lydia in another. */
const HUNTED_EQUALLY: Step[] = [
  debug({ op: "reveal", cell: "A2" }),
  debug({ op: "reveal", cell: "B2" }),
  debug({ op: "placeRogue", rogue: "lydia", cell: "A2" }),
  debug({ op: "spawnEnemy", defId: "varick", cell: "B2" }),
];

/** Every enemy in Jailbreak: the threat deck's seven, and Varick. */
const EVERY_ENEMY = [
  "imperial-guard",
  "imperial-guard",
  "imperial-guard",
  "imperial-official",
  "imperial-official",
  "shadow-servitor",
  "shadow-servitor",
  "varick",
];

/** Ends the turn of every rogue still to play this round, passing anything in the way, until the threat phase asks something. */
const endRound = (rogues: RogueId[]): Step[] => rogues.map((r) => choose(r, "endTurn"));

/** Spider draws Crack Under Pressure and fails its test by 4. */
const CRACKED: Step[] = [
  ...endRound(["spider", "lydia"]),
  debug({ op: "forceDice", values: [1, 2] }),
  roll,
];

/** Spider walks from one room, face up, into the next, which turns over. */
const intoRoom = (from: CellId, to: CellId): Step[] => [
  debug({ op: "placeRogue", rogue: "spider", cell: from }),
  debug({ op: "reveal", cell: from }),
  debug({ op: "setLocks", cell: from, locks: 0 }),
  debug({ op: "setLocks", cell: to, locks: 0 }),
  choose("spider", `move:${to}`),
];

/** Spider uses Lockpicks with two locked rooms in reach: which one is still to choose. */
const LOCKPICKS_WHERE: Step[] = [
  debug({ op: "placeRogue", rogue: "spider", cell: "C1" }),
  debug({ op: "setLocks", cell: "C2", locks: 2 }),
  play("spider", "lockpicks"),
  use("spider", "lockpicks"),
];

/** Cool Head is played on Spider's own discard pile, of six cards. */
const COOL_HEAD: Step[] = [
  ...["crowbar", "rusty-sword", "shiv", "lockpicks", "hidden-cache", "skillful"].map((defId) =>
    debug({ op: "discardCard", rogue: "spider", defId }),
  ),
  ...give("spider", "cool-head"),
  play("spider", "cool-head"),
  onlyAnswer,
];

/** Chokehold played on the one guard here: an action, its gear and the card itself are held at its roll. */
const CHOKEHOLD_WAITING: Step[] = [
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
  ...give("spider", "chokehold"),
  debug({ op: "setGear", rogue: "spider", value: 5 }),
  play("spider", "chokehold"),
  onlyAnswer,
];

/** Holding Cells asks Spider: gear, or an item from the deck. */
const GEAR_OR_ITEM: Step[] = [
  debug({ op: "placeRogue", rogue: "spider", cell: "C1" }),
  debug({ op: "reveal", cell: "C1" }),
  choose("spider", "location:take"),
];

/** Spider talks Barlo into coming along. */
const BARLO_JOINS: Step[] = [
  debug({ op: "placeRogue", rogue: "spider", cell: "A1" }),
  debug({ op: "reveal", cell: "A1" }),
  debug({ op: "forceDice", values: [6, 6] }),
  choose("spider", "location:convince"),
  choose("spider", "choice:mind"),
  roll,
];

/** These cards of a rogue's discard pile, marked. */
function marksInDiscard(rogue: RogueId, ...defIds: string[]) {
  return (state: GameState): Partial<SceneUi> => {
    const pile = state.rogues.find((r) => r.id === rogue)?.discard ?? [];
    return { marked: pile.filter((uid) => defIds.includes(state.cards[uid]?.defId ?? "")) };
  };
}

/** Spends all four of a rogue's actions, drawing cards. */
const spendTurn = (rogue: RogueId): Step[] =>
  Array.from({ length: 4 }, () => choose(rogue, "draw"));

/** Spider's four actions are spent, but Quick would move him for none. */
const FREE_LEFT: Step[] = [
  ...give("spider", "quick"),
  debug({ op: "setLocks", cell: "B1", locks: 0 }),
  ...spendTurn("spider"),
];

/** Spider and Lydia hold their turns, and Zara takes hers: the turn comes back to Spider. */
const HELD_ONCE: Step[] = [
  choose("spider", "hold"),
  choose("lydia", "hold"),
  choose("zara", "endTurn"),
];

/** The keyboard cursor on a card in a rogue's hand. */
function cursorOnHand(rogue: RogueId, defId: string) {
  return (state: GameState): Partial<SceneUi> => {
    const r = state.rogues.find((x) => x.id === rogue);
    const index = r?.hand.findIndex((u) => state.cards[u]?.defId === defId) ?? -1;
    return { cursor: { zone: "hand", index }, cursorVisible: true, device: "keyboard" };
  };
}

/** One of a rogue's cards, in hand or in play, picked up: dragged, over one of the places it can go or none, or held up by a click. */
function takes(
  rogue: RogueId,
  defId: string,
  over: Place["at"] | CellId | null = null,
  how: Taken["how"] = "drag",
): NonNullable<Example["taken"]> {
  return (state) => {
    const r = state.rogues.find((x) => x.id === rogue);
    const uids = [...(r?.hand ?? []), ...(r?.inPlay.map((c) => c.uid) ?? [])];
    const card = uids.find((u) => state.cards[u]?.defId === defId) ?? -1;
    return { source: { kind: "card", card }, how, ...(over && { over }) };
  };
}

/** One of the basic actions, the rogue's piece or the deck's top card, picked up. */
function takesUp(
  source: Exclude<Source, { kind: "card" }>,
  how: Taken["how"],
  over: Place["at"] | CellId | null = null,
): NonNullable<Example["taken"]> {
  return () => ({ source, how, ...(over && { over }) });
}

/** A turn with something to do of every kind: nine cards in hand, a guard here, locks to pick and rooms to go to. */
const FULL_TURN: Step[] = [
  debug({ op: "setGear", rogue: "spider", value: 9 }),
  ...give("spider", "smash-in-the-door", "hand-crossbow", "brute-force"),
  debug({ op: "setLocks", cell: "B1", locks: 0 }),
  debug({ op: "setLocks", cell: "B2", locks: 0 }),
  debug({ op: "setLocks", cell: "A2", locks: 2 }),
  debug({ op: "setLocks", cell: "C2", locks: 2 }),
  debug({ op: "reveal", cell: "B2" }),
  debug({ op: "placeRogue", rogue: "spider", cell: "B2" }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
];

/** Varick is here, and stops Spider picking locks: with Lockpicks, with Crowbar, with Knock or by hand. */
const VARICK_BLOCKS: Step[] = [
  debug({ op: "setGear", rogue: "spider", value: 9 }),
  ...give("spider", "knock", "brute-force", "skillful"),
  play("spider", "lockpicks"),
  play("spider", "crowbar"),
  debug({ op: "setGear", rogue: "spider", value: 6 }),
  debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
];

/** The keyboard cursor on one of a rogue's cards in play. */
function cursorOnTable(rogue: RogueId, defId: string) {
  return (state: GameState): Partial<SceneUi> => {
    const r = state.rogues.find((x) => x.id === rogue);
    const index = r?.inPlay.findIndex((c) => state.cards[c.uid]?.defId === defId) ?? -1;
    return { cursor: { zone: "table", index }, cursorVisible: true, device: "keyboard" };
  };
}

// ── Room ─────────────────────────────────────────────────────────────────────

/** Falo's They Went That Way on Varick has hidden him, from Varick and the guard beside him alike. */
const HIDDEN_BY_CARD: Step[] = [
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
  debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
  ...give("falo", "they-went-that-way"),
  play("falo", "they-went-that-way"),
  (game) =>
    pendingOption(game, "falo", "pick Varick", (o) =>
      game.state.enemies.some((e) => e.uid === o.enemy && e.defId === "varick"),
    ),
  debug({ op: "forceDice", values: [6, 6] }),
  roll,
];

/**
 * Lydia, first to act, has picked the last lock of Barlo's Cell from Empty
 * Hall: her next move this turn is free.
 */
const FREE_MOVE: Step[] = [
  debug({ op: "reveal", cell: "A2" }),
  debug({ op: "placeRogue", rogue: "lydia", cell: "A2" }),
  debug({ op: "setLocks", cell: "A1", locks: 1 }),
  debug({ op: "forceDice", values: [6, 5] }),
  choose("lydia", "pickLock:A1"),
  roll,
];

/** Lydia holds Lure, with a guard in the open room next to hers. */
const LURE_READY: Step[] = [
  debug({ op: "setLocks", cell: "B1", locks: 0 }),
  debug({ op: "reveal", cell: "B2" }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
  ...give("lydia", "lure"),
];

/** She has played it on the guard: neither can leave Cell Block A this round. */
const LURED: Step[] = [
  ...LURE_READY,
  play("lydia", "lure"),
  (game) => pendingOption(game, "lydia", "lure the guard", (o) => o.enemy !== undefined),
];

/** The same with Lydia hidden and Spider next door, whom the guard sees and would go to if it could. */
const LURED_AND_HIDDEN: Step[] = [
  debug({ op: "placeRogue", rogue: "spider", cell: "B2" }),
  ...LURED,
  debug({ op: "forceDice", values: [6, 6] }),
  choose("lydia", "sneak"),
  roll,
];

/** Lydia, with Silent Boots in play, has moved into Patrol Route, where a guard is. */
const BOOTS_MOVED: Step[] = [
  debug({ op: "setLocks", cell: "B1", locks: 0 }),
  debug({ op: "reveal", cell: "B2" }),
  debug({ op: "reveal", cell: "C2" }),
  debug({ op: "placeRogue", rogue: "lydia", cell: "B2" }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "C2" }),
  play("lydia", "silent-boots"),
  choose("lydia", "move:C2"),
];

/** Whisper has played Hidden Cache, on the action only an event can spend: their other four are untouched. */
const EVENT_PLAYED: Step[] = [play("whisper", "hidden-cache")];

/** Whisper can play Blood Lance, with Varick in the room. */
const LANCE_IN_HAND: Step[] = [
  debug({ op: "setGear", rogue: "whisper", value: 5 }),
  debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
];

/** Whisper's Blood Lance is on a guard and waits to be rolled: nothing has come of it yet. */
const LANCE_WAITING: Step[] = [...LANCE_IN_HAND, play("whisper", "blood-lance"), onlyAnswer];

/** Grav, hidden in Cell Block A with Spider, and a guard next door that sees Spider. */
const WARDED: Step[] = [
  debug({ op: "setGear", rogue: "grav", value: 5 }),
  debug({ op: "setLocks", cell: "B1", locks: 0 }),
  debug({ op: "reveal", cell: "B2" }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
  play("grav", "invisibility"),
  debug({ op: "forceDice", values: [6, 6] }),
  roll,
];

/** Grav has made 5 gear with Transmutation, and its test waits for the end of the turn. */
const TRANSMUTED: Step[] = [play("grav", "transmutation")];

/** Zara tries to convince Barlo in his cell, and is asked with which stat. */
const CONVINCE_BARLO: Step[] = [
  debug({ op: "placeRogue", rogue: "zara", cell: "A1" }),
  debug({ op: "reveal", cell: "A1" }),
  choose("zara", "location:convince"),
];

/** A guard's attack at the end of the round kills Spider. */
const SPIDER_KILLED: Step[] = [
  debug({ op: "setHealth", rogue: "spider", value: 1 }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
  ...endRound(["spider", "lydia"]),
];

/** The room of a player who holds Lydia, and watches a partner play Spider. */
const WATCHING: NonNullable<Example["online"]> = {
  seats: ["lydia"],
  players: [{ name: "Alex", seats: ["spider"] }],
};

/** The partner who plays Spider is holding something over this. */
const spiderOn = (on: Attention): Scene["attention"] => ({ spider: { player: "a", on } });

const ROOM: Example[] = [
  {
    name: "warded",
    about: "Grav hidden: the mark on a room that enemies can't enter or leave meanwhile",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: WARDED,
    cell: "B1",
  },
  {
    name: "kept-out",
    about: "The guard next door to it: it sees Spider in there, and doesn't show a move",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: WARDED,
    cell: "B2",
  },
  {
    name: "face-down",
    about: "A passage not yet explored: its back",
    setup: quiet(),
    steps: [],
    cell: "C2",
  },
  {
    name: "face-down-cell",
    about: "A prison cell not yet explored: the Prison Cell back, with its lock",
    setup: quiet(),
    steps: [],
    cell: "A1",
  },
  {
    name: "revealed",
    about: "The same passage turned face up",
    setup: quiet(),
    steps: [debug({ op: "reveal", cell: "C2" })],
    cell: "C2",
  },
  {
    name: "sudden-portcullis",
    about: "Sudden Portcullis once revealed: its On Reveal still says where its locks came from",
    setup: quiet(),
    steps: intoRoom("D4", "C4"),
    cell: "C4",
  },
  {
    name: "barracks",
    about: "The longest text: Barracks revealed, its On Reveal, its action and two guards",
    setup: quiet(),
    steps: intoRoom("D4", "E4"),
    cell: "E4",
  },
  {
    name: "no-locks",
    about: "A revealed room with no locks",
    setup: quiet(),
    steps: [debug({ op: "reveal", cell: "A2" })],
    cell: "A2",
  },
  {
    name: "one-lock",
    about: "One lock",
    setup: quiet(),
    steps: [debug({ op: "reveal", cell: "A2" }), debug({ op: "setLocks", cell: "A2", locks: 1 })],
    cell: "A2",
  },
  {
    name: "four-locks",
    about: "Four locks, on a room with a rule of its own: the Cell Block Gate",
    setup: quiet(),
    steps: [],
    cell: "D2",
  },
  {
    name: "many-locks",
    about: "More locks than fit: eight and a count",
    setup: quiet(),
    steps: [debug({ op: "setLocks", cell: "D2", locks: 11 })],
    cell: "D2",
  },
  {
    name: "one-rogue",
    about: "One rogue, not the one whose turn it is",
    setup: quiet(),
    steps: [debug({ op: "placeRogue", rogue: "lydia", cell: "D2" })],
    cell: "D2",
  },
  {
    name: "two-rogues",
    about: "Two rogues, neither on their turn",
    setup: quiet({ rogues: FOUR }),
    steps: [
      debug({ op: "placeRogue", rogue: "lydia", cell: "D2" }),
      debug({ op: "placeRogue", rogue: "zara", cell: "D2" }),
    ],
    cell: "D2",
  },
  {
    name: "four-rogues",
    about: "Four rogues at the start, one on their turn",
    setup: quiet({ rogues: FOUR }),
    steps: [],
    cell: "B1",
  },
  {
    name: "hidden-rogue",
    about: "A hidden rogue (dashed) beside an enemy",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "sneak"),
      roll,
    ],
    cell: "B1",
  },
  {
    name: "enemy",
    about: "An Imperial Guard",
    setup: quiet(),
    steps: [debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D2" })],
    cell: "D2",
  },
  {
    name: "several-enemies",
    about: "Three enemies in one room",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "D3" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "D3" }),
      debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "D3" }),
    ],
    cell: "D3",
  },
  {
    name: "varick",
    about: "Varick in the Front Office",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "B4" }),
      debug({ op: "spawnEnemy", defId: "varick", cell: "B4" }),
    ],
    cell: "B4",
  },
  {
    name: "rogues-and-enemies",
    about: "Two rogues and two enemies together",
    setup: quiet(),
    steps: [
      debug({ op: "placeRogue", rogue: "spider", cell: "D2" }),
      debug({ op: "placeRogue", rogue: "lydia", cell: "D2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D2" }),
      debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "D2" }),
    ],
    cell: "D2",
  },
  {
    name: "hidden-by-card",
    about: "They Went That Way on Varick hid Falo: both enemies ignore him, and will attack Spider",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: HIDDEN_BY_CARD,
    cell: "B1",
  },
  {
    name: "enemy-moves",
    about: "A guard next door sees the rogues in Cell Block A: it will move there and attack them",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
    ],
    cell: "B2",
  },
  {
    name: "enemy-hunts",
    about: "Varick two rooms from the rogues: he will move toward them, and attack nobody yet",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "C2" }),
      debug({ op: "spawnEnemy", defId: "varick", cell: "C2" }),
    ],
    cell: "C2",
  },
  {
    name: "enemy-hunts-either",
    about: "Varick between two rogues equally near: he will go to the one he picked, and attack",
    setup: quiet(),
    steps: HUNTED_EQUALLY,
    cell: "B2",
  },
  {
    name: "enemies-move",
    about:
      "Four enemies in the Trapped Hallway see rogues in three rooms around it: each will go to one of them and attack",
    setup: quiet({ rogues: FOUR }),
    steps: [
      debug({ op: "reveal", cell: "B2" }),
      debug({ op: "reveal", cell: "A2" }),
      debug({ op: "reveal", cell: "C2" }),
      debug({ op: "placeRogue", rogue: "lydia", cell: "A2" }),
      debug({ op: "placeRogue", rogue: "zara", cell: "C2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
    ],
    cell: "B2",
  },
  {
    name: "kept",
    about: "Lure keeps Lydia and the guard it brought in Cell Block A until the round ends",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    cell: "B1",
  },
  {
    name: "enemies-move-down",
    about: "Three enemies in the Trapped Hallway all move down, to the rogues in the room below",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "B2" }),
      debug({ op: "reveal", cell: "C2" }),
      debug({ op: "placeRogue", rogue: "spider", cell: "C2" }),
      debug({ op: "placeRogue", rogue: "lydia", cell: "C2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
    ],
    cell: "B2",
  },
  {
    name: "stacked-enemies",
    about: "Four rogues and six enemies: too many for a row, so identical enemies share a token",
    setup: quiet({ rogues: FOUR }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "B1" }),
    ],
    cell: "B1",
  },
  {
    name: "two-shadows",
    about: "Both Grasping Shadows attached to one room",
    setup: quiet({ threats: ["grasping-shadows", "grasping-shadows"] }),
    steps: [
      debug({ op: "placeRogue", rogue: "spider", cell: "D2" }),
      debug({ op: "placeRogue", rogue: "lydia", cell: "D2" }),
      ...endRound(["spider", "lydia"]),
    ],
    cell: "D2",
  },
  {
    name: "most-pieces",
    about:
      "The most a room can hold: four rogues (Spider hidden), every enemy, 12 locks (two Heightened Security), both Grasping Shadows",
    setup: quiet({
      rogues: FOUR,
      threats: [
        "grasping-shadows",
        "grasping-shadows",
        "heightened-security",
        "heightened-security",
      ],
    }),
    steps: [
      ...endRound(FOUR),
      ...EVERY_ENEMY.map((defId) => debug({ op: "spawnEnemy", defId, cell: "B1" })),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "sneak"),
      roll,
    ],
    cell: "B1",
  },
  {
    name: "most-text",
    about:
      "The Barracks at its fullest: its rules and action, four rogues (Spider hidden), every enemy, both Grasping Shadows",
    setup: quiet({
      rogues: FOUR,
      threats: [
        "grasping-shadows",
        "grasping-shadows",
        "heightened-security",
        "heightened-security",
      ],
    }),
    steps: [
      debug({ op: "reveal", cell: "E4" }),
      ...FOUR.map((rogue) => debug({ op: "placeRogue", rogue, cell: "E4" })),
      ...endRound(FOUR),
      ...EVERY_ENEMY.map((defId) => debug({ op: "spawnEnemy", defId, cell: "E4" })),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "sneak"),
      roll,
    ],
    cell: "E4",
  },
  {
    name: "crowded",
    about:
      "Four rogues and five enemies: too many for a row, so the two Guards stack and all eight tokens shrink",
    setup: quiet({ rogues: FOUR }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
    ],
    cell: "B1",
  },
  {
    name: "grasping-shadows",
    about: "Grasping Shadows attached, drawn as a threat",
    setup: quiet({ threats: ["grasping-shadows", "imperial-official"] }),
    steps: [
      debug({ op: "placeRogue", rogue: "spider", cell: "D2" }),
      ...endRound(["spider", "lydia"]),
    ],
    cell: "D2",
  },
  {
    name: "acting-rogue",
    about: "The room of the rogue whose turn it is",
    setup: quiet(),
    steps: [debug({ op: "setLocks", cell: "B1", locks: 0 })],
    cell: "B1",
  },
  {
    name: "actionable",
    about: "Something to do here: a move (Cell Block A unlocked)",
    setup: quiet(),
    steps: [debug({ op: "setLocks", cell: "B1", locks: 0 })],
    cell: "B2",
  },
  {
    name: "aimed-at",
    about: "Spider's piece is picked up, and this is a room it can go to",
    setup: quiet(),
    steps: FULL_TURN,
    taken: takesUp({ kind: "rogue", rogue: "spider" }, "click"),
    cell: "B1",
  },
  {
    name: "aimed-over",
    about: "Spider's piece is dragged over this room",
    setup: quiet(),
    steps: FULL_TURN,
    taken: takesUp({ kind: "rogue", rogue: "spider" }, "drag", "B1"),
    cell: "B1",
  },
  {
    name: "aimed-elsewhere",
    about: "Spider's piece is picked up, and can't go here: the room is locked",
    setup: quiet(),
    steps: FULL_TURN,
    taken: takesUp({ kind: "rogue", rogue: "spider" }, "click"),
    cell: "C2",
  },
  {
    name: "chained",
    about: "Lydia's piece is picked up, and only Lure keeps her from this open room",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    taken: takesUp({ kind: "rogue", rogue: "lydia" }, "click"),
    cell: "B2",
  },
  {
    name: "enemy-aimed-at",
    about: "Attack is picked up: the guard here is what it goes on",
    setup: quiet(),
    steps: FULL_TURN,
    taken: takesUp({ kind: "action", rogue: "spider", action: "attack" }, "click"),
    cell: "B2",
  },
  {
    name: "cursor",
    about: "The keyboard cursor on it",
    setup: quiet(),
    steps: [debug({ op: "setLocks", cell: "B1", locks: 0 })],
    ui: { cursor: { zone: "map", cell: "B2" }, cursorVisible: true, device: "keyboard" },
    cell: "B2",
  },
  {
    name: "choice-target",
    about: 'Smash in the Door: "Smash which door?" picks this room',
    setup: quiet(),
    steps: [
      ...give("spider", "smash-in-the-door"),
      debug({ op: "setLocks", cell: "B2", locks: 2 }),
      play("spider", "smash-in-the-door"),
    ],
    cell: "B2",
  },
  {
    name: "choice-target-focused",
    about: "The same, with the keyboard cursor on this room's answer",
    setup: quiet(),
    steps: [
      ...give("spider", "smash-in-the-door"),
      debug({ op: "setLocks", cell: "B2", locks: 2 }),
      play("spider", "smash-in-the-door"),
    ],
    ui: (state) => ({
      menuIndex: state.pending?.options.findIndex((o) => o.cell === "B2") ?? 0,
      cursorVisible: true,
      device: "keyboard",
    }),
    cell: "B2",
  },
  {
    name: "cell-block-action",
    about: "Cell Block A with its action available (no locks left)",
    setup: quiet(),
    steps: [
      debug({ op: "setLocks", cell: "B1", locks: 0 }),
      debug({ op: "placeRogue", rogue: "lydia", cell: "B2" }),
    ],
    cell: "B1",
  },
  {
    name: "choice-odds",
    about: "Lockpicks asks where, with two locked rooms: the one next door",
    setup: quiet(),
    steps: LOCKPICKS_WHERE,
    cell: "C2",
  },
  {
    name: "choice-odds-here",
    about: "Lockpicks asks where, with two locked rooms: the one he is in",
    setup: quiet(),
    steps: LOCKPICKS_WHERE,
    cell: "C1",
  },
  {
    name: "choice-odds-enemies",
    about: "The Shiv asks which enemy: three in the room answer it",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" }),
      debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "B1" }),
      play("spider", "shiv"),
      use("spider", "shiv"),
    ],
    cell: "B1",
  },
  {
    name: "own-action-odds",
    about: "Barlo's Cell on Zara's turn: its action can be taken",
    setup: quiet({ rogues: ["zara", "spider"] }),
    steps: [
      debug({ op: "placeRogue", rogue: "zara", cell: "A1" }),
      debug({ op: "reveal", cell: "A1" }),
    ],
    cell: "A1",
  },
  {
    name: "two-watchers",
    about:
      "Two partners holding something over one room: Spider's player, whose turn it is, and Zara's",
    setup: quiet({ rogues: ["spider", "lydia", "zara"] }),
    steps: [],
    cell: "B1",
    online: {
      seats: ["lydia"],
      players: [
        { name: "Alex", seats: ["spider"] },
        { name: "Sarah", seats: ["zara"] },
      ],
    },
    attention: {
      ...spiderOn({ kind: "location", cell: "B1" }),
      zara: { player: "b", on: { kind: "location", cell: "B1" } },
    },
  },
  {
    name: "cell-block-used",
    about: "Cell Block A with its action already used this turn",
    setup: quiet(),
    steps: [
      debug({ op: "setLocks", cell: "B1", locks: 0 }),
      debug({ op: "placeRogue", rogue: "lydia", cell: "B2" }),
      choose("spider", "location:scrounge"),
    ],
    cell: "B1",
  },
  {
    name: "warrens-action",
    about: "Beggar's Row with its action available",
    setup: warrens(),
    steps: foundAt("F4"),
    cell: "F4",
  },
  {
    name: "warrens-found",
    about: "The Warrens with every room found, so all its art shows",
    setup: warrens(),
    steps: getScenario("warrens").cells.flatMap((c) =>
      "pool" in c ? [debug({ op: "reveal", cell: c.cell })] : [],
    ),
    cell: "D4",
  },
  {
    name: "warrens-crowd",
    about:
      "The Warrens' criminals in one alley with Razor Wire on it, and what Spider can do about each",
    setup: warrens(),
    steps: [
      ...foundAt("F4"),
      debug({ op: "attachDanger", cell: "F4", defId: "razor-wire" }),
      ...["urchin", "street-tough", "street-tough", "hit-man"].map((defId) =>
        debug({ op: "spawnEnemy", defId, cell: "F4" }),
      ),
      debug({ op: "giveDanger", rogue: "spider", defId: "best-served-cold" }),
    ],
    cell: "F4",
  },
  {
    name: "warrens-boss",
    about:
      "Spider finds Seva in a hideout, and has paid once to subvert them: a dot for each time it takes",
    setup: warrens({ bosses: ["seva"] }),
    steps: [
      ...findsBoss({ op: "setGear", rogue: "spider", value: 9 }),
      choose("spider", "enemy:seva:subvert"),
    ],
    cell: "B6",
  },
  {
    name: "warrens-boss-four",
    about: "Kella with four rogues in the game: 20 health, too much left to subvert",
    setup: warrens({ rogues: FOUR, bosses: ["kella"] }),
    steps: findsBoss(),
    cell: "B6",
  },
  {
    name: "warrens-hideout",
    about: "A hideout nobody has found yet, locked",
    setup: warrens(),
    steps: [],
    cell: "D4",
  },
];

// ── The "now" box ────────────────────────────────────────────────────────────

/** Spider kills an Imperial Official in Cell Block A. */
const HUMAN_KILLED: Step[] = [
  debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" }),
  debug({ op: "forceDice", values: [6, 6] }),
  attack("spider"),
  roll,
];

/** The pointer on a card in a rogue's hand or in play. */
function onCard(rogue: RogueId, defId: string) {
  return (state: GameState) => {
    const r = state.rogues.find((x) => x.id === rogue);
    const uids = [...(r?.hand ?? []), ...(r?.inPlay ?? []).map((c) => c.uid)];
    const card = uids.find((uid) => state.cards[uid]?.defId === defId);
    if (card === undefined) throw new Error(`${rogue} has no ${defId}`);
    return { hover: { kind: "card" as const, card } };
  };
}

/** The pointer on an option itself: an answer's button. */
const onOption = (id: string) => () => ({ over: id });

/** The nth enemy on the map, under the pointer. */
function onEnemy(n: number) {
  return ({ enemies }: GameState) => {
    const e = enemies[n];
    if (!e) throw new Error(`No enemy ${n}`);
    return { hover: { kind: "enemy" as const, enemy: e.uid } };
  };
}

/** Spider's turn with a guard here, and his Shiv and Lockpicks in play. */
const TOOLS_OUT: Step[] = [
  debug({ op: "setGear", rogue: "spider", value: 10 }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
  debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "B1" }),
  play("spider", "shiv"),
  play("spider", "lockpicks"),
];

/** Spider's lock pick waits, with boosts in hand and in play. */
const BOOSTS_LIT: Step[] = [
  ...give("spider", "good-luck-charm", "skillful", "finesse"),
  debug({ op: "setGear", rogue: "spider", value: 10 }),
  play("spider", "good-luck-charm"),
  choose("spider", "pickLock:B1"),
];

/** A lock pick that stopped 2 short, with All According to Plan in hand. */
const TWO_SHORT: Step[] = [
  ...give("spider", "all-according-to-plan"),
  debug({ op: "setGear", rogue: "spider", value: 5 }),
  debug({ op: "forceDice", values: [2, 2] }),
  choose("spider", "pickLock:B1"),
  roll,
];

/** What is being weighed: the roll it would be, or what it would do to the one that waits. */
const PROPOSALS: Example[] = [
  {
    name: "propose-action",
    about: "Pick lock dragged over the room Spider is in: the roll it would be",
    setup: quiet(),
    steps: [],
    taken: takesUp({ kind: "action", rogue: "spider", action: "pickLock" }, "drag", "B1"),
  },
  {
    name: "propose-over-result",
    about: "The same with the last roll's result still showing: what is weighed covers it",
    setup: quiet(),
    steps: [debug({ op: "forceDice", values: [6, 5] }), choose("spider", "pickLock:B1"), roll],
    pointing: onOption("pickLock:B1"),
  },
  {
    name: "propose-card",
    about: "Pointing at Lockpicks in play: the roll it would lead to",
    setup: quiet(),
    steps: TOOLS_OUT,
    pointing: onCard("spider", "lockpicks"),
  },
  {
    name: "propose-sneak",
    about: "Sneak held up by a click, with one place to go: the roll to become hidden",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: BOOTS_MOVED,
    taken: takesUp({ kind: "action", rogue: "lydia", action: "sneak" }, "click"),
  },
  {
    name: "propose-boots",
    about: "Pointing at Silent Boots once Lydia has moved: the Sneak they let her make",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: BOOTS_MOVED,
    pointing: onCard("lydia", "silent-boots"),
  },
  {
    name: "propose-uniform",
    about: "Pointing at the Stolen Uniform: a Sneak that adds Mind",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: [
      ...give("lydia", "stolen-uniform"),
      debug({ op: "setGear", rogue: "lydia", value: 10 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      play("lydia", "stolen-uniform"),
    ],
    pointing: onCard("lydia", "stolen-uniform"),
  },
  {
    name: "propose-crossbow",
    about: "Pointing at the Hand Crossbow with a guard next door: an attack with Dexterity",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: [
      ...LURE_READY,
      debug({ op: "setGear", rogue: "lydia", value: 10 }),
      play("lydia", "hand-crossbow"),
    ],
    pointing: onCard("lydia", "hand-crossbow"),
  },
  {
    name: "propose-lure",
    about: "Pointing at Lure, which rolls nothing: the turn as it is",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURE_READY,
    pointing: onCard("lydia", "lure"),
  },
  {
    name: "propose-card-targets",
    about: "Pointing at the Shiv with two kinds of enemy here: each one's roll",
    setup: quiet(),
    steps: TOOLS_OUT,
    pointing: onCard("spider", "shiv"),
  },
  {
    name: "propose-two-ways",
    about: "Pointing at Barlo's action, which asks Mind or Might: each way's roll",
    setup: quiet({ rogues: ["zara", "spider"] }),
    steps: [
      debug({ op: "placeRogue", rogue: "zara", cell: "A1" }),
      debug({ op: "reveal", cell: "A1" }),
    ],
    pointing: onOption("location:convince"),
  },
  {
    name: "propose-nothing",
    about: "Pointing at Hidden Cache, which rolls nothing: the turn as it is",
    setup: quiet(),
    steps: [debug({ op: "setGear", rogue: "spider", value: 10 })],
    pointing: onCard("spider", "hidden-cache"),
  },
  {
    name: "propose-enemy",
    about:
      "The Shiv asks which enemy, with the pointer on the servitor: the question, and its roll",
    setup: quiet(),
    steps: [...TOOLS_OUT, use("spider", "shiv")],
    pointing: onEnemy(1),
  },
  {
    name: "propose-boost",
    about: "Pointing at Skillful while the roll waits: what it would add, and the chance then",
    setup: quiet(),
    steps: BOOSTS_LIT,
    pointing: onCard("spider", "skillful"),
  },
  {
    name: "propose-boost-one",
    about:
      "Pointing at the Good Luck Charm while the roll waits: a single point, with its +1 on it",
    setup: quiet(),
    steps: BOOSTS_LIT,
    pointing: onCard("spider", "good-luck-charm"),
  },
  {
    name: "propose-boost-extra",
    about: "Pointing at Finesse while the roll waits: a better chance, and one more lock",
    setup: quiet(),
    steps: BOOSTS_LIT,
    pointing: onCard("spider", "finesse"),
  },
  {
    name: "propose-rescue",
    about: "Pointing at All According to Plan after a roll 2 short: it would reach the mark",
    setup: quiet(),
    steps: TWO_SHORT,
    pointing: onCard("spider", "all-according-to-plan"),
  },
  {
    name: "propose-rescue-less",
    about: "Pointing at Sleight of Hand after a bad roll: still short, for less damage",
    setup: quiet({ threats: ["hail-of-arrows", "heightened-security"] }),
    steps: [
      ...give("spider", "sleight-of-hand"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      debug({ op: "placeRogue", rogue: "spider", cell: "A1" }),
      ...endRound(["spider", "lydia"]),
      debug({ op: "forceDice", values: [1, 2] }),
      roll,
    ],
    pointing: onCard("spider", "sleight-of-hand"),
  },
  {
    name: "card-longest-name",
    about: "Crack Under Pressure beside the box, its test waiting",
    setup: quiet({ threats: ["crack-under-pressure", "heightened-security"] }),
    steps: endRound(["spider", "lydia"]),
  },
  {
    name: "propose-attack-longest",
    about: "Pointing at Attack Varick, the longest name an action has",
    setup: quiet(),
    steps: [debug({ op: "spawnEnemy", defId: "varick", cell: "B1" })],
    pointing: ({ enemies }) => ({ over: `attack:${enemies[0]?.uid}` }),
  },
  {
    name: "double-ones",
    about: "Double 1s with enough added to reach what it needs: it fails all the same",
    setup: quiet(),
    steps: [
      ...give("spider", "good-luck-charm", "skillful", "brute-force"),
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      debug({ op: "forceDice", values: [1, 1] }),
      play("spider", "good-luck-charm"),
      choose("spider", "pickLock:B1"),
      play("spider", "skillful"),
      use("spider", "good-luck-charm"),
      roll,
    ],
  },
];

const NOW: Example[] = [
  {
    name: "propose-spell",
    about:
      "Pointing at Blood Lance in hand: its roll, with the card itself only where the hand shows it",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: LANCE_IN_HAND,
    pointing: onCard("whisper", "blood-lance"),
  },
  {
    name: "spell-waiting",
    about: "Blood Lance waits to be rolled, with the card beside the box",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: LANCE_WAITING,
  },
  {
    name: "spell-ahead",
    about: "It is rolled, and does what it does ahead of the dice",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: [...LANCE_WAITING, debug({ op: "forceDice", values: [1, 2] }), roll],
    step: "ahead",
  },
  {
    name: "spell-failed",
    about: "The dice fail: the spell worked all the same, and this is what it costs",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: [...LANCE_WAITING, debug({ op: "forceDice", values: [1, 2] }), roll],
  },
  {
    name: "spell-discards",
    about: "Invisibility failed: hidden, for the top five cards of the deck",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: [play("whisper", "invisibility"), debug({ op: "forceDice", values: [1, 2] }), roll],
  },
  {
    name: "owed-turn",
    about: "Grav's turn, with Transmutation's test to come as it ends",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: TRANSMUTED,
  },
  {
    name: "owed-due",
    about: "The turn has ended, and the test is due",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: [...TRANSMUTED, choose("grav", "endTurn")],
  },
  {
    name: "event-action-left",
    about: "Whisper's turn with only the action for an event left",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: spendTurn("whisper"),
  },
  {
    name: "enemies-held-back",
    about: "Enemies move, and the one a hidden Grav keeps out doesn't: who, and why",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: [...WARDED, ...endRound(["grav", "spider"])],
    step: "noMove",
  },
  ...PROPOSALS,
  {
    name: "opening",
    about: "The opening hands: Spider's, with nothing marked, so the button keeps the hand",
    setup: quiet(),
    steps: [],
    opening: true,
  },
  {
    name: "opening-marked",
    about: "The opening hands: two of Spider's cards marked to be replaced",
    setup: quiet(),
    steps: [],
    opening: true,
    ui: marks("spider", "shiv", "hidden-cache"),
  },
  {
    name: "opening-other-hand",
    about: "The opening hands, holding both rogues: Spider's is settled, Lydia's is next",
    setup: quiet(),
    steps: [replace("spider")],
    opening: true,
  },
  {
    name: "opening-waiting",
    about: "The opening hands, settled by this player (Lydia): waiting for Spider's",
    setup: quiet(),
    steps: [replace("lydia", "shiv")],
    opening: true,
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "step-hand-replaced",
    about:
      "Spider's two replacements are in: waits for his player, who has Lydia's hand still to settle",
    setup: quiet(),
    steps: [replace("spider", "shiv", "hidden-cache")],
    opening: true,
    step: "handReplaced",
  },
  {
    name: "turn",
    about: "The start of Spider's turn: nothing to resolve, so no box",
    setup: quiet(),
    steps: [],
  },
  {
    name: "turn-hold",
    about: "The turn back with Spider, who held it: he may hold again, with Lydia still to act",
    setup: quiet({ rogues: ["spider", "lydia", "zara"] }),
    steps: HELD_ONCE,
  },
  {
    name: "turn-hold-not-yours",
    about: "The same, for a player holding Lydia: no box, and nothing on Spider's plate to press",
    setup: quiet({ rogues: ["spider", "lydia", "zara"] }),
    steps: HELD_ONCE,
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider", "zara"] }] },
  },
  {
    name: "turn-last",
    about: "The last rogue left to act: no Hold, with nobody to pass the turn to",
    setup: quiet(),
    steps: [choose("spider", "endTurn")],
  },
  {
    name: "turn-actions-spent",
    about: "Spider's turn with two actions spent",
    setup: quiet(),
    steps: [choose("spider", "draw"), choose("spider", "draw")],
  },
  {
    name: "turn-nothing-left",
    about: "All four actions spent and nothing free to do: End turn stands out",
    setup: quiet(),
    steps: spendTurn("spider"),
  },
  {
    name: "turn-nothing-left-not-yours",
    about: "The same, for a player holding Lydia: no box, and nothing on Spider's plate to press",
    setup: quiet(),
    steps: spendTurn("spider"),
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "turn-free-left",
    about: "All four actions spent, with Quick still to play for none",
    setup: quiet(),
    steps: FREE_LEFT,
  },
  {
    name: "turn-free-left-not-yours",
    about: "The same, for a player holding Lydia",
    setup: quiet(),
    steps: FREE_LEFT,
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "result-last-action",
    about: "The roll that spent Spider's last action: its result, with the turn still his to end",
    setup: quiet(),
    steps: [
      ...spendTurn("spider").slice(1),
      debug({ op: "forceDice", values: [6, 5] }),
      choose("spider", "pickLock:B1"),
      roll,
    ],
  },
  {
    name: "turn-not-yours",
    about: "Holding Lydia while Spider only takes his turn: no box",
    setup: quiet(),
    steps: [],
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "damage-window",
    about: "A guard's attack on Spider, with Dodge to answer it: the guard, 1 damage, and Pass",
    setup: quiet(),
    steps: [
      ...give("spider", "dodge"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      ...endRound(["spider", "lydia"]),
    ],
  },
  {
    name: "enemy-drawn",
    about: "An Imperial Guard drawn as a threat, with Not Today to cancel it: its card, and Pass",
    setup: quiet({ threats: ["imperial-guard", "imperial-official"] }),
    steps: [...give("spider", "not-today"), ...endRound(["spider", "lydia"])],
  },
  {
    name: "attack",
    about: "An attack waiting for its roll: the guard it is against, what it needs and the chance",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      (game) => pendingOption(game, "spider", "attack", (o) => o.kind === "attack"),
    ],
  },
  {
    name: "step-enemy-moves",
    about: "A step that passes on a timer: a guard moves into the rogues' room",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
      ...endRound(["spider", "lydia"]),
    ],
    step: "enemyMoved",
  },
  {
    name: "step-enemy-attacks",
    about: "A step that passes on a timer: the guard attacks Spider, with the health it cost him",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
      ...endRound(["spider", "lydia"]),
    ],
    step: "enemyAttacked",
  },
  {
    name: "step-attack-leaving",
    about: "A step that passes on a timer: Spider walks out on the guard, which attacks first",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "setLocks", cell: "B1", locks: 0 }),
      debug({ op: "setLocks", cell: "B2", locks: 0 }),
      choose("spider", "move:B2"),
    ],
    step: "enemyAttacked",
  },
  {
    name: "step-alarm",
    about: "A step that passes on a timer: the Alarm rises",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [...endRound(["spider", "lydia"])],
    step: "alarm",
  },
  {
    name: "step-alarm-threshold",
    about: "The Alarm reached 10, and Varick arrives: waits for whoever draws first",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [debug({ op: "setAlarm", value: 9 }), ...endRound(["spider", "lydia"])],
    step: "threshold",
  },
  {
    name: "step-alarm-all-killed",
    about: "The Alarm reached 20, which killed both rogues: waits for the first of them",
    setup: quiet({ threats: ["heightened-security", "heightened-security"] }),
    // Past 10 first, so that Varick is in play already.
    steps: [9, 19].flatMap((value) => [
      debug({ op: "setAlarm", value }),
      ...endRound(["spider", "lydia"]),
    ]),
    step: "threshold",
  },
  {
    name: "step-alarm-hideout",
    about: "The Warrens' Alarm reached 8: a hideout is revealed, with more locks on it",
    setup: warrens(),
    steps: [debug({ op: "setAlarm", value: 7 }), ...endRound(["spider", "lydia"])],
    step: "threshold",
  },
  {
    name: "step-alarm-more-threats",
    about: "The Warrens' Alarm reached 24: two threat cards each from now on",
    setup: warrens(),
    steps: [7, 15, 23].flatMap((value) => [
      debug({ op: "setAlarm", value }),
      ...endRound(["spider", "lydia"]),
    ]),
    step: "threshold",
  },
  {
    name: "choice-hideout",
    about: "Beggar's Row asks which hideout to reveal",
    setup: warrens(),
    steps: [...foundAt("F4"), choose("spider", "location:ask")],
  },
  {
    name: "choice-pay-off",
    about: "Spider pays a Street Tough to leave: which one is picked on the map",
    setup: warrens(),
    steps: [
      ...foundAt("F4"),
      debug({ op: "spawnEnemy", defId: "street-tough", cell: "F4" }),
      debug({ op: "spawnEnemy", defId: "street-tough", cell: "F4" }),
      choose("spider", "enemy:street-tough:pay-off"),
    ],
  },
  {
    name: "test-worse-odds",
    about: "Two Urchins and Loaded Dice against Spider's roll, before it is made",
    setup: warrens(),
    steps: [...AGAINST_SPIDER, choose("spider", "sneak")],
  },
  {
    name: "result-worse-odds",
    about: "The same roll made: Loaded Dice takes 3 off a 2 and a 5, and each Urchin 1",
    setup: warrens(),
    steps: [
      ...AGAINST_SPIDER,
      choose("spider", "sneak"),
      debug({ op: "forceDice", values: [2, 5] }),
      roll,
    ],
  },
  {
    name: "result-two-graves",
    about: "Spider's attack hurt a Hit Man, and Dig Two Graves hurt Spider",
    setup: warrens(),
    steps: [
      ...foundAt("F4"),
      debug({ op: "spawnEnemy", defId: "hit-man", cell: "F4" }),
      debug({ op: "giveDanger", rogue: "spider", defId: "dig-two-graves" }),
      (game) => choose("spider", `attack:${game.state.enemies[0]?.uid}`)(game),
      debug({ op: "forceDice", values: [6, 5] }),
      roll,
    ],
  },
  {
    name: "step-razor-wire",
    about: "Razor Wire hurts Spider on the way out of its room",
    setup: warrens(),
    steps: [
      ...foundAt("F4"),
      debug({ op: "attachDanger", cell: "F4", defId: "razor-wire" }),
      choose("spider", "move:G4"),
    ],
    step: "dangerActed",
  },
  {
    name: "step-second-move",
    about: "Best Served Cold takes a card for Spider's second move",
    setup: warrens(),
    steps: [
      ...foundAt("F4"),
      debug({ op: "giveDanger", rogue: "spider", defId: "best-served-cold" }),
      choose("spider", "move:G4"),
      choose("spider", "move:F4"),
    ],
    step: "dangerActed",
  },
  {
    name: "step-turned-around",
    about: "Turned Around moves Spider two rooms, past a Street Tough's blow",
    setup: warrens({ rogues: ["spider"], threats: ["turned-around"] }),
    steps: [
      debug({ op: "reveal", cell: "E4" }),
      debug({ op: "setHealth", rogue: "spider", value: 8 }),
      debug({ op: "spawnEnemy", defId: "street-tough", cell: "G4" }),
      choose("spider", "endTurn"),
    ],
    step: "threat",
  },
  {
    name: "test-no-stat",
    about: "The Gambling Den's roll, which no stat is added to",
    setup: warrens(),
    steps: [...foundAt("E5"), choose("spider", "location:gamble")],
  },
  {
    name: "step-threat",
    about:
      "Heightened Security, which asks nothing, with what it did: waits for Spider, who drew it",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [...endRound(["spider", "lydia"])],
    step: "threat",
  },
  {
    name: "step-threat-result",
    about: "Hail of Arrows resolved, its test's outcome: waits for Spider, who rolled it",
    setup: quiet({ threats: ["hail-of-arrows", "heightened-security"] }),
    steps: [...endRound(["spider", "lydia"]), debug({ op: "forceDice", values: [1, 2] }), roll],
    step: "result",
  },
  {
    name: "rest-reveal-locks",
    about:
      "Sudden Portcullis revealed: its On Reveal and the locks it added rest while Spider goes on",
    setup: quiet(),
    steps: intoRoom("D4", "C4"),
  },
  {
    name: "rest-reveal-guard",
    about: "Patrol Route revealed: the guard it brought in is on the map, so the box says nothing",
    setup: quiet(),
    steps: intoRoom("D2", "C2"),
  },
  {
    name: "rest-reveal-guards",
    about:
      "Barracks revealed: the two guards that appeared are on the map, so the box says nothing",
    setup: quiet(),
    steps: intoRoom("D4", "E4"),
  },
  {
    name: "rest-reveal-varick",
    about: "Front Office revealed: guards are Hunters now, Varick arrives, and Spider goes on",
    setup: quiet(),
    steps: intoRoom("C4", "B4"),
  },
  {
    name: "rest-reveal-hunters",
    about:
      "Front Office revealed once Varick has appeared: guards are Hunters now, and that is all",
    setup: quiet(),
    steps: [debug({ op: "spawnEnemy", defId: "varick", cell: "A1" }), ...intoRoom("C4", "B4")],
  },
  {
    name: "test-barlo",
    about:
      "Barlo picks a lock for Spider, who brings him along: 1 gear and no action, and he exhausts",
    setup: quiet(),
    steps: [...BARLO_JOINS, use("spider", "barlo"), choose("spider", "choice:A1")],
  },
  {
    name: "result-before-choice",
    about:
      "Chokehold defeated the guard: its result passes on a timer, before the choice to spare it",
    setup: quiet(),
    steps: [...CHOKEHOLD_WAITING, debug({ op: "forceDice", values: [6, 6] }), roll],
    step: "result",
  },
  {
    name: "choice-spare",
    about: "The choice that follows: whether to spare the guard",
    setup: quiet(),
    steps: [...CHOKEHOLD_WAITING, debug({ op: "forceDice", values: [6, 6] }), roll],
  },
  {
    name: "step-result-killed",
    about: "A failed attack that got Spider killed: waits for Spider's player, before Lydia's turn",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
      debug({ op: "setHealth", rogue: "spider", value: 1 }),
      attack("spider"),
      debug({ op: "forceDice", values: [1, 2] }),
      roll,
    ],
    step: "result",
  },
  {
    name: "result-objective-lost",
    about:
      "Spider killed an Imperial Official: only the roll, since Value of Life is lost on its card",
    setup: quiet(),
    steps: HUMAN_KILLED,
  },
  {
    name: "result-before-turn",
    about:
      "Sprained Ankle's test at the end of Spider's turn: its result passes, before Lydia's turn",
    setup: quiet(),
    steps: [
      debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" }),
      choose("spider", "endTurn"),
      debug({ op: "forceDice", values: [6, 5] }),
      roll,
    ],
    step: "result",
  },
  {
    name: "step-deck-lost",
    about: "Crack Under Pressure failed: three cards of Spider's deck are in the discard pile",
    setup: quiet({ threats: ["crack-under-pressure", "heightened-security"] }),
    steps: CRACKED,
    step: "result",
  },
  {
    name: "step-deck-lost-partner",
    about: "The same when Spider is a partner's, with nothing to press",
    setup: quiet({ threats: ["crack-under-pressure", "heightened-security"] }),
    steps: CRACKED,
    step: "result",
    online: { seats: ["lydia"], players: [{ name: "Sarah", seats: ["spider"] }] },
  },
  {
    name: "step-threat-after-result",
    about: "Hail of Arrows once Dodge has been passed: the damage it did, waiting for Spider",
    setup: quiet({ threats: ["hail-of-arrows", "heightened-security"] }),
    steps: [
      ...give("spider", "dodge"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      ...endRound(["spider", "lydia"]),
      debug({ op: "forceDice", values: [1, 2] }),
      roll,
      pass("spider"),
    ],
    step: "threat",
  },
  {
    name: "step-waiting-for",
    about:
      "Spider drew Heightened Security, as Lydia's player sees it: his already, so no Waiting for",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [...endRound(["spider", "lydia"])],
    step: "threat",
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "step-no-player",
    about: "The same once Spider's player has gone: it waits for him, and nobody holds him",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [...endRound(["spider", "lydia"])],
    step: "threat",
    online: { seats: ["lydia"], players: [] },
  },
  {
    name: "step-death-no-player",
    about: "Spider died, and his player has gone: the game waits for someone to take his seat",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: SPIDER_KILLED,
    step: "death",
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: [] }] },
  },
  {
    name: "step-threshold-test",
    about: "Whisper failed Knock and the Alarm reached 10: what that set off, told after the roll",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: [
      ...give("whisper", "knock"),
      debug({ op: "setGear", rogue: "whisper", value: 5 }),
      debug({ op: "setAlarm", value: 9 }),
      play("whisper", "knock"),
      choose("whisper", "choice:B1"),
      debug({ op: "forceDice", values: [1, 2] }),
      roll,
    ],
    step: "threshold",
  },
  {
    name: "step-threshold-waiting-for",
    about: "The Alarm brought Varick in, as Lydia's player sees it: Spider draws first",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [debug({ op: "setAlarm", value: 9 }), ...endRound(["spider", "lydia"])],
    step: "threshold",
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "step-death",
    about: "A guard's attack killed Spider: told by itself, and waits for his player",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: SPIDER_KILLED,
    step: "death",
  },
  {
    name: "rest-partner-turn",
    about: "Sudden Portcullis on Lydia's screen: what it did rests while Spider goes on",
    setup: quiet(),
    steps: intoRoom("D4", "C4"),
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "step-refresh",
    about: "A step that passes on a timer: the next round's Refresh",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [...endRound(["spider", "lydia"])],
    step: "refresh",
  },
  {
    name: "step-nothing",
    about: "A step that passes on a timer: no enemy to move",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [...endRound(["spider", "lydia"])],
    step: "noMove",
  },
  {
    name: "step-phase-end",
    about: "The end of the player phase: Grasping Shadows hurts both rogues in its room",
    setup: quiet({ threats: ["grasping-shadows", "heightened-security"] }),
    steps: [...endRound(["spider", "lydia"]), ...endRound(["spider", "lydia"])],
    step: "phaseEnd",
  },
  {
    name: "step-phase-end-last-death",
    about: "Grasping Shadows kills the last rogue: told before the game is over",
    setup: quiet({ rogues: ["spider"], threats: ["grasping-shadows"] }),
    steps: [
      ...endRound(["spider"]),
      debug({ op: "setHealth", rogue: "spider", value: 2 }),
      ...endRound(["spider"]),
    ],
    step: "phaseEnd",
  },
  {
    name: "step-refresh-last-death",
    about: "Fatigue kills the last rogue at Refresh: told before the game is over",
    setup: quiet({ rogues: ["spider"], threats: ["heightened-security"] }),
    steps: [
      debug({ op: "setHealth", rogue: "spider", value: 1 }),
      ...Array.from({ length: SPIDERS_DECK }, () => discardTop("spider")),
      ...endRound(["spider"]),
    ],
    step: "refresh",
  },
  {
    name: "test",
    about: "A lock pick waiting for its roll, nothing to boost it: Roll, and Back beside it",
    setup: quiet(),
    steps: [choose("spider", "pickLock:B1")],
  },
  {
    name: "test-held",
    about:
      "Chokehold waits for its roll: its card is held, named in the sum and not in the discard pile",
    setup: quiet(),
    steps: CHOKEHOLD_WAITING,
  },
  {
    name: "test-held-not-yours",
    about: "The same on a partner's screen, with no Back",
    setup: quiet(),
    steps: CHOKEHOLD_WAITING,
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "test-partner",
    about: "A partner's roll waits: what they could still add from what they have in play",
    setup: quiet(),
    steps: BOOSTS_LIT,
    online: WATCHING,
  },
  {
    name: "test-no-player",
    about: "Spider's roll waits, and nobody holds him",
    setup: quiet(),
    steps: [choose("spider", "pickLock:B1")],
    online: { seats: ["lydia"], players: [] },
  },
  {
    name: "test-room-own",
    about: "A room's own test, named after the room: Trapped Hallway on entering it",
    setup: quiet(),
    steps: [debug({ op: "setLocks", cell: "B1", locks: 0 }), choose("spider", "move:B2")],
  },
  {
    name: "test-boosted",
    about: "Skillful added as a boost, with the Good Luck Charm in play",
    setup: quiet(),
    steps: [
      ...give("spider", "good-luck-charm", "skillful"),
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      play("spider", "good-luck-charm"),
      choose("spider", "pickLock:B1"),
      play("spider", "skillful"),
    ],
  },
  {
    name: "test-round-bonus",
    about: "Two Masterstrokes played this round: the sum names each",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      ...[1, 2].flatMap(() => [...give("spider", "masterstroke"), play("spider", "masterstroke")]),
      choose("spider", "pickLock:B1"),
    ],
  },
  {
    name: "test-lent-stat",
    about: "A lock pick with the Crowbar: the sum says whose Might it adds",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      play("spider", "crowbar"),
      use("spider", "crowbar"),
      onlyAnswer,
    ],
  },
  {
    name: "test-plus-ones",
    about:
      "Falo attacks with +1 Might and three charms: four single points, each with its +1 on it",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [
      ...give("falo", "good-luck-charm", "good-luck-charm", "good-luck-charm"),
      debug({ op: "setGear", rogue: "falo", value: 10 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      play("falo", "good-luck-charm"),
      play("falo", "good-luck-charm"),
      play("falo", "good-luck-charm"),
      (game) => pendingOption(game, "falo", "attack", (o) => o.kind === "attack"),
      ...[1, 2, 3].map(
        (): Step => (game) => pendingOption(game, "falo", "a charm", (o) => o.kind === "ability"),
      ),
    ],
  },
  {
    name: "test-covered",
    about: "Skillful twice: what Spider brings reaches the mark already, at 97%",
    setup: quiet(),
    steps: [
      ...give("spider", "skillful", "skillful"),
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      choose("spider", "pickLock:B1"),
      play("spider", "skillful"),
      play("spider", "skillful"),
    ],
  },
  {
    name: "success",
    about: "A lock pick that succeeded, and what it did",
    setup: quiet(),
    steps: [debug({ op: "forceDice", values: [6, 5] }), choose("spider", "pickLock:B1"), roll],
  },
  {
    name: "failure",
    about: "A lock pick that failed",
    setup: quiet(),
    steps: [debug({ op: "forceDice", values: [1, 2] }), choose("spider", "pickLock:B1"), roll],
  },
  {
    name: "result-cursor-on-card",
    about:
      "A result resting on Spider's turn, with the cursor on a card in hand, which Enter acts on",
    setup: quiet(),
    steps: [debug({ op: "forceDice", values: [6, 5] }), choose("spider", "pickLock:B1"), roll],
    ui: (state) => ({ ...cursorOnHand("spider", "crowbar")(state), device: "keyboard" }),
  },
  {
    name: "choice",
    about: 'First Aid: "Treat whom?" with two wounded rogues',
    setup: quiet(),
    steps: [
      debug({ op: "setHealth", rogue: "spider", value: 5 }),
      debug({ op: "setHealth", rogue: "lydia", value: 3 }),
      ...give("spider", "first-aid"),
      play("spider", "first-aid"),
    ],
  },
  {
    name: "choice-one-room",
    about: "Lockpicks with one lock in reach: still asked where, with the one room ringed",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 9 }),
      play("spider", "lockpicks"),
      use("spider", "lockpicks"),
    ],
  },
  {
    name: "choice-lure",
    about: "Lure asks which enemy to move, by its token, or none",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED.slice(0, -1),
  },
  {
    name: "choice-one-enemy",
    about: "A Shiv with one enemy here: still asked which",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 9 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      play("spider", "shiv"),
      use("spider", "shiv"),
    ],
  },
  {
    name: "choice-one-card",
    about: "Encumbered with one item in play: still asked which to discard",
    setup: quiet({ threats: ["encumbered", "heightened-security"] }),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 9 }),
      play("spider", "shiv"),
      ...endRound(["spider", "lydia"]),
      debug({ op: "forceDice", values: [1, 2] }),
      roll,
    ],
  },
  {
    name: "choice-one-rogue",
    about: "First Aid with one wounded rogue: still asked whom, with their one button",
    setup: quiet(),
    steps: [
      debug({ op: "setHealth", rogue: "spider", value: 5 }),
      ...give("spider", "first-aid"),
      play("spider", "first-aid"),
    ],
  },
  {
    name: "choice-odds",
    about: "Convince Barlo with Mind or Might: a button for each",
    setup: quiet({ rogues: ["zara", "spider"] }),
    steps: CONVINCE_BARLO,
  },
  {
    name: "choice-odds-pointed",
    about: "The same, pointing at Might: its roll is in the box, over the same buttons",
    setup: quiet({ rogues: ["zara", "spider"] }),
    steps: CONVINCE_BARLO,
    ui: { menuIndex: 1 },
    pointing: ({ pending }) => ({
      over: pending?.options.find((o) => o.label === "Might")?.id ?? null,
    }),
  },
  {
    name: "pass-odds",
    about: "Raise the Alarm drawn, with Not Today in hand: Pass leads to the card's test",
    setup: quiet({ threats: ["raise-the-alarm", "heightened-security"] }),
    steps: [
      ...give("spider", "not-today"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      ...endRound(["spider", "lydia"]),
    ],
  },
  {
    name: "choice-buttons",
    about: 'First Aid: "Heal or treat an injury?", answers with nothing to click, so buttons',
    setup: quiet(),
    steps: [
      debug({ op: "setHealth", rogue: "spider", value: 5 }),
      debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" }),
      ...give("spider", "first-aid"),
      play("spider", "first-aid"),
      choose("spider", "choice:spider"),
    ],
  },
  {
    name: "threat-window",
    about: "A threat drawn: only Pass, and Not Today lit in hand",
    setup: quiet({ threats: ["hail-of-arrows", "imperial-official"] }),
    steps: [...give("spider", "not-today"), ...endRound(["spider", "lydia"])],
  },
  {
    name: "threat-test",
    about: "Hail of Arrows beside the box, its test waiting for the roll",
    setup: quiet({ threats: ["hail-of-arrows", "imperial-official"] }),
    steps: [...endRound(["spider", "lydia"])],
  },
  {
    name: "roll-landing",
    about: "The dice of a failed roll, landed, before anyone is asked to answer it",
    setup: quiet(),
    steps: [
      ...give("spider", "all-according-to-plan"),
      debug({ op: "forceDice", values: [2, 3] }),
      choose("spider", "pickLock:B1"),
      roll,
    ],
    step: "roll",
  },
  {
    name: "after-roll",
    about: "All According to Plan: a window after a failed roll",
    setup: quiet(),
    steps: [
      ...give("spider", "all-according-to-plan"),
      debug({ op: "forceDice", values: [2, 3] }),
      choose("spider", "pickLock:B1"),
      roll,
    ],
  },
  {
    name: "after-roll-passed",
    about: "The same roll after Spider passes: the failure is final",
    setup: quiet(),
    steps: [
      ...give("spider", "all-according-to-plan"),
      debug({ op: "forceDice", values: [2, 3] }),
      choose("spider", "pickLock:B1"),
      roll,
      pass("spider"),
    ],
  },
  {
    name: "falo-offered",
    about: "Falo's test, which his own ability can boost",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [choose("falo", "pickLock:B1")],
  },
  {
    name: "falo-used",
    about: "Falo discarded a card for +2",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [choose("falo", "pickLock:B1"), ability("falo"), answerCard("falo", "lure")],
  },
  {
    name: "zara-damage",
    about: "Zara attacks while hidden: her +1 damage",
    setup: quiet({ rogues: ["zara", "spider"] }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("zara", "sneak"),
      roll,
      (game) => pendingOption(game, "zara", "attack", (o) => o.kind === "attack"),
    ],
  },
  {
    name: "boosts-most",
    about: "Extreme: a lock pick with six boosts, Falo's own ability among them",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [
      ...give("falo", "good-luck-charm", "finesse", "skillful", "skillful"),
      debug({ op: "setGear", rogue: "falo", value: 20 }),
      play("falo", "good-luck-charm"),
      play("falo", "lockpicks"),
      use("falo", "lockpicks"),
      onlyAnswer,
      play("falo", "finesse"),
      play("falo", "skillful"),
      play("falo", "skillful"),
      use("falo", "good-luck-charm"),
      ability("falo"),
      answerCard("falo", "lure"),
    ],
  },
  {
    name: "round-to-play",
    about:
      "A turn with a lock to pick, and a round whose threats are a danger that asks for a roll, then a guard",
    setup: quiet({ threats: ["hail-of-arrows", "imperial-guard"] }),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      ...give("spider", "masterstroke", "skillful"),
      play("spider", "masterstroke"),
      debug({ op: "forceDice", values: [1, 3] }),
    ],
  },
  {
    name: "threat-boosts",
    about: "Extreme: Hail of Arrows, its test with four boosts",
    setup: quiet({
      rogues: ["falo", "spider"],
      threats: ["hail-of-arrows", "imperial-official"],
    }),
    steps: [
      ...give("falo", "good-luck-charm", "skillful", "skillful"),
      debug({ op: "setGear", rogue: "falo", value: 20 }),
      play("falo", "good-luck-charm"),
      ...endRound(["falo", "spider"]),
      play("falo", "skillful"),
      play("falo", "skillful"),
      use("falo", "good-luck-charm"),
      ability("falo"),
      answerCard("falo", "lure"),
    ],
  },
  {
    name: "choice-longest",
    about:
      "Extreme: Falo's discard for +2 from a 16-card hand: answered on the cards, so only Back",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [
      ...give(
        "falo",
        "all-according-to-plan",
        "smash-in-the-door",
        "good-luck-charm",
        "silent-boots",
        "brute-force",
        "first-aid",
        "finesse",
        "not-today",
        "chokehold",
        "skillful",
      ),
      choose("falo", "pickLock:B1"),
      ability("falo"),
    ],
  },
  {
    name: "choice-pile",
    about: "Cool Head asks for up to three cards of the discard pile, two marked in its list",
    setup: quiet(),
    steps: COOL_HEAD,
    ui: marksInDiscard("spider", "lockpicks", "hidden-cache"),
  },
  {
    name: "choice-pile-none",
    about: "Cool Head with nothing marked",
    setup: quiet(),
    steps: COOL_HEAD,
  },
  {
    name: "choice-deck",
    about: "Holding Cells: 4 gear on a button, or an item picked in the deck's list",
    setup: quiet(),
    steps: GEAR_OR_ITEM,
  },
  {
    name: "choice-focused",
    about:
      "First Aid's choice with its second answer, Lydia's button, highlighted for the keyboard",
    setup: quiet(),
    steps: [
      debug({ op: "setHealth", rogue: "spider", value: 5 }),
      debug({ op: "setHealth", rogue: "lydia", value: 3 }),
      ...give("spider", "first-aid"),
      play("spider", "first-aid"),
    ],
    ui: { menuIndex: 1, cursorVisible: true, device: "keyboard" },
  },
];

// ── The band: cards in play and in hand ──────────────────────────────────────

const BAND: Example[] = [
  {
    name: "event-action",
    about: "Whisper's turn: four actions, and one more, a diamond, for an event",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: [],
  },
  {
    name: "event-action-spent",
    about: "The same once an event has been played: the diamond has gone first",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: EVENT_PLAYED,
  },
  {
    name: "event-action-held",
    about: "The same with a Spell waiting to be rolled: the diamond is held",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: LANCE_WAITING,
  },
  {
    name: "event-action-last",
    about: "Only the diamond is left: events can be played, and nothing else",
    setup: quiet({ rogues: ["whisper", "spider"] }),
    steps: spendTurn("whisper"),
  },
  {
    name: "owed",
    about: "Grav's plate with a test waiting for the end of the turn",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: TRANSMUTED,
  },
  {
    name: "plate-acting",
    about: "Spider's plate on his turn: two actions left, an item and an injury in play",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 6 }),
      play("spider", "lockpicks"),
      choose("spider", "draw"),
      debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" }),
    ],
    rogue: "spider",
  },
  {
    name: "plate-waiting",
    about: "Lydia's plate while Spider acts: her pips rest dimmed",
    setup: quiet(),
    steps: [debug({ op: "setGear", rogue: "lydia", value: 3 })],
    rogue: "lydia",
  },
  {
    name: "plate-free-move",
    about: "Lydia took a room's last lock: her next move this turn costs no action",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: FREE_MOVE,
    rogue: "lydia",
  },
  {
    name: "plate-kept",
    about: "Lure keeps Lydia in her room until the round ends",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    rogue: "lydia",
  },
  {
    name: "boots-before-move",
    about: "Silent Boots on Lydia's turn before she has moved: not yet",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: BOOTS_MOVED.slice(0, -1),
    ui: cursorOnTable("lydia", "silent-boots"),
  },
  {
    name: "boots-moved",
    about: "The same once she has moved: they can be used",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: BOOTS_MOVED,
    ui: cursorOnTable("lydia", "silent-boots"),
  },
  {
    name: "plate-low",
    about: "Spider's plate at 2 health, in a row of three in play and a hand of eleven",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 20 }),
      play("spider", "crowbar"),
      play("spider", "rusty-sword"),
      play("spider", "shiv"),
      ...give(
        "spider",
        "all-according-to-plan",
        "good-luck-charm",
        "silent-boots",
        "brute-force",
        "first-aid",
        "finesse",
        "not-today",
        "skillful",
        "masterstroke",
      ),
      debug({ op: "setGear", rogue: "spider", value: 4 }),
      debug({ op: "setHealth", rogue: "spider", value: 2 }),
    ],
    rogue: "spider",
  },
  {
    name: "opening",
    about: "Spider's opening hand: every card can be marked",
    setup: quiet(),
    steps: [],
    opening: true,
  },
  {
    name: "opening-marked",
    about: "Spider's opening hand with two cards marked to be replaced",
    setup: quiet(),
    steps: [],
    opening: true,
    ui: marks("spider", "shiv", "hidden-cache"),
  },
  {
    name: "opening-replaced",
    about: "Spider's hand after replacing two cards: the new ones outlined",
    setup: quiet(),
    steps: [replace("spider", "shiv", "hidden-cache")],
    opening: true,
    step: "handReplaced",
  },
  {
    name: "ready",
    about: "Spider's opening hand on his turn: every card ready",
    setup: quiet(),
    steps: [],
  },
  {
    name: "full-turn",
    about: "A full turn: seven cards in hand, held in a fan, and all three actions ready",
    setup: quiet(),
    steps: FULL_TURN,
  },
  {
    name: "eleven-cards",
    about: "Eleven cards in hand, the longest names among them: they overlap, never smaller",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 9 }),
      ...give(
        "spider",
        "all-according-to-plan",
        "they-went-that-way",
        "smash-in-the-door",
        "plans-within-plans",
        "good-luck-charm",
        "hand-crossbow",
        "cool-head",
        "chokehold",
      ),
      play("spider", "lockpicks"),
      play("spider", "shiv"),
    ],
  },
  {
    name: "uses",
    about:
      "Items' uses: Lockpicks with three of four left, Good Luck Charm exhausted with two of three",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 9 }),
      ...give("spider", "good-luck-charm", "hand-crossbow"),
      play("spider", "lockpicks"),
      play("spider", "good-luck-charm"),
      debug({ op: "forceDice", values: [5, 5] }),
      use("spider", "lockpicks"),
      onlyAnswer,
      use("spider", "good-luck-charm"),
      roll,
    ],
  },
  {
    name: "chained",
    about: "Varick stops Spider picking locks: two items in play, a card in hand and the action",
    setup: quiet(),
    steps: VARICK_BLOCKS,
  },
  {
    name: "chained-read",
    about: "One of them grown under the cursor: its box says who stops it",
    setup: quiet(),
    steps: VARICK_BLOCKS,
    ui: cursorOnTable("spider", "lockpicks"),
  },
  {
    name: "held-up",
    about:
      "Crowbar held up by a click: the cards in play are where it goes, and a second click does it",
    setup: quiet(),
    steps: [],
    taken: takes("spider", "crowbar", null, "click"),
    ui: (state) => ({ ...cursorOnHand("spider", "crowbar")(state), device: "mouse" }),
  },
  {
    name: "action-held-up",
    about: "Sneak held up by a click: a second click does it",
    setup: quiet(),
    steps: FULL_TURN,
    taken: takesUp({ kind: "action", rogue: "spider", action: "sneak" }, "click"),
  },
  {
    name: "ending",
    about: "End turn pressed with actions left: it asks to be pressed again",
    setup: quiet(),
    steps: [],
    ui: { ending: true },
  },
  {
    name: "scrap-over",
    about: "Spider with no gear drags Shiv onto the discard pile, to scrap it",
    setup: quiet(),
    steps: [debug({ op: "setGear", rogue: "spider", value: 0 })],
    taken: takes("spider", "shiv", "discard"),
  },
  {
    name: "draw-over",
    about: "Spider drags the deck's top card into his hand, to draw it",
    setup: quiet(),
    steps: [],
    taken: takesUp({ kind: "deck", rogue: "spider" }, "drag", "hand"),
  },
  {
    name: "drag-item",
    about: "Spider drags Crowbar: it can go into play, or be scrapped on the discard pile",
    setup: quiet(),
    steps: [],
    taken: takes("spider", "crowbar"),
  },
  {
    name: "waiting",
    about: "Fast cards waiting: threat, attack, any test, a roll",
    setup: quiet(),
    steps: give("spider", "not-today", "brute-force", "skillful", "all-according-to-plan"),
    ui: cursorOnHand("spider", "brute-force"),
  },
  {
    name: "waiting-lydia",
    about: "Lydia's Fast cards waiting: a lock pick, incoming damage",
    setup: quiet(),
    steps: give("lydia", "finesse", "dodge"),
    rogue: "lydia",
    ui: cursorOnHand("lydia", "dodge"),
  },
  {
    name: "blocked-gear",
    about: "Blocked: not enough gear",
    setup: quiet(),
    steps: [debug({ op: "setGear", rogue: "spider", value: 0 })],
    ui: cursorOnHand("spider", "crowbar"),
  },
  {
    name: "blocked-condition",
    about: "Blocked: First Aid with nobody wounded",
    setup: quiet(),
    steps: give("spider", "first-aid"),
    ui: cursorOnHand("spider", "first-aid"),
  },
  {
    name: "blocked-not-your-turn",
    about: "Blocked: Lydia's hand on Spider's turn",
    setup: quiet(),
    steps: [],
    rogue: "lydia",
    ui: cursorOnHand("lydia", "hand-crossbow"),
  },
  {
    name: "blocked-no-actions",
    about: "Blocked: no actions left (Lydia's Quick can still be played)",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: [
      ...give("lydia", "quick"),
      debug({ op: "setLocks", cell: "B1", locks: 0 }),
      ...spendTurn("lydia"),
    ],
    ui: cursorOnHand("lydia", "hand-crossbow"),
  },
  {
    name: "blocked-turn-phase",
    about: "Blocked: a test is waiting for its roll",
    setup: quiet(),
    steps: [choose("spider", "pickLock:B1")],
    ui: cursorOnHand("spider", "crowbar"),
  },
  {
    name: "detail-mode",
    about: "Detail mode: the rules' wording under the card",
    setup: quiet(),
    steps: give("spider", "first-aid"),
    ui: (state) => ({ ...cursorOnHand("spider", "first-aid")(state), detailMode: true }),
  },
  {
    name: "item-ready",
    about: "An item whose ability can be used now: Lockpicks on the turn",
    setup: quiet(),
    steps: [play("spider", "lockpicks")],
    ui: cursorOnTable("spider", "lockpicks"),
  },
  {
    name: "item-exhausted",
    about: "An item used and exhausted: the Good Luck Charm after a boost",
    setup: quiet(),
    steps: [
      ...give("spider", "good-luck-charm"),
      play("spider", "good-luck-charm"),
      choose("spider", "pickLock:B1"),
      use("spider", "good-luck-charm"),
      roll,
    ],
    ui: cursorOnTable("spider", "good-luck-charm"),
  },
  {
    name: "four-items",
    about: "Four cards in play and the rest in hand",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 20 }),
      play("spider", "crowbar"),
      play("spider", "rusty-sword"),
      play("spider", "shiv"),
      play("spider", "lockpicks"),
    ],
    rogue: "spider",
  },
  {
    name: "injury",
    about: "Sprained Ankle in play beside an item",
    setup: quiet(),
    steps: [
      play("spider", "lockpicks"),
      debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" }),
    ],
    rogue: "spider",
  },
  {
    name: "falo-ability",
    about: "Falo's ability among his cards in play, lit: it can boost his test",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [choose("falo", "pickLock:B1")],
  },
  {
    name: "held",
    about: "Chokehold waits for its roll: an action and its gear are held, not spent",
    setup: quiet(),
    steps: CHOKEHOLD_WAITING,
  },
  {
    name: "held-spent",
    about:
      "The same once it is rolled: the action and the gear are spent, and the card is discarded",
    setup: quiet(),
    steps: [...CHOKEHOLD_WAITING, debug({ op: "forceDice", values: [5, 4] }), roll],
  },
  {
    name: "held-item",
    about: "Lockpicks asks which lock: an action and one of its uses are held",
    setup: quiet(),
    steps: LOCKPICKS_WHERE,
  },
  {
    name: "odds-boosts",
    about: "A lock pick waits for its roll: two boosts lit",
    setup: quiet(),
    steps: [
      ...give("spider", "good-luck-charm", "skillful"),
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      play("spider", "good-luck-charm"),
      choose("spider", "pickLock:B1"),
    ],
  },
  {
    name: "odds-no-change",
    about:
      "The same with Skillful added, at the most a chance can be: the charm would change nothing, and Finesse would only take one more lock",
    setup: quiet(),
    steps: [
      ...give("spider", "good-luck-charm", "skillful", "finesse"),
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      play("spider", "good-luck-charm"),
      choose("spider", "pickLock:B1"),
      play("spider", "skillful"),
    ],
  },
  {
    name: "odds-turn",
    about: "Spider's turn with a guard here: the Shiv and Lockpicks in play are lit",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      play("spider", "shiv"),
      play("spider", "lockpicks"),
    ],
  },
  {
    name: "odds-falo",
    about: "Falo's ability lit at his own test",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: [choose("falo", "pickLock:B1")],
  },
  {
    name: "odds-after-roll",
    about: "A lock pick rolled 2 short: All According to Plan would make it",
    setup: quiet(),
    steps: [
      ...give("spider", "all-according-to-plan"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      debug({ op: "forceDice", values: [2, 2] }),
      choose("spider", "pickLock:B1"),
      roll,
    ],
  },
  {
    name: "odds-after-roll-double-ones",
    about:
      "A boosted lock pick rolled double 1s, 1 short: All According to Plan can be played, and changes nothing",
    setup: quiet(),
    steps: [
      ...give("spider", "all-according-to-plan", "skillful"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      debug({ op: "forceDice", values: [1, 1] }),
      choose("spider", "pickLock:B1"),
      play("spider", "skillful"),
      roll,
    ],
  },
  {
    name: "odds-after-roll-less",
    about: "Hail of Arrows missed by 6: Sleight of Hand would still miss, for 1 damage, not 2",
    setup: quiet({ threats: ["hail-of-arrows", "heightened-security"] }),
    steps: [
      ...give("spider", "all-according-to-plan", "sleight-of-hand"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      debug({ op: "placeRogue", rogue: "spider", cell: "A1" }),
      ...endRound(["spider", "lydia"]),
      debug({ op: "forceDice", values: [1, 2] }),
      roll,
    ],
  },
  {
    name: "crowded",
    about: "Extreme: four in play and a hand of fourteen, which overlap and never shrink",
    setup: quiet(),
    steps: [
      debug({ op: "setGear", rogue: "spider", value: 20 }),
      play("spider", "crowbar"),
      play("spider", "rusty-sword"),
      play("spider", "shiv"),
      play("spider", "lockpicks"),
      ...give(
        "spider",
        "all-according-to-plan",
        "good-luck-charm",
        "silent-boots",
        "brute-force",
        "first-aid",
        "finesse",
        "not-today",
        "skillful",
        "masterstroke",
        "dodge",
        "quick",
        "lure",
      ),
    ],
    rogue: "spider",
  },
  {
    name: "deck-cursor",
    about: "The cursor on the deck on Spider's turn: it says what pressing it does",
    setup: quiet(),
    steps: [],
    ui: { cursor: { zone: "pile", pile: "deck" }, cursorVisible: true, device: "keyboard" },
  },
];

// ── The piles, and a pile's list ─────────────────────────────────────────────

/** Puts four of Spider's cards in his discard pile. */
const SOME_DISCARDS: Step[] = ["crowbar", "shiv", "hidden-cache", "chokehold"].map((defId) =>
  debug({ op: "discardCard", rogue: "spider", defId }),
);

const PILES: Example[] = [
  {
    name: "start",
    about: "Spider's turn: the deck can be drawn from, and nothing is discarded yet",
    setup: quiet(),
    steps: [],
  },
  {
    name: "discards",
    about: "Four cards in the discard pile",
    setup: quiet(),
    steps: SOME_DISCARDS,
  },
  {
    name: "deck-cursor",
    about: 'The cursor on the deck: "Draw · 1 action"',
    setup: quiet(),
    steps: [],
    ui: { cursor: { zone: "pile", pile: "deck" }, cursorVisible: true, device: "keyboard" },
  },
  {
    name: "look-cursor",
    about: "The cursor on the deck's Look tab",
    setup: quiet(),
    steps: [],
    ui: { cursor: { zone: "look" }, cursorVisible: true, device: "keyboard" },
  },
  {
    name: "no-draw",
    about: "While a test waits, the deck can't be drawn from: pressing it does nothing",
    setup: quiet(),
    steps: [choose("spider", "pickLock:B1")],
  },
  {
    name: "not-held",
    about: "Watching Spider, whom Alex plays: his deck has no Look tab",
    setup: quiet(),
    steps: SOME_DISCARDS,
    online: { seats: [], players: [{ name: "Alex", seats: ["spider"] }] },
  },
];

const PILE_VIEWER: Example[] = [
  {
    name: "deck",
    about: "Spider's deck, sorted by name, with the line that says its order is hidden",
    setup: quiet(),
    steps: [],
    ui: { pileOpen: "deck" },
  },
  {
    name: "discard",
    about: "Spider's discard pile, newest first",
    setup: quiet(),
    steps: SOME_DISCARDS,
    ui: { pileOpen: "discard" },
  },
  {
    name: "choice",
    about: "Cool Head is answered in the list: two cards marked, and one more can be",
    setup: quiet(),
    steps: COOL_HEAD,
    ui: (state) => ({
      ...marksInDiscard("spider", "lockpicks", "hidden-cache")(state),
      pileOpen: "discard",
    }),
  },
  {
    name: "choice-full",
    about: "Three cards marked, the most Cool Head takes: the rest are dimmed",
    setup: quiet(),
    steps: COOL_HEAD,
    ui: (state) => ({
      ...marksInDiscard("spider", "lockpicks", "hidden-cache", "shiv")(state),
      pileOpen: "discard",
    }),
  },
  {
    name: "choice-deck",
    about: "Holding Cells' item is picked in the deck's list: only the items are lit",
    setup: quiet(),
    steps: GEAR_OR_ITEM,
    ui: { pileOpen: "deck" },
  },
  {
    name: "discard-empty",
    about: "An empty discard pile",
    setup: quiet(),
    steps: [],
    ui: { pileOpen: "discard" },
  },
];

// ── The round strip, and the log ─────────────────────────────────────────────

const LOG: Example[] = [
  {
    name: "for-now",
    about: "What is true for a while: a free move, and a room Lure keeps pieces in",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: [
      ...FREE_MOVE,
      choose("lydia", "move:A1"),
      ...give("lydia", "lure"),
      play("lydia", "lure"),
    ],
  },
  {
    name: "closed",
    about: "Closed: the button alone",
    setup: quiet(),
    steps: [],
  },
  {
    name: "start",
    about: "The game just started, round 1, Spider's turn",
    setup: quiet(),
    steps: [],
    ui: { leftPanel: "log" },
  },
  {
    name: "turn",
    about: "A boosted lock pick, a failed one and a move in Spider's turn",
    setup: quiet(),
    steps: [
      ...give("spider", "good-luck-charm"),
      debug({ op: "setGear", rogue: "spider", value: 10 }),
      debug({ op: "setLocks", cell: "B1", locks: 1 }),
      play("spider", "good-luck-charm"),
      debug({ op: "forceDice", values: [1, 2] }),
      choose("spider", "pickLock:B1"),
      roll,
      debug({ op: "forceDice", values: [5, 4] }),
      choose("spider", "pickLock:B1"),
      use("spider", "good-luck-charm"),
      roll,
      choose("spider", "move:B2"),
    ],
    ui: { leftPanel: "log" },
  },
  {
    name: "rounds",
    about: "Into round 2: both turns, the threat phase with a threat's test, and the next refresh",
    setup: quiet(),
    steps: [
      debug({ op: "forceDice", values: [6, 5] }),
      choose("spider", "pickLock:B1"),
      roll,
      ...endRound(["spider", "lydia"]),
      debug({ op: "forceDice", values: [2, 3] }),
      roll,
    ],
    ui: { leftPanel: "log" },
  },
  {
    name: "held",
    about: "Spider and Lydia held their turns, and Zara took hers, so the turn is Spider's again",
    setup: quiet({ rogues: ["spider", "lydia", "zara"] }),
    steps: HELD_ONCE,
    ui: { leftPanel: "log" },
  },
  {
    name: "enemy-appears",
    about: "An Imperial Guard drawn in the threat phase appears in the rogues' room",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [choose("spider", "endTurn"), choose("lydia", "endTurn")],
    ui: { leftPanel: "log" },
  },
];

/** Spider, beside the exit with the way open, walks out. */
const SPIDER_ESCAPES: Step[] = [
  debug({ op: "placeRogue", rogue: "spider", cell: "B4" }),
  debug({ op: "reveal", cell: "B4" }),
  debug({ op: "setLocks", cell: "B4", locks: 0 }),
  debug({ op: "setLocks", cell: "A4", locks: 0 }),
  choose("spider", "move:A4"),
];

/**
 * Spider is out with Barlo, Lydia raided the barracks and killed an official
 * there, and Zara has wounded Varick.
 */
const LATE: Step[] = [
  ...BARLO_JOINS,
  ...SPIDER_ESCAPES,
  debug({ op: "placeRogue", rogue: "lydia", cell: "E4" }),
  debug({ op: "reveal", cell: "E4" }),
  choose("lydia", "location:raid"),
  debug({ op: "spawnEnemy", defId: "imperial-official", cell: "E4" }),
  debug({ op: "forceDice", values: [6, 6] }),
  attack("lydia"),
  roll,
  choose("lydia", "endTurn"),
  debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
  debug({ op: "forceDice", values: [6, 6] }),
  attack("zara"),
  roll,
];

const THREE: RogueId[] = ["spider", "lydia", "zara"];

/** Spider pays Seva twice in the Smugglers Den, which subverts them, and then hurts Harlowe there. */
const WARRENS_LATE: Step[] = [
  ...findsBoss({ op: "setGear", rogue: "spider", value: 9 }),
  choose("spider", "enemy:seva:subvert"),
  choose("spider", "enemy:seva:subvert"),
  debug({ op: "spawnEnemy", defId: "harlowe", cell: "B6" }),
  debug({ op: "forceDice", values: [6, 6] }),
  attack("spider"),
  roll,
];

const OBJECTIVES: Example[] = [
  {
    name: "warrens",
    about:
      "The Warrens' objectives, with Seva subverted at the Smugglers Den and Harlowe found and hurt",
    setup: warrens({ bosses: ["seva"] }),
    steps: WARRENS_LATE,
    ui: { leftPanel: "objectives" },
  },
  {
    name: "fresh",
    about: "The summary at the start: every objective open",
    setup: quiet(),
    steps: [],
  },
  {
    name: "done",
    about: "The summary once Spider escaped: Escape is done",
    setup: quiet(),
    steps: SPIDER_ESCAPES,
  },
  {
    name: "lost",
    about: "The summary once a human enemy was killed: Value of Life is lost",
    setup: quiet(),
    steps: HUMAN_KILLED,
  },
  {
    name: "late",
    about: "The summary late in a game: two done, one lost, two open",
    setup: quiet({ rogues: THREE }),
    steps: LATE,
  },
  {
    name: "panel-fresh",
    about: "The panel at the start: each objective, its reward and where it stands",
    setup: quiet(),
    steps: [],
    ui: { leftPanel: "objectives" },
  },
  {
    name: "panel-barlo",
    about: "The panel with Barlo along with Spider",
    setup: quiet(),
    steps: BARLO_JOINS,
    ui: { leftPanel: "objectives" },
  },
  {
    name: "panel-death",
    about: "The panel once Spider died to Varick: not everyone can escape",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "varick", cell: "B1" }),
      debug({ op: "setHealth", rogue: "spider", value: 1 }),
      debug({ op: "forceDice", values: [1, 2] }),
      attack("spider"),
      roll,
    ],
    ui: { leftPanel: "objectives" },
  },
  {
    name: "panel-late",
    about: "The panel late in a game: a mix, with XP found in the barracks",
    setup: quiet({ rogues: THREE }),
    steps: LATE,
    ui: { leftPanel: "objectives" },
  },
];

/** The same four moments of a round in a party of this size: a turn, trouble, nothing happening, and the opening hands. */
function partyMoments(size: string, rogues: RogueId[]): Example[] {
  // Two cards that only add locks, then a test for each rogue left, which they pass.
  const tests = rogues.slice(2);
  const setup = quiet({
    rogues,
    threats: ["heightened-security", "heightened-security", ...tests.map(() => "raise-the-alarm")],
  });
  /** A quiet first round: Refresh has just begun the second. */
  const roundOne: Step[] = [
    debug({ op: "forceDice", values: tests.flatMap(() => [6, 6]) }),
    ...endRound(rogues),
    ...tests.map(() => roll),
  ];
  /** Round 2 with trouble coming: a guard with Spider, and two enemies a room away from Lydia. */
  const trouble: Step[] = [
    ...roundOne,
    debug({ op: "setAlarm", value: 6 }),
    debug({ op: "reveal", cell: "B2" }),
    debug({ op: "reveal", cell: "A2" }),
    debug({ op: "reveal", cell: "C2" }),
    debug({ op: "placeRogue", rogue: "lydia", cell: "B2" }),
    debug({ op: "setHealth", rogue: "zara", value: 2 }),
    debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A2" }),
    debug({ op: "spawnEnemy", defId: "imperial-official", cell: "C2" }),
    debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
  ];
  return [
    {
      name: `${size}-turn`,
      about: `Round 2, ${size} rogues: Spider done, Lydia with 2 actions left, two enemies to move`,
      setup,
      steps: [
        ...trouble,
        choose("spider", "endTurn"),
        choose("lydia", "draw"),
        choose("lydia", "draw"),
      ],
    },
    {
      name: `${size}-threat`,
      about: `The threat phase at Move, ${size} rogues: one enemy has moved, one is about to, and three will attack`,
      setup,
      steps: [...trouble, ...endRound(rogues)],
      step: "enemyMoved",
    },
    {
      name: `${size}-nothing`,
      about: `The threat phase at Move, ${size} rogues, and nothing moves: the only enemy has no one in reach`,
      setup,
      steps: [
        ...roundOne,
        debug({ op: "setAlarm", value: 4 }),
        debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" }),
        ...endRound(rogues),
      ],
      step: "noMove",
    },
    {
      name: `${size}-opening`,
      about: `The opening hands of ${size} rogues: Spider has settled theirs`,
      setup: quiet({ rogues }),
      steps: [replace("spider", "shiv")],
      opening: true,
    },
  ];
}

/** Lydia, with every mark she can have on her own turn, about to roll with a card's cost held. */
const MARKED: Step[] = [
  debug({ op: "setGear", rogue: "lydia", value: 12 }),
  debug({ op: "giveDanger", rogue: "lydia", defId: "sprained-ankle" }),
  debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
  debug({ op: "setLocks", cell: "B1", locks: 1 }),
  debug({ op: "forceDice", values: [6, 6] }),
  choose("lydia", "pickLock:B1"),
  roll,
  ...give("lydia", "lure"),
  play("lydia", "lure"),
  debug({ op: "forceDice", values: [6, 6] }),
  choose("lydia", "sneak"),
  roll,
  debug({ op: "setLocks", cell: "B1", locks: 3 }),
  ...give("lydia", "finesse"),
  choose("lydia", "pickLock:B1"),
  play("lydia", "finesse"),
];

const ROUND: Example[] = [
  ...partyMoments("three", THREE),
  ...partyMoments("four", FOUR),
  {
    name: "four-phase-end",
    about: "Four rogues and a Phase end to come: Grasping Shadows, the most the round strip holds",
    setup: quiet({
      rogues: FOUR,
      threats: [
        "grasping-shadows",
        "heightened-security",
        "heightened-security",
        "raise-the-alarm",
      ],
    }),
    steps: [
      debug({ op: "forceDice", values: [6, 6] }),
      ...endRound(FOUR),
      roll,
      choose("spider", "endTurn"),
    ],
  },
  {
    name: "four-mages",
    about: "Whisper and Grav with two others: Whisper acting, a diamond among their actions",
    setup: quiet({ rogues: ["whisper", "grav", "falo", "lydia"] }),
    steps: [],
  },
  {
    name: "four-marks",
    about:
      "The most marks a frame holds: Lydia with a free move, kept by Lure, hidden, hurt, and gear and an action held",
    setup: quiet({ rogues: ["lydia", "spider", "zara", "falo"] }),
    steps: MARKED,
  },
  {
    name: "four-marks-shared",
    about: "The same on a seat this player shares with a friend",
    setup: quiet({ rogues: ["lydia", "spider", "zara", "falo"] }),
    steps: MARKED,
    online: { seats: ["lydia"], players: [{ name: "Sarah", seats: ["lydia", "spider"] }] },
  },
  {
    name: "opening",
    about: "Round 1 begins with the opening hands: both rogues choosing",
    setup: quiet(),
    steps: [],
    opening: true,
  },
  {
    name: "opening-one-ready",
    about: "The opening hands: Spider has settled theirs, Lydia is still choosing",
    setup: quiet(),
    steps: [replace("spider", "shiv")],
    opening: true,
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  { name: "start", about: "Round 1, Spider's turn, Alarm 0", setup: quiet(), steps: [] },
  {
    name: "round-two",
    about: "Round 2, after its Refresh",
    setup: quiet({ threats: ["heightened-security", "heightened-security"] }),
    steps: [...endRound(["spider", "lydia"])],
  },
  {
    name: "alarm-rising",
    about: "Alarm 7, and a guard two rooms away",
    setup: quiet(),
    steps: [
      debug({ op: "setAlarm", value: 7 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" }),
    ],
  },
  {
    name: "alarm-past-threshold",
    about: "Alarm 12, past the first threshold",
    setup: quiet(),
    steps: [debug({ op: "setAlarm", value: 12 })],
  },
  {
    name: "second-turn",
    about: "Spider's turn done, Lydia acting",
    setup: quiet(),
    steps: [choose("spider", "endTurn")],
  },
  {
    name: "held",
    about: "Spider held his turn and is still to act; Lydia took hers; Zara and Falo waiting",
    setup: quiet({ rogues: FOUR }),
    steps: [choose("spider", "hold"), choose("lydia", "draw")],
  },
  {
    name: "threat-attack",
    about: "The threat phase, at its Attack step: a guard's attack waits on Spider's Dodge",
    setup: quiet(),
    steps: [
      ...give("spider", "dodge"),
      debug({ op: "setGear", rogue: "spider", value: 5 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      ...endRound(["spider", "lydia"]),
    ],
  },
  {
    name: "step-enemy-moves",
    about: "A step being played back: the threat phase at Move, a guard just arrived",
    setup: quiet({ threats: ["heightened-security", "imperial-guard"] }),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
      ...endRound(["spider", "lydia"]),
    ],
    step: "enemyMoved",
  },
  {
    name: "threat-draw",
    about: "The threat phase, at its Draw threats step: Hail of Arrows waits for its roll",
    setup: quiet({ threats: ["hail-of-arrows", "imperial-official"] }),
    steps: [...endRound(["spider", "lydia"])],
  },
  {
    name: "two",
    about: "Spider acting with 2 actions left, Lydia waiting",
    setup: quiet(),
    steps: [choose("spider", "draw"), choose("spider", "draw")],
  },
  {
    name: "four",
    about: "Lydia acting and viewed; Spider done; Zara wounded; Falo injured",
    setup: quiet({ rogues: FOUR }),
    steps: [
      debug({ op: "setHealth", rogue: "zara", value: 2 }),
      debug({ op: "giveDanger", rogue: "falo", defId: "sprained-ankle" }),
      choose("spider", "endTurn"),
    ],
  },
  {
    name: "hidden",
    about: "Spider hidden beside a guard, still acting",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "sneak"),
      roll,
    ],
  },
  {
    name: "barlo",
    about: "Spider convinced Barlo to come along",
    setup: quiet(),
    steps: [
      debug({ op: "placeRogue", rogue: "spider", cell: "A1" }),
      debug({ op: "reveal", cell: "A1" }),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "location:convince"),
      (game) => pendingOption(game, "spider", "pick Mind", (o) => /mind/i.test(o.label)),
      roll,
    ],
  },
  {
    name: "escaped",
    about: "Spider escaped through the exit; Lydia acting",
    setup: quiet(),
    steps: [
      debug({ op: "placeRogue", rogue: "spider", cell: "B4" }),
      debug({ op: "setLocks", cell: "B4", locks: 0 }),
      debug({ op: "setLocks", cell: "A4", locks: 0 }),
      choose("spider", "move:A4"),
    ],
  },
  {
    name: "seats",
    about: "Holding Lydia while Spider acts; Alex plays Spider",
    setup: quiet(),
    steps: [],
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
  {
    name: "shared-seat",
    about: "Holding both rogues while Sarah holds Lydia too: seats are shared",
    setup: quiet(),
    steps: [],
    online: { seats: ["spider", "lydia"], players: [{ name: "Sarah", seats: ["lydia"] }] },
  },
  {
    name: "open-seat",
    about: "Holding Spider; nobody plays Lydia, so her step says the seat is open",
    setup: quiet(),
    steps: [],
    online: { seats: ["spider"], players: [{ name: "Sarah", seats: [] }] },
  },
  {
    name: "menu-open",
    about: "Lydia's menu open under her step",
    setup: quiet(),
    steps: [],
    ui: { menu: { kind: "rogue", rogue: "lydia" } },
  },
];

const ROGUE_MENU: Example[] = [
  {
    name: "switch",
    about: "Lydia's menu while Spider acts: Switch to Lydia, with its key",
    setup: quiet({ rogues: FOUR }),
    steps: [],
    ui: { menu: { kind: "rogue", rogue: "lydia" } },
  },
  {
    name: "injured",
    about: "Falo's menu with Sprained Ankle in play",
    setup: quiet({ rogues: FOUR }),
    steps: [debug({ op: "giveDanger", rogue: "falo", defId: "sprained-ankle" })],
    ui: { menu: { kind: "rogue", rogue: "falo" } },
  },
  {
    name: "not-held",
    about: "Holding Lydia: the menu of Spider, whom Alex plays, has nothing to switch",
    setup: quiet(),
    steps: [],
    ui: { menu: { kind: "rogue", rogue: "spider" } },
    online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
  },
];

const DETAILS: Example[] = [
  {
    name: "burdened",
    about: "A rogue's card with an injury and three more dangers in front of them",
    setup: quiet({ rogues: FOUR }),
    steps: ["knife-wound", "loaded-dice", "best-served-cold", "dig-two-graves"].map((defId) =>
      debug({ op: "giveDanger", rogue: "falo", defId }),
    ),
    details: () => detailsKey.rogue("falo"),
  },
  {
    name: "room",
    about: "A room's card: what it says, with the locks and Defense it has now",
    setup: quiet(),
    steps: [debug({ op: "setLocks", cell: "B1", locks: 2 })],
    details: () => detailsKey.room("B1"),
  },
  {
    name: "room-lured",
    about: "The room Lure keeps Lydia and a guard in",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    details: () => detailsKey.room("B1"),
  },
  {
    name: "room-lured-from",
    about: "The open room next door, which Lydia can't move to: Lure keeps her where she is",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    details: () => detailsKey.room("B2"),
  },
  {
    name: "pick",
    about: "A rogue taken in the lobby: the full card of their mini",
    setup: quiet(),
    steps: [],
    details: () => detailsKey.pick("whisper"),
  },
  {
    name: "action",
    about: "A basic action: what it rolls against, and its key",
    setup: quiet(),
    steps: FULL_TURN,
    details: () => detailsKey.action("pickLock"),
  },
  {
    name: "action-chained",
    about: "The same while Varick stops it",
    setup: quiet(),
    steps: VARICK_BLOCKS,
    details: () => detailsKey.action("pickLock"),
  },
  {
    name: "enemy-kept-out",
    about: "A guard a hidden Grav keeps out of the room where it sees Spider",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: WARDED,
    cell: "B2",
  },
  {
    name: "room-warded",
    about: "The mark on Grav's room while hidden: Grav's own card, which says why",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: WARDED,
    details: () => detailsKey.kept("B1", { rogue: "grav" }),
  },
  {
    name: "rogue-owed",
    about: "Grav with Transmutation's test still to come, in words",
    setup: quiet({ rogues: ["grav", "spider"] }),
    steps: TRANSMUTED,
    rogue: "grav",
  },
  {
    name: "phase-next",
    about: "A phase of the round still to come: what it is, and what it will do as things stand",
    setup: quiet(),
    steps: [debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" })],
    details: () => "phase:move",
  },
  {
    name: "phase-kept",
    about: "Move when Lure keeps the only enemy in its room: nothing moves, and why",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED_AND_HIDDEN,
    details: () => "phase:move",
  },
  {
    name: "phase-idle",
    about: "A phase of the round in which nothing will happen, and why",
    setup: quiet(),
    steps: [debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" })],
    details: () => "phase:attack",
  },
  {
    name: "phase-alarm",
    about: "The Alarm at 9, about to reach a threshold: it says how high, never what that sets off",
    setup: quiet(),
    steps: [debug({ op: "setAlarm", value: 9 })],
    details: () => "phase:alarm",
  },
  {
    name: "healthy",
    about: "Spider at the start: full health, no status",
    setup: quiet(),
    steps: [],
    rogue: "spider",
  },
  {
    name: "hurt-hidden",
    about: "Spider hidden beside a guard, at 2 health, with Sprained Ankle in play",
    setup: quiet(),
    steps: [
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "sneak"),
      roll,
      debug({ op: "setHealth", rogue: "spider", value: 2 }),
      debug({ op: "giveDanger", rogue: "spider", defId: "sprained-ankle" }),
    ],
    rogue: "spider",
  },
  {
    name: "guard-hunts",
    about: "A guard two rooms from Spider, who has revealed the Front Office: a Hunter, on its way",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "D4" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D4" }),
      ...intoRoom("C4", "B4"),
    ],
  },
  {
    name: "with-barlo",
    about: "Spider travelling with Barlo, whose card is among what is in play",
    setup: quiet(),
    steps: [
      debug({ op: "placeRogue", rogue: "spider", cell: "A1" }),
      debug({ op: "reveal", cell: "A1" }),
      debug({ op: "forceDice", values: [6, 6] }),
      choose("spider", "location:convince"),
      (game) => pendingOption(game, "spider", "pick Mind", (o) => /mind/i.test(o.label)),
      roll,
    ],
    rogue: "spider",
  },
  {
    name: "hidden-by-card",
    about: "Falo hidden by They Went That Way",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: HIDDEN_BY_CARD,
    rogue: "falo",
  },
  {
    name: "enemy-attacks",
    about: "A guard beside Falo, who is hidden, and Spider, whom it stays to attack",
    setup: quiet({ rogues: ["falo", "spider"] }),
    steps: HIDDEN_BY_CARD,
    cell: "B1",
  },
  {
    name: "enemy-kept",
    about: "The guard Lure brought in sees Spider next door, and stays: Lure keeps it there",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED_AND_HIDDEN,
    cell: "B1",
  },
  {
    name: "rogue-free-move",
    about: "Lydia with a free move waiting, in words",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: FREE_MOVE,
    rogue: "lydia",
  },
  {
    name: "rogue-kept",
    about: "Lydia kept in her room by Lure, in words",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    rogue: "lydia",
  },
  {
    name: "room-kept",
    about: "The mark on a room pieces can't leave: the card that keeps them, and whom",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: LURED,
    details: (state) => detailsKey.kept("B1", { card: state.holds[0]?.card ?? -1 }),
  },
  {
    name: "card-keywords",
    about: "Hand Crossbow: its keyword, Ranged, explained under it",
    setup: quiet({ rogues: ["lydia", "spider"] }),
    steps: [],
    details: () => detailsKey.def("hand-crossbow"),
  },
  {
    name: "enemy-still",
    about: "A Shadow Servitor next to both rogues, kept still by the Alarm",
    setup: quiet(),
    steps: [
      debug({ op: "setAlarm", value: 3 }),
      debug({ op: "spawnEnemy", defId: "shadow-servitor", cell: "B2" }),
    ],
    cell: "B2",
  },
  {
    name: "enemy-hunts",
    about: "Varick two rooms away, on his way to both rogues, with his keywords",
    setup: quiet(),
    steps: [debug({ op: "spawnEnemy", defId: "varick", cell: "C2" })],
    cell: "C2",
  },
  {
    name: "enemy-hunts-either",
    about: "Varick between two rogues equally near: whom he goes to and attacks",
    setup: quiet(),
    steps: HUNTED_EQUALLY,
    cell: "B2",
  },
  {
    name: "enemy-moves",
    about: "A guard next door to both rogues: where it goes, and whom it attacks there",
    setup: quiet(),
    steps: [
      debug({ op: "reveal", cell: "B2" }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" }),
    ],
    cell: "B2",
  },
  {
    name: "rogue-held",
    about: "Spider, who held her turn: what her frame's marks say, and who plays her",
    setup: quiet(),
    steps: [choose("spider", "hold")],
    rogue: "spider",
    online: {
      seats: ["lydia"],
      players: [
        { name: "Sam", seats: ["spider"] },
        { name: "Alex", seats: ["spider"] },
      ],
    },
  },
  {
    name: "card-in-play",
    about: "Lockpicks in play: its uses left, in words",
    setup: quiet(),
    steps: [...give("spider", "lockpicks"), play("spider", "lockpicks")],
    details: (state) => detailsKey.card(state.rogues[0]?.inPlay[0]?.uid ?? ""),
  },
  {
    name: "objective-open",
    about: "An objective's mark in the summary: Value of Justice, open",
    setup: quiet(),
    steps: [],
    details: () => detailsKey.objective("value-of-justice"),
  },
  {
    name: "objective-lost",
    about: "An objective's mark in the summary: Value of Life, lost",
    setup: quiet(),
    steps: HUMAN_KILLED,
    details: () => detailsKey.objective("value-of-life"),
  },
  {
    name: "pile",
    about: "A partner's hand: how many cards",
    setup: quiet(),
    steps: [],
    details: () => detailsKey.pile("lydia", "hand"),
    online: { seats: ["spider"], players: [{ name: "Sarah", seats: ["lydia"] }] },
  },
  {
    name: "button",
    about: "A button that is only an icon: its name and its key",
    setup: quiet(),
    steps: [],
    details: () => detailsKey.button("Open the log", "L"),
  },
];

// ── The views around the game ────────────────────────────────────────────────

/** Both rogues walk out of the exit, Spider first. */
const ESCAPE: Step[] = [
  debug({ op: "placeRogue", rogue: "spider", cell: "B4" }),
  debug({ op: "placeRogue", rogue: "lydia", cell: "B4" }),
  debug({ op: "reveal", cell: "B4" }),
  debug({ op: "setLocks", cell: "B4", locks: 0 }),
  debug({ op: "setLocks", cell: "A4", locks: 0 }),
  choose("spider", "move:A4"),
  choose("lydia", "move:A4"),
];

const GAME_OVER: Example[] = [
  {
    name: "warrens",
    about: "The Warrens over at Alarm 32: Seva subverted, and everyone dead",
    setup: warrens({ bosses: ["seva"] }),
    steps: [
      ...WARRENS_LATE,
      debug({ op: "setAlarm", value: 31 }),
      ...endRound(["spider", "lydia"]),
    ],
  },
  {
    name: "escaped",
    about: "Spider and Lydia walked out: the objectives met and the XP",
    setup: quiet(),
    steps: ESCAPE,
  },
  {
    name: "caught",
    about: "Both rogues died to a guard: nothing escaped",
    setup: quiet(),
    steps: [
      debug({ op: "setHealth", rogue: "spider", value: 1 }),
      debug({ op: "setHealth", rogue: "lydia", value: 1 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" }),
      choose("spider", "endTurn"),
      choose("lydia", "endTurn"),
    ],
  },
  {
    name: "mixed",
    about: "Spider got out with Barlo, and Lydia died to a guard after raiding the barracks",
    setup: quiet(),
    steps: [
      ...BARLO_JOINS,
      ...SPIDER_ESCAPES,
      debug({ op: "placeRogue", rogue: "lydia", cell: "E4" }),
      debug({ op: "reveal", cell: "E4" }),
      choose("lydia", "location:raid"),
      debug({ op: "setHealth", rogue: "lydia", value: 1 }),
      debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "E4" }),
      choose("lydia", "endTurn"),
    ],
  },
];

/** An objective's card as it is read: `screen` names the objective. */
const SETTLED_CARD: Example[] = [
  {
    name: "boss-subverted",
    about:
      "Seva's card with its sticker on, once subverted: an objective about an enemy has its icon",
    setup: warrens({ bosses: ["seva"] }),
    steps: WARRENS_LATE.slice(0, -4),
    screen: "seva",
  },
  {
    name: "achieved",
    about: "Escape's card with its sticker on, once Spider escaped",
    setup: quiet(),
    steps: SPIDER_ESCAPES,
    screen: "escape",
  },
  {
    name: "lost",
    about: "Value of Life's card as it is read, before it is ripped in two",
    setup: quiet(),
    steps: HUMAN_KILLED,
    screen: "value-of-life",
  },
  {
    name: "lost-with-card",
    about: "The card of an objective that also earns a card: Value of Justice, lost as all escape",
    setup: quiet(),
    steps: ESCAPE,
    screen: "value-of-justice",
  },
];

const IN_A_ROOM = { seats: ["spider"], players: [{ name: "Sarah", seats: ["lydia"] }] };

const GAME_MENU: Example[] = [
  {
    name: "menu",
    about: "The game menu's list, in a room",
    setup: quiet(),
    steps: [],
    screen: "menu",
    online: IN_A_ROOM,
  },
  {
    name: "menu-keyboard",
    about: "The list with the keyboard's cursor on Credits",
    setup: quiet(),
    steps: [],
    screen: "menu",
    online: IN_A_ROOM,
    ui: { device: "keyboard", cursorVisible: true, menuIndex: 1 },
  },
  {
    name: "settings",
    about: "Settings: the sound, and Mute",
    setup: quiet(),
    steps: [],
    screen: "settings",
  },
  {
    name: "settings-muted",
    about: "Settings with the sound muted: the volume it goes back to stays",
    setup: quiet(),
    steps: [],
    screen: "settings-muted",
  },
  {
    name: "credits",
    about: "Credits: how AI was used, and every artist",
    setup: quiet(),
    steps: [],
    screen: "credits",
  },
  {
    name: "report",
    about: "The bug report form, with a note typed",
    setup: quiet(),
    steps: [],
    screen: "report",
  },
];

const TITLE: Example[] = [
  {
    name: "menu",
    about: "The brand and its choices",
    setup: quiet(),
    steps: [],
    screen: "menu",
  },
  {
    name: "studio",
    about: "The studio's lockup alone, large",
    setup: quiet(),
    steps: [],
    screen: "studio",
  },
  {
    name: "first",
    about: "A first visit: no name yet",
    setup: quiet(),
    steps: [],
    screen: "first",
  },
  {
    name: "name",
    about: "Asked for a name, after pressing New campaign without one",
    setup: quiet(),
    steps: [],
    screen: "name",
  },
  {
    name: "delete",
    about: "Asking before deleting a campaign",
    setup: quiet(),
    steps: [],
    screen: "delete",
  },
  {
    name: "deleted",
    about: "Back on the title screen after a campaign was deleted",
    setup: quiet(),
    steps: [],
    screen: "deleted",
  },
  {
    name: "join",
    about:
      "The campaigns to join: those someone is in, one of them on an older version, then this player's own",
    setup: quiet(),
    steps: [],
    screen: "join",
  },
  {
    name: "join-many",
    about: "Thirty campaigns: the list scrolls in its place",
    setup: quiet(),
    steps: [],
    screen: "join-many",
  },
  {
    name: "join-held",
    about: "The first campaign held down, more than half-way to asking whether to delete it",
    setup: quiet(),
    steps: [],
    screen: "join-held",
  },
  {
    name: "join-none",
    about: "Nobody is in a campaign",
    setup: quiet(),
    steps: [],
    screen: "join-none",
  },
  {
    name: "settings",
    about: "The settings, in the mark's place",
    setup: quiet(),
    steps: [],
    screen: "settings",
  },
  {
    name: "credits",
    about: "The credits, in the mark's place",
    setup: quiet(),
    steps: [],
    screen: "credits",
  },
];

const LOBBY: Example[] = [
  {
    name: "book",
    about: "A new campaign: the storybook open at the first scenario",
    setup: quiet(),
    steps: [],
    screen: "book",
  },
  {
    name: "turning",
    about: "The page part-way through turning to the next",
    setup: quiet(),
    steps: [],
    screen: "turning",
  },
  {
    name: "book-warrens",
    about: "The Warrens' page, whose story is still to come",
    setup: quiet(),
    steps: [],
    screen: "book-warrens",
  },
  {
    name: "page-to-come",
    about: "A page with no scenario yet, which can't be chosen",
    setup: quiet(),
    steps: [],
    screen: "page-to-come",
  },
  {
    name: "book-played",
    about: "Back from Jailbreak: its page says who played it and what they managed",
    setup: quiet(),
    steps: [],
    screen: "book-played",
  },
  {
    name: "pool",
    about: "A scenario chosen: the book closed in its corner, and every rogue in the pool",
    setup: quiet(),
    steps: [],
    screen: "pool",
  },
  {
    name: "dragging",
    about: "Whisper dragged over the player's own area",
    setup: quiet(),
    steps: [],
    screen: "dragging",
  },
  {
    name: "lifted",
    about: "Whisper picked up with a click, and the area they can go to lit",
    setup: quiet(),
    steps: [],
    screen: "lifted",
  },
  {
    name: "putting-back",
    about: "Lydia picked up from the player's own area, and their place in the pool lit",
    setup: quiet(),
    steps: [],
    screen: "putting-back",
  },
  {
    name: "full",
    about: "Four rogues taken, three of them Sarah's: the pool dims",
    setup: quiet(),
    steps: [],
    screen: "full",
  },
  {
    name: "crowd",
    about: "Eight players, most of them holding no rogue",
    setup: quiet(),
    steps: [],
    screen: "crowd",
  },
];

const SEATS: Example[] = [
  {
    name: "alone",
    about: "Alone in the scenario, holding both its rogues",
    setup: quiet(),
    steps: [],
    online: { seats: ["spider", "lydia"], players: [] },
  },
  {
    name: "partner",
    about: "Holding Spider, and Sarah holds Lydia",
    setup: quiet(),
    steps: [],
    online: IN_A_ROOM,
  },
  {
    name: "open",
    about: "Holding Spider, with Sarah there holding none: Lydia is in the pool",
    setup: quiet(),
    steps: [],
    online: { seats: ["spider"], players: [{ name: "Sarah", seats: [] }] },
  },
  {
    name: "joined",
    about: "Just come to a scenario Sarah plays with both rogues: none is left to take",
    setup: quiet(),
    steps: [],
    online: { seats: [], players: [{ name: "Sarah", seats: ["spider", "lydia"] }] },
  },
  {
    name: "lifted",
    about: "Four rogues, and Falo, whom nobody holds, picked up with a click",
    setup: quiet({ rogues: ["whisper", "grav", "falo", "lydia"] }),
    steps: [],
    online: { seats: ["whisper"], players: [{ name: "Sarah", seats: ["grav", "lydia"] }] },
    lifted: "falo",
  },
  {
    name: "shared",
    about:
      "Lydia taken by two players at once: they are in both areas, and only the player's own is picked up",
    setup: quiet(),
    steps: [],
    online: { seats: ["spider", "lydia"], players: [{ name: "Sarah", seats: ["lydia"] }] },
    lifted: "lydia",
  },
];

const DEBUG: Example[] = [{ name: "open", about: "The debug panel", setup: quiet(), steps: [] }];

const ROOM_NOTICE: Example[] = [
  {
    name: "offline",
    about: "The game can't be reached, with Reconnect",
    setup: quiet(),
    steps: [],
    screen: "offline",
  },
  {
    name: "builds",
    about: "Players are on different builds",
    setup: quiet(),
    steps: [],
    screen: "builds",
  },
  {
    name: "everything",
    about: "Offline, a game that doesn't replay here, and different builds, at once",
    setup: quiet(),
    steps: [],
    screen: "everything",
  },
  {
    name: "outdated",
    about: "A scenario begun on an older version, with nobody else playing it",
    setup: quiet(),
    steps: [],
    screen: "outdated",
  },
  {
    name: "outdated-playing",
    about: "A scenario begun on an older version, which others are still playing",
    setup: quiet(),
    steps: [],
    screen: "outdated-playing",
  },
];

const REPORT_NOTICE: Example[] = [
  {
    name: "loaded",
    about: "A bug report loaded in dev, beside the game it rebuilt",
    setup: quiet(),
    steps: [],
  },
];

export const EXAMPLES = {
  Room: ROOM,
  Round: ROUND,
  Now: NOW,
  Log: LOG,
  Objectives: OBJECTIVES,
  SettledCard: SETTLED_CARD,
  Band: BAND,
  Piles: PILES,
  PileViewer: PILE_VIEWER,
  RogueMenu: ROGUE_MENU,
  Details: DETAILS,
  GameOver: GAME_OVER,
  GameMenu: GAME_MENU,
  Title: TITLE,
  Lobby: LOBBY,
  Seats: SEATS,
  Debug: DEBUG,
  RoomNotice: ROOM_NOTICE,
  ReportNotice: REPORT_NOTICE,
} satisfies Record<string, Example[]>;

export type ComponentName = keyof typeof EXAMPLES;

export function findExample(component: string, name: string): Example | null {
  const list = (EXAMPLES as Record<string, Example[]>)[component];
  return list?.find((e) => e.name === name) ?? null;
}
