/**
 * The game state. Everything here is plain, JSON-serializable data: the UI renders
 * it and per-player views are cut from it. Rules live in the engine modules and
 * card behaviour in the content modules, never in the state.
 */

export type Stat = "might" | "dexterity" | "agility" | "mind";
export const STATS: readonly Stat[] = ["might", "dexterity", "agility", "mind"];

export type CardClass = "mastermind" | "brute" | "burglar" | "grifter" | "mage" | "neutral";

/** A map cell, row letter plus column number: "A1", "E4". */
export type CellId = string;

/** A card instance's unique id within one game. */
export type Uid = number;

export type RogueId = string;

export interface CardInstance {
  uid: Uid;
  defId: string;
  /** The rogue whose deck it belongs to; null for threat and scenario cards. */
  owner: RogueId | null;
  /**
   * A scenario card: set aside at setup, never part of the threat deck. When
   * one leaves play it is removed from the game.
   */
  scenario?: true;
}

/**
 * A place a card can be. Every card is in exactly one zone from the moment it is
 * created, and only `moveCard` (`engine/zones.ts`) takes it from one to another.
 *
 * The state keeps each zone's cards as an array (`RogueState.deck`,
 * `GameState.threatDiscard`, …), in the order they arrived: the last card of
 * a deck is its top, the last card of a discard pile the newest.
 */
export type Zone =
  /** A rogue's draw pile, face down. */
  | { kind: "deck"; rogue: RogueId }
  | { kind: "hand"; rogue: RogueId }
  | { kind: "discard"; rogue: RogueId }
  /** In front of a rogue: their items, and the injuries on them. */
  | { kind: "inPlay"; rogue: RogueId }
  /** The threat draw pile, face down. */
  | { kind: "threatDeck" }
  | { kind: "threatDiscard" }
  /** The threat card being resolved: drawn, and not landed anywhere yet. */
  | { kind: "resolving" }
  /** Scenario cards out of play until something brings them in (Varick, Barlo). */
  | { kind: "setAside" }
  /**
   * An enemy on the map. `cell` is where it stands as the card moves; an enemy
   * walking from one cell to another stays in this zone (`enemyMoved`).
   */
  | { kind: "enemies"; cell: CellId }
  /** Attached to a location (Grasping Shadows). */
  | { kind: "attached"; cell: CellId }
  /**
   * Out of the game for good: kept with the rogue who owns it (Cool Head), or
   * with no rogue for a scenario card (a defeated Varick).
   */
  | { kind: "removed"; rogue: RogueId | null };

export interface InPlayCard {
  uid: Uid;
  exhausted: boolean;
  /** Uses left; null for cards without uses. */
  usesLeft: number | null;
}

export interface RogueState {
  id: RogueId;
  defId: string;
  status: "active" | "dead" | "escaped";
  health: number;
  maxHealth: number;
  gear: number;
  location: CellId | null;
  /** Top of the deck is the end of the array. */
  deck: Uid[];
  hand: Uid[];
  discard: Uid[];
  /** Cards removed from the game (Cool Head). */
  removed: Uid[];
  /** Items and injuries in front of this rogue. */
  inPlay: InPlayCard[];
  hidden: boolean;
  /** Where they stand in this round's turns. `turnState` (`preview.ts`) is what a UI reads. */
  turn: RogueTurn;
  actionsLeft: number;
  /** Further actions left this turn that only playing an event can spend (Whisper). They go first when one is played. */
  eventActionsLeft: number;
  /** Cards this rogue played that still have something to do as this turn ends (Transmutation), in the order played. */
  owed: Uid[];
  movedThisTurn: boolean;
  /** Their next move this turn costs no action (Lydia). */
  freeMove: boolean;
  eventsPlayedThisRound: number;
  /** Location action limits, as "cell:actionId". */
  usedThisRound: string[];
  usedThisGame: string[];
  withBarlo: boolean;
}

/**
 * Where a rogue stands in a round's turns: "waiting" for the turn to come to
 * them; "offered" it, and free to hold it until their first answer; "acting",
 * committed to it; "held", having passed it on to take later in the round; or
 * "done" with it.
 */
export type RogueTurn = "waiting" | "offered" | "acting" | "held" | "done";

export interface EnemyState {
  /** The threat card's uid. */
  uid: Uid;
  defId: string;
  location: CellId;
  damage: number;
  /** How many of the steps to subvert it are done; left out until one is. */
  subverted?: number;
  /** Which way its ties go this round. Rolled as it comes into play and as each round starts. */
  favours: Favours;
}

/**
 * How an enemy settles ties when it moves: whoever, or whichever room, comes
 * first here of those that tie. Both lists are in random order.
 */
export interface Favours {
  /** Every rogue of the game. */
  rogues: RogueId[];
  /** Every room of the map. */
  rooms: CellId[];
}

export interface LocationState {
  cell: CellId;
  /** The face-up side's location def. */
  front: string;
  /** The face-down side's location def; null for locations that start face up. */
  back: string | null;
  revealed: boolean;
  locks: number;
  /** Threat cards attached here (Grasping Shadows). */
  attachments: Uid[];
  /** Abilities this location has lost (Trapped Hallway). */
  disabled: string[];
}

/** A card's hold on a room: until the round ends, the pieces it names can't leave. `keptBy` (`engine/leaving.ts`) is what asks. */
export interface RoomHold {
  cell: CellId;
  /** The card that did it (Lure). */
  card: Uid;
  /** The rogues who can't leave. */
  rogues: RogueId[];
  /** Whether no enemy there can leave, whenever it came. */
  enemies: boolean;
}

export interface SkillTest {
  id: number;
  rogue: RogueId;
  /** Main stat, plus any further stats a card adds to the attempt (`lentBy`). None for a roll no stat is added to (Gambling Den). */
  stats: Stat[];
  /** The card that adds the further stats (Crowbar); null when there are none. */
  lentBy: Uid | null;
  target: number;
  /** Bonuses from cards, items and abilities, each in `boosts`; the round's are added separately. */
  bonus: number;
  dice: [number, number] | null;
  kind: "pickLock" | "attack" | "sneak" | "other";
  label: string;
  /** Extra damage on a successful attack. */
  bonusDamage: number;
  /** Extra locks removed on a successful lock pick. */
  extraLocks: number;
  /** Where the test happens: the room of the lock or the enemy, else the testing rogue's room. */
  cell: CellId | null;
  /** The enemy an attack is against. */
  enemy: Uid | null;
  /** Where `bonus`, `bonusDamage` and `extraLocks` came from, in the order they were added. */
  boosts: TestBoost[];
  /**
   * What started the test: the effect resolving when it began (a card, a rogue's
   * or a location's ability), else the threat card being resolved; null for
   * a basic action.
   */
  source: EffectSource | null;
  /**
   * Set when the roll doesn't decide the main effect, only whether the rogue
   * pays for it (a Spell); null for a test whose success is the point.
   */
  price: TestPrice | null;
  /** The card that makes the lower die count twice, in place of both dice (Loaded Dice). */
  lowerDieTwice?: Uid;
}

/** What a test with a price is about, each a clause with no full stop: "the Imperial Guard takes 2 damage". */
export interface TestPrice {
  /** What happens as the tester rolls, whatever the dice say; null when it has happened already. */
  effect: string | null;
  /** What a failure costs. */
  cost: string;
}

/** What an effect being resolved belongs to: a card (a player's or a threat), a rogue's own ability, or a location's. */
export type EffectSource =
  | { kind: "card"; card: Uid }
  | { kind: "rogue"; rogue: RogueId }
  | { kind: "location"; cell: CellId };

/** One source of a test's bonuses: the card that started the test, or a boost added to it. */
export interface TestBoost {
  /** The card it came from; null for a source that isn't a card. */
  card: Uid | null;
  /** Set when it came from a rogue's own ability (Zara's, Falo's): that rogue's id. */
  rogueAbility?: RogueId;
  label: string;
  /** Added to the total. */
  amount: number;
  bonusDamage: number;
  extraLocks: number;
}

export interface TestResult {
  success: boolean;
  total: number;
  /** total - target. Negative on a failure. */
  margin: number;
  dice: [number, number];
  /** What the total counts of `standingBonuses` (`engine/skillTest.ts`). */
  standingBonuses: RollBonus[];
}

/** What a card in play adds to rolls while it lasts: to every one for the rest of the round (Masterstroke), or to those made in its room (Urchin). */
export interface RollBonus {
  card: Uid;
  amount: number;
}

export type Trigger =
  | { kind: "beforeTest"; test: SkillTest }
  | { kind: "afterRoll"; test: SkillTest }
  | {
      kind: "wouldTakeDamage";
      rogue: RogueId;
      amount: number;
      source: "enemy" | "danger" | "fatigue" | "other";
      prevented: boolean;
    }
  | { kind: "threatDrawn"; rogue: RogueId; card: Uid; cancelled: boolean };

export type TriggerKind = Trigger["kind"];

export type OptionKind =
  | "move"
  | "pickLock"
  | "attack"
  /** The roll to become hidden. */
  | "sneak"
  | "draw"
  | "scrap"
  | "play"
  | "ability"
  /** The ability printed on a rogue's own card (Falo's discard for +2). `rogue` names the rogue. */
  | "rogueAbility"
  | "locationAction"
  /** What an enemy in the rogue's room lets them do about it (Street Tough). `card` is the enemy; with several of its kind, which is asked. */
  | "enemyAction"
  /** What a danger attached to the rogue's room lets them do about it (Razor Wire). `card` is the danger. */
  | "dangerAction"
  | "endTurn"
  /** Pass the turn on, to take it later in the round. Offered only until the rogue commits to the turn. */
  | "hold"
  | "pass"
  /** The testing rogue rolls the dice, closing the test prompt. */
  | "roll"
  | "choice"
  /** Replace cards of the opening hand: answered with any number of the cards in `pick`. */
  | "replace"
  /** Not offered to players: the driver sends it after a debug change so the prompt is rebuilt. */
  | "refresh";

/** One answer the pending prompt accepts. */
export interface Option {
  id: string;
  player: RogueId;
  kind: OptionKind;
  label: string;
  /** How many of the turn's actions choosing it spends: 0 for free plays on your turn. Unset outside the turn prompt. */
  actionCost?: number;
  /** Set when what it spends is an action only playing an event can spend (Whisper). */
  eventAction?: true;
  /**
   * What the option is about. A choice names the map cell, enemy, rogue or card
   * it picks, when it picks one, so a UI can offer it on that thing.
   */
  card?: Uid;
  cell?: CellId;
  enemy?: Uid;
  ability?: string;
  rogue?: RogueId;
  value?: string;
  /**
   * Set on an option that is answered with cards: the ones it may be answered
   * with. The answer names any number of them, none included (`cards` in the
   * command), and takes effect all at once.
   */
  pick?: Uid[];
  /** The most cards an answer to an option with `pick` may name; unset, as many as it lists. */
  pickMax?: number;
  /** On the answer a rule receives for an option with `pick`: the cards the answer named. */
  picked?: Uid[];
}

export interface Prompt {
  /**
   * "action": the active rogue's turn. "window": a chance to react. "choice": a card
   * or rule needs an answer. "test": a skill test waiting for its roll; the testing
   * rogue may add boosts first, and other rogues may respond, until the tester rolls.
   * "mulligan": the opening hands. Every rogue still deciding may answer, in any
   * order, each with the cards of their hand to replace.
   */
  kind: "action" | "window" | "choice" | "test" | "mulligan";
  /** The rogues who may answer. */
  players: RogueId[];
  message: string;
  options: Option[];
  /** The timing point a window or test prompt is for. A test prompt's is "beforeTest", carrying the test. */
  trigger?: Trigger;
}

/** The threat phase's steps, in order: every enemy moves, every enemy attacks, the Alarm rises, each rogue draws a threat. */
export type ThreatStep = "move" | "attack" | "alarm" | "threats";

export type GameEvent =
  | { type: "roundStarted"; round: number }
  /**
   * The turn came to a rogue: they have their actions. Unless everyone else has
   * taken theirs, they may hold it, so it can come to a rogue several times in
   * a round.
   */
  | { type: "turnStarted"; rogue: RogueId }
  /** A rogue held their turn: it goes to the next rogue, and comes back to them later in the round. */
  | { type: "turnHeld"; rogue: RogueId }
  /** A rogue who could have held their turn did something else, so it is theirs to finish. What they did follows. */
  | { type: "turnTaken"; rogue: RogueId }
  /**
   * The active rogue paid for what they chose to do with this many of their
   * turn's actions: of the ones only an event can spend, with `eventOnly`. What
   * it did follows.
   */
  | { type: "actionsSpent"; rogue: RogueId; amount: number; eventOnly?: true }
  /** A card a rogue played has more to do as their turn ends (Transmutation). */
  | { type: "owed"; rogue: RogueId; card: Uid }
  /** A rogue's turn is ending, and what a card they played still had to do is due. What it does follows. */
  | { type: "owedDue"; rogue: RogueId; card: Uid }
  /**
   * A rogue settled their opening hand, replacing `count` of its cards (0: they
   * kept it). The moves that follow are the replacements drawn, then the cards
   * given up going into the deck.
   */
  | { type: "handReplaced"; rogue: RogueId; count: number }
  | { type: "phase"; phase: GameState["phase"] }
  /** The threat phase reached one of its steps. They come in this order, every round. */
  | { type: "threatStep"; step: ThreatStep }
  /**
   * A card changed zone. Every change of zone logs exactly one of these and
   * nothing else changes a zone, so the moves of a game, applied in order to
   * its opening (every card in its owner's deck, the threat deck or set
   * aside), give where each card is. The first moves of every game are the
   * opening hands being dealt.
   *
   * A move says where, not why. When an event says why (`played`,
   * `threatDrawn`, `threatCancelled`, `enemyDefeated`, `enemySubverted`, `enemyDiscarded`),
   * it is logged just before the move it explains. The rest are read from the
   * zones: deck to hand is a draw, anything to a discard pile with no such
   * event before it is a discard, anything to `enemies` is an enemy appearing
   * at that cell.
   *
   * The event names the card whoever is looking, because clients hold the whole
   * game. A UI must show the move face down, and never name the card, to a
   * seat that sees its face at neither end (`seesZone` in `view.ts`): a card
   * going between another rogue's deck and their hand, which is their every
   * draw, their opening hand and a card they search their deck for. A card
   * turns face up as it reaches a zone the seat sees: a discard pile, in play,
   * `resolving`, the map. `viewFor` hides the card in the moves a seat may not see.
   */
  | { type: "cardMoved"; card: Uid; from: Zone; to: Zone }
  /** A deck was shuffled: a rogue's, or the threat deck. */
  | { type: "shuffled"; zone: Zone }
  /** A card that was not part of the game came into it, in this zone (a debug copy). */
  | { type: "cardCreated"; card: Uid; zone: Zone }
  | { type: "fatigue"; rogue: RogueId }
  | { type: "gear"; rogue: RogueId; amount: number }
  /** An exhausted item became ready to use again, at Refresh. */
  | { type: "readied"; rogue: RogueId; card: Uid }
  | { type: "moved"; rogue: RogueId; from: CellId; to: CellId }
  | { type: "revealed"; cell: CellId; location: string }
  /**
   * The On Reveal of a location just revealed has been resolved. Every location
   * revealed logs one, with an On Reveal or without. Whatever it did is logged
   * between `revealed` and this.
   */
  | { type: "revealResolved"; cell: CellId }
  /** A location lost one of its abilities for good (Trapped Hallway): `ability` as in `LocationState.disabled`. */
  | { type: "abilityLost"; cell: CellId; ability: string }
  | { type: "locks"; cell: CellId; change: number }
  | { type: "hidden"; rogue: RogueId }
  | { type: "unhidden"; rogue: RogueId }
  /**
   * Whether a rogue's next move this turn costs no action changed: they earned
   * it (Lydia), or it is gone, with the move they made or with their turn.
   */
  | { type: "freeMove"; rogue: RogueId; waiting: boolean }
  /** A card keeps pieces in a room from now until the round ends (Lure). */
  | { type: "roomHeld"; hold: RoomHold }
  /** Nothing keeps pieces in a room any more: a new round started. */
  | { type: "roomReleased"; cell: CellId }
  /** A card gave the round a bonus, or the round that had some is over: those in force now. */
  | { type: "roundTestBonus"; bonuses: RollBonus[] }
  | { type: "testStarted"; test: SkillTest }
  | { type: "rolled"; test: SkillTest }
  | { type: "testResolved"; test: SkillTest; result: TestResult }
  | { type: "played"; rogue: RogueId; card: Uid }
  | { type: "ability"; rogue: RogueId; card: Uid; ability: string }
  /** A danger in play did something to a rogue for what they did (Razor Wire, as they left its room). What it did follows. */
  | { type: "dangerActed"; card: Uid; rogue: RogueId; leaving?: true }
  | { type: "damage"; rogue: RogueId; amount: number; source: string }
  | { type: "damagePrevented"; rogue: RogueId }
  | { type: "healed"; rogue: RogueId; amount: number }
  /** A rogue is out of the game, dead. When damage did it, that `damage` is logged first, with their health at 0. */
  | { type: "died"; rogue: RogueId }
  | { type: "escaped"; rogue: RogueId }
  | { type: "alarm"; level: number }
  | { type: "alarmThreshold"; level: number }
  /** An Alarm threshold changed how many threat cards each rogue draws a round, from now on. */
  | { type: "threatsEach"; count: number }
  | { type: "threatDrawn"; rogue: RogueId; card: Uid }
  | { type: "threatCancelled"; rogue: RogueId; card: Uid }
  /**
   * The threat a rogue drew has been resolved: `card` is the one that took
   * effect, which is the last drawn if others were cancelled first. Whatever
   * it did is logged before this.
   */
  | { type: "threatResolved"; rogue: RogueId; card: Uid }
  | { type: "enemyMoved"; enemy: Uid; from: CellId; to: CellId }
  /** `leaving`: an opportunity attack, as the rogue moves out of its room. */
  | { type: "enemyAttacked"; enemy: Uid; rogue: RogueId; leaving?: true }
  | { type: "enemyDamaged"; enemy: Uid; amount: number }
  | { type: "enemyDefeated"; enemy: Uid; killed: boolean }
  /** A step toward subverting it, with more to come: `done` of `of`. */
  | { type: "subverting"; enemy: Uid; done: number; of: number }
  /** The last step: it leaves play, neither killed nor defeated. */
  | { type: "enemySubverted"; enemy: Uid }
  | { type: "enemyDiscarded"; enemy: Uid }
  /** Every enemy with this def id has Hunter for the rest of the scenario (Front Office). */
  | { type: "gainedHunter"; defId: string }
  | { type: "barloJoined"; rogue: RogueId }
  | { type: "xp"; amount: number; reason: string }
  /**
   * An objective was secured or lost, for good: `objective` is its id. It
   * follows everything logged about what settled it (a death, an escape, an
   * enemy leaving play). One still open when the last rogue dies or escapes is
   * settled then.
   */
  | { type: "objectiveSettled"; objective: string; standing: "done" | "lost" }
  | { type: "gameOver"; result: GameResult };

/** Where an objective stands: secured for good, still possible, or out of reach for good. */
export type Standing = "done" | "open" | "lost";

/** What an objective is, as players read it. */
export interface Objective {
  id: string;
  name: string;
  /** What it takes; null when its name says it all. */
  text: string | null;
  /** The key objective, rather than an optional one. */
  key: boolean;
  xp: number;
  /** The card it also earns, by name; null for none. */
  card: string | null;
  /** The enemy it is about, by card id: a boss. */
  enemy?: string;
}

/** An objective as the game stands. */
export interface ObjectiveStatus extends Objective {
  standing: Standing;
  /** Where it stands in words: how far along it is, or what settled it. */
  progress: string;
}

export interface MissionScore {
  /** In the scenario's order. */
  objectives: ObjectiveStatus[];
  /** XP found along the way, which belongs to no objective (Barracks). */
  foundXp: number;
  /** The XP secured: what was found, and every objective that is done. */
  xp: number;
}

export interface GameResult extends MissionScore {
  escaped: RogueId[];
  dead: RogueId[];
}

export interface GameState {
  scenario: string;
  /** Dice and shuffles. Hidden from player views. */
  rng: number;
  /** Dice values to use before the RNG, for tests and the debug panel. */
  forcedDice: number[];
  round: number;
  /** "openingHands" is how round 1 begins, in place of a Refresh. */
  phase: "setup" | "openingHands" | "refresh" | "turns" | "endOfPlayerPhase" | "threat" | "over";
  /** Whose turn it is, on offer or taken (`RogueState.turn` says which). */
  activeRogue: RogueId | null;
  /** Seat order. */
  rogues: RogueState[];
  startingRogues: number;
  cards: CardInstance[];
  threatDeck: Uid[];
  threatDiscard: Uid[];
  /** The threat card being resolved, from the moment it is drawn until it lands somewhere. */
  resolving: Uid[];
  /**
   * The effects being resolved now, innermost last: an event played, an item's
   * ability, a rogue's or a location's ability. Whatever a prompt asks belongs
   * to the last one. Threat cards are in `resolving` instead.
   */
  effects: EffectSource[];
  /** Scenario cards out of play until something brings them in (Varick, Barlo). */
  setAside: Uid[];
  enemies: EnemyState[];
  locations: LocationState[];
  /** The scenario's connections between cells, each pair listed once. */
  connections: [CellId, CellId][];
  alarm: number;
  /** The scenario's Alarm thresholds that have gone off, by level. Each goes off once. */
  alarmThresholdsReached: number[];
  /** Enemies given Hunter for the rest of the scenario, by def id: those in play and those still to come (the Front Office's Imperial Guards). */
  hunters: string[];
  /** The rooms pieces can't leave this round, and who can't (Lure). */
  holds: RoomHold[];
  /** Bonuses to every skill test this round, one per card that gave one (Masterstroke). */
  roundTestBonuses: RollBonus[];
  /** The human enemies killed, a scenario's bosses aside. */
  humansKilled: number;
  /** Enemies defeated this game, in order. */
  defeated: Uid[];
  /** Scenario cards removed from the game after leaving play. */
  removed: Uid[];
  /** XP found during play (Barracks), which counts beside the objectives'. */
  bonusXp: number;
  /** Group-wide location action limits, as "cell:actionId". */
  usedByGroup: string[];
  nextTestId: number;
  pending: Prompt | null;
  result: GameResult | null;
  log: GameEvent[];
}
