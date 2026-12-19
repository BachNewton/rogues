/**
 * The shapes of card, rogue and location definitions. Content modules fill these
 * in; the engine looks them up by id.
 */
import type { Gen } from "./engine/prompt.ts";
import type {
  CardClass,
  CellId,
  EnemyState,
  GameResult,
  GameState,
  InPlayCard,
  RogueState,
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
  /** After this rogue removes the last lock from a location. */
  afterLastLockRemoved?(state: GameState, rogue: RogueState, cell: CellId): Gen;
}

/** An event played as one of the turn's actions. */
export interface ActionPlay {
  canPlay?(ctx: CardContext): boolean;
  resolve(ctx: CardContext): Gen;
}

/**
 * An event played without an action. "ownTurn" plays are offered alongside the
 * active rogue's actions; the rest are offered in reaction windows.
 */
export interface FastPlay {
  trigger: TriggerKind | "ownTurn";
  canPlay?(ctx: CardContext, trigger: Trigger | null): boolean;
  resolve(ctx: CardContext, trigger: Trigger | null): Gen;
}

export interface ItemAbility {
  id: string;
  label: string;
  /** "action" costs an action; "free" is offered alongside actions; a trigger kind is offered in that window. */
  timing: "action" | "free" | TriggerKind;
  exhaust?: boolean;
  spendUse?: boolean;
  canUse?(ctx: ItemContext, trigger: Trigger | null): boolean;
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
  text: string;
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
  /** Extra effect each time it attacks a rogue. */
  onAttack?(state: GameState, enemy: EnemyState): void;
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
    afterMove?(ctx: CardContext): void;
    endOfTurn?(ctx: CardContext): Gen;
  };
  /** Attachments: hook at the end of the round. */
  attachment?: {
    endOfRound(state: GameState, uid: Uid, cell: CellId): Gen<"discard" | "keep">;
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
  text: string;
  noHideAction?: boolean;
  onReveal?(ctx: LocationContext): Gen;
  /** When a rogue enters, unless the location has lost this ability ("onEnter" in disabled). */
  onEnter?(ctx: LocationContext): Gen;
  actions?: LocationAction[];
}

/** A map cell: a fixed location, or one drawn from a pool during setup. */
export type ScenarioCell =
  | { cell: CellId; front: string; back: string | null }
  | { cell: CellId; pool: string; back: string };

export interface ScenarioDef {
  id: string;
  name: string;
  cells: ScenarioCell[];
  /** Location def ids that pool cells draw from, without replacement. */
  pools: Record<string, string[]>;
  startCell: CellId;
  encounterDeck: [string, number][];
  setAside: string[];
  objectives(state: GameState): GameResult["objectives"];
}
