/**
 * The shapes of card, rogue and location definitions. Content modules fill these
 * in; the engine looks them up by id.
 */
import type { Gen } from "./engine/prompt.ts";
import type {
  CardClass,
  CellId,
  EnemyState,
  GameState,
  InPlayCard,
  Objective,
  ObjectiveStatus,
  RogueState,
  SkillTest,
  Stat,
  Trigger,
  TriggerKind,
  Uid,
} from "./types.ts";

/** What a card's behaviour can see: the game, the rogue using it, and the card. */
export interface CardContext {
  state: GameState;
  rogue: RogueState;
  uid: Uid;
}

export interface ItemContext extends CardContext {
  item: InPlayCard;
}

/** Something in play that forbids what a rogue could otherwise do: an enemy (Varick), a card in force on their room (Lure), or the room itself (Empty Hall). */
export type Blocker =
  | { kind: "enemy"; enemy: Uid; name: string }
  | { kind: "card"; card: Uid; name: string }
  | { kind: "room"; cell: CellId; name: string };

/**
 * Why a card's condition isn't met, worded twice: `plain` for players ("No wounded
 * rogue here"), `detail` for the designer and the engineer, naming the rule, the
 * location and the facts behind it.
 */
export interface Explanation {
  plain: string;
  detail: string;
  /**
   * What in play forbids it, when that is all that does: with every one of these
   * gone, the condition would hold. Left out when there is nothing to use the
   * card on, or when what the card itself asks for isn't so.
   */
  stoppedBy?: [Blocker, ...Blocker[]];
}

export interface RogueDef {
  id: string;
  name: string;
  title: string;
  classes: [CardClass, CardClass];
  stats: Record<Stat, number>;
  health: number;
  ability: string;
  /** Card def ids and copy counts. */
  deck: [string, number][];
  /** How much cheaper this event is for the rogue right now. */
  eventDiscount?(rogue: RogueState): number;
  /** Removing the last lock from a location makes this rogue's next move that turn cost no action. */
  freeMoveAfterLastLock?: boolean;
  /**
   * Extra damage every attack this rogue makes deals on a success, from any
   * source (the Attack action, a weapon, a card). Settled as the attack starts.
   */
  attackBonusDamage?(attack: RogueAttack): number;
  /** Further actions each turn that only playing an event can spend. */
  eventActions?: number;
  /** While this rogue is hidden, enemies that aren't unique can neither enter nor leave their location. */
  wardsWhileHidden?: boolean;
  /** An ability offered at this rogue's own test prompt, before the roll, at most once per test. */
  beforeOwnTest?: RogueTestAbility;
}

/** An attack as a rogue's ability sees it, as the attack starts. */
export interface RogueAttack {
  state: GameState;
  rogue: RogueState;
  enemy: EnemyState;
}

/** A rogue's own ability used on their test before the roll, as a boost to it. */
export interface RogueTestAbility {
  /** The option's label, after the rogue's name: "Falo: Discard a card for +2". */
  label: string;
  canUse?(state: GameState, rogue: RogueState, test: SkillTest): boolean;
  /** Carries the ability out, adding to the test. */
  resolve(state: GameState, rogue: RogueState, test: SkillTest): Gen;
}

/** An event played as one of the turn's actions. */
export interface ActionPlay {
  canPlay?(ctx: CardContext): boolean;
  /** Why canPlay is false right now. */
  whyNot?(ctx: CardContext): Explanation;
  resolve(ctx: CardContext): Gen;
  /** What it still does as the turn it is played on ends. */
  endOfTurn?: {
    /** What that is, in a sentence, for a player to read until then. */
    text(ctx: CardContext): string;
    resolve(ctx: CardContext): Gen;
  };
}

/**
 * An event played without an action. "ownTurn" plays are offered alongside the
 * active rogue's actions; the rest are offered in reaction windows.
 */
export interface FastPlay {
  trigger: TriggerKind | "ownTurn";
  /**
   * What the card waits for, in a few plain words ("an attack"), where the
   * trigger's own label would be wrong. See cardStates.ts for the defaults.
   */
  waitsFor?: string;
  canPlay?(ctx: CardContext, trigger: Trigger | null): boolean;
  /** Why canPlay is false right now. */
  whyNot?(ctx: CardContext, trigger: Trigger | null): Explanation;
  resolve(ctx: CardContext, trigger: Trigger | null): Gen;
}

export interface ItemAbility {
  id: string;
  label: string;
  /** "action" costs an action; "free" is offered alongside actions; a trigger kind is offered in that window. */
  timing: "action" | "free" | TriggerKind;
  /** What using it costs, beside the action its timing says: `useAbility` charges these. */
  exhaust?: boolean;
  spendUse?: boolean;
  gear?: number;
  /** How the card prints that cost, up to where what it does begins: "As an action, spend a use: ". */
  costText: string;
  /** For an ability used in a window: what it waits for, as FastPlay.waitsFor. */
  waitsFor?: string;
  canUse?(ctx: ItemContext, trigger: Trigger | null): boolean;
  /** Why canUse is false right now (exhaustion and uses are checked separately). */
  whyNot?(ctx: ItemContext, trigger: Trigger | null): Explanation;
  resolve(ctx: ItemContext, trigger: Trigger | null): Gen;
}

export interface PlayerCardDef {
  category: "player";
  id: string;
  name: string;
  type: "event" | "item" | "ally";
  subtype: string;
  cardClass: CardClass;
  cost: number;
  uses: number | null;
  /**
   * Its rules, as printed, but for what its data says apart: Ranged, and what
   * its ability costs. `cardText` puts those before them.
   */
  text: string;
  /** Its attack reaches enemies at connected locations too: the Ranged keyword. */
  ranged?: boolean;
  /** Played or used only while its rogue is Unseen (`isUnseen` in `engine/state.ts`): the Unseen keyword. */
  onlyUnseen?: boolean;
  action?: ActionPlay;
  fast?: FastPlay;
  abilities?: ItemAbility[];
}

export interface EnemyDef {
  category: "enemy";
  id: string;
  name: string;
  traits: string[];
  unique: boolean;
  defense: number;
  awareness: number;
  damage: number;
  health(state: GameState): number;
  hunter?(state: GameState): boolean;
  retaliate?: boolean;
  /** Rogues at its location can't pick locks or move unless hidden (Varick). */
  pinsRogues?: boolean;
  canMove?(state: GameState): boolean;
  /** Beside `canMove`: why it can't move now, in a sentence. */
  whyStill?(state: GameState): string;
  /** How far each attack it makes on a rogue raises the Alarm. */
  attackRaisesAlarm?: number;
  text: string;
}

export interface DangerDef {
  category: "danger";
  id: string;
  name: string;
  subtype: string;
  text: string;
  /** Resolves the danger for the rogue who drew it. Return "keep" if the card stays out (attached or in play). */
  resolve(ctx: CardContext): Gen<"discard" | "keep">;
  /** Injuries: hooks while in a rogue's play area. */
  injury?: {
    /** What the Move action costs while it's in play, instead of 1 action. */
    moveCost?: number;
    endOfTurn?(ctx: CardContext): Gen;
  };
  /** Attachments: hook at the end of each player phase. */
  attachment?: {
    endOfPlayerPhase(state: GameState, uid: Uid, cell: CellId): Gen<"discard" | "keep">;
  };
}

export type CardDef = PlayerCardDef | EnemyDef | DangerDef;

export interface LocationContext {
  state: GameState;
  rogue: RogueState;
  cell: CellId;
}

export interface LocationAction {
  id: string;
  label: string;
  /** How the card prints that it costs an action, up to where what it does begins: "As an action, ". */
  costText: string;
  limit: "rogueRound" | "rogueGame" | "groupGame" | null;
  canUse?(ctx: LocationContext): boolean;
  resolve(ctx: LocationContext): Gen;
}

export interface LocationDef {
  id: string;
  name: string;
  type: string;
  side: "front" | "back";
  /** Null when the card prints none. */
  defense: number | null;
  /** Locks printed on the card: a count, per rogue when perRogue. */
  locks: { count: number; perRogue: boolean } | null;
  /** Its rules, as printed, but for its On Reveal and what its action costs: `locationText` puts those before them, for a player to read. */
  text: string;
  /** What the card tells a tabletop player to set up ("Rogues start here."). The engine does it, so no player is shown it. */
  setupText?: string;
  /** What happens as it's revealed, printed after "On Reveal:". */
  revealText?: string;
  /** No rogue here can be hidden, by a Sneak or by a card. */
  noHiding?: boolean;
  onReveal?(ctx: LocationContext): Gen;
  /** When a rogue enters, unless the location has lost this ability ("onEnter" in disabled). */
  onEnter?(ctx: LocationContext): Gen;
  /** When a rogue ends their turn here. A turn that is held hasn't ended. */
  endOfTurn?(ctx: LocationContext): Gen;
  actions?: LocationAction[];
}

/** A map cell: a fixed location, or one drawn from a pool during setup. */
export type ScenarioCell =
  | { cell: CellId; front: string; back: string | null }
  | { cell: CellId; pool: string; back: string };

/** An Alarm level that sets off a scenario event once, the first time the Alarm reaches it. */
export interface AlarmThreshold {
  level: number;
  /** The event as players read it, once it has happened. */
  text: string;
  effect(state: GameState): Gen;
}

/** An objective and its rule. */
export interface ObjectiveDef extends Objective {
  /**
   * Where it stands. Once done or lost it stays so. With no rogue left in play
   * (`isOver`) nothing more can happen, so it is one or the other.
   */
  check(state: GameState): Pick<ObjectiveStatus, "standing" | "progress">;
}

export interface ScenarioDef {
  id: string;
  name: string;
  cells: ScenarioCell[];
  /** Which cells connect, each pair listed once. "Adjacent" means connected. */
  connections: [CellId, CellId][];
  /** Location def ids that pool cells draw from, without replacement. */
  pools: Record<string, string[]>;
  startCell: CellId;
  encounterDeck: [string, number][];
  setAside: string[];
  /** In ascending order of level. */
  alarmThresholds: AlarmThreshold[];
  objectives: ObjectiveDef[];
}
