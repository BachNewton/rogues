/**
 * What each of a rogue's cards can do right now, and why not: the state of every
 * card in their hand and of every ability of their cards in play. Lives in the
 * engine, worded here, so the client only shows it.
 */

import { notUnseen } from "./content/explain.ts";
import { cardText } from "./content/registry.ts";
import type { Blocker, Explanation, FastPlay, ItemAbility, PlayerCardDef } from "./defs.ts";
import { playCost } from "./engine/effects.ts";
import { canAfford, canPlay } from "./engine/play.ts";
import { defOf, getRogue, isUnseen, playerDefOf, rogueDef } from "./engine/state.ts";
import type {
  GameState,
  InPlayCard,
  Option,
  Prompt,
  RogueId,
  RogueState,
  Trigger,
  TriggerKind,
  Uid,
} from "./types.ts";

/** Why a card can't be played or used right now. */
export type BlockedReason =
  /** Played on your own turn, and it's another rogue's. */
  | { kind: "notYourTurn"; activeRogue: RogueId }
  /** Costs an action, and the turn has none left: with `forEvents`, none but one that only an event can spend. */
  | { kind: "noActionsLeft"; forEvents: boolean }
  | { kind: "notEnoughGear"; need: number; have: number }
  /** Exhausts when used, and is exhausted until the next Refresh. */
  | { kind: "exhausted" }
  | { kind: "noUsesLeft" }
  /**
   * Played on your own turn, but the game is somewhere else: another phase
   * (`phase`), or your turn is waiting on another prompt (`prompt`), or it's over.
   */
  | { kind: "turnPhase"; phase: GameState["phase"]; prompt: Prompt["kind"] | null }
  /** The card's own condition: the state's plain and detail lines say which. */
  | { kind: "conditionNotMet" }
  /**
   * It would be playable or usable this instant, but for something in play that
   * forbids it: `by`, all of which would have to go. Never when anything else is
   * in the way too, such as the turn, its actions, gear, or nothing to use it on.
   */
  | { kind: "stopped"; by: [Blocker, ...Blocker[]] };

/** The moment a Fast card or item ability waits for. */
export interface WaitingFor {
  trigger: TriggerKind;
  /** A few plain words: "an attack", "a roll". */
  label: string;
}

export type CardStatus =
  /** Can be played or used now: `options` are its ids in the pending prompt. */
  | { status: "ready"; options: string[] }
  /** A Fast card or item ability whose moment hasn't come. */
  | { status: "waiting"; waitingFor: WaitingFor }
  | { status: "blocked"; reason: BlockedReason };

export type CardState = CardStatus & {
  uid: Uid;
  zone: "hand" | "inPlay";
  /** For a card in play: which of its abilities this is about. */
  ability?: string;
  /** One short line for players. */
  plain: string;
  /** The rule and the facts behind it, for the designer and the engineer. */
  detail: string;
};

/** What a Fast card or item ability waits for, unless the card says otherwise (`waitsFor`). */
const WAITS_FOR: Record<TriggerKind, string> = {
  beforeTest: "any test before the roll",
  afterRoll: "a roll",
  wouldTakeDamage: "incoming damage",
  encounterDrawn: "an encounter card being drawn",
};

const PHASE_NAMES: Record<GameState["phase"], string> = {
  setup: "setup",
  openingHands: "opening hands",
  refresh: "Refresh",
  turns: "player turns",
  endOfPlayerPhase: "end of the player phase",
  threat: "threat phase",
  over: "end of the game",
};

/** The state of every card in the rogue's hand, then of every ability of their cards in play. */
export function cardStates(state: GameState, rogueId: RogueId): CardState[] {
  const rogue = getRogue(state, rogueId);
  const hand = rogue.hand.map((uid) => handCardState(state, rogue, uid));
  const inPlay = rogue.inPlay.flatMap((item) => {
    const def = defOf(state, item.uid);
    if (def.category !== "player") return []; // injuries
    return (def.abilities ?? []).map((ability) => abilityState(state, rogue, item, ability));
  });
  return [...hand, ...inPlay];
}

// ── Working out the status ────────────────────────────────────────────────────

/** A status and, for a condition, the card's own explanation. */
interface Found {
  status: CardStatus;
  why?: Explanation;
  /** For waiting: it is that moment now, but the card's condition doesn't hold. */
  notThisTime?: Explanation;
}

function myOptions(state: GameState, rogue: RogueState, match: (o: Option) => boolean): string[] {
  return (state.pending?.options ?? [])
    .filter((o) => o.player === rogue.id && match(o))
    .map((o) => o.id);
}

const blocked = (reason: BlockedReason, why?: Explanation): Found => ({
  status: { status: "blocked", reason },
  ...(why ? { why } : {}),
});

/** What playing or using something spends of the turn: an action, one that an event can also find among those kept for events, or none. */
type Spends = "action" | "eventAction" | "nothing";

/** Whether the rogue's turn is the moment to play something from it; the reason if not. */
function turnBlock(state: GameState, rogue: RogueState, spends: Spends): Found | null {
  const prompt = state.pending;
  const phase: BlockedReason = {
    kind: "turnPhase",
    phase: state.phase,
    prompt: prompt?.kind ?? null,
  };
  if (state.phase !== "turns") return blocked(phase);
  if (state.activeRogue !== rogue.id) {
    return state.activeRogue
      ? blocked({ kind: "notYourTurn", activeRogue: state.activeRogue })
      : blocked(phase);
  }
  if (prompt?.kind !== "action" || !prompt.players.includes(rogue.id)) return blocked(phase);
  if (spends === "nothing" || rogue.actionsLeft > 0) return null;
  const forEvents = rogue.eventActionsLeft > 0;
  if (forEvents && spends === "eventAction") return null;
  return blocked({ kind: "noActionsLeft", forEvents });
}

/** A card or ability played in a window: waiting, unless its moment is now and only gear stops it. */
function reactionStatus(
  state: GameState,
  trigger: TriggerKind,
  waitsFor: string | undefined,
  holds: (t: Trigger) => boolean,
  whyNot: ((t: Trigger) => Explanation) | undefined,
  gear: Found | null,
): Found {
  const now = state.pending?.trigger;
  const waiting: CardStatus = {
    status: "waiting",
    waitingFor: { trigger, label: waitsFor ?? WAITS_FOR[trigger] },
  };
  if (now?.kind !== trigger) return { status: waiting };
  if (holds(now)) return gear ?? { status: waiting };
  return whyNot ? { status: waiting, notThisTime: whyNot(now) } : { status: waiting };
}

function handCardState(state: GameState, rogue: RogueState, uid: Uid): CardState {
  const def = playerDefOf(state, uid);
  const ctx = { state, rogue, uid };
  const ready = myOptions(state, rogue, (o) => o.kind === "play" && o.card === uid);
  const gear = canAfford(state, rogue, uid)
    ? null
    : blocked({ kind: "notEnoughGear", need: playCost(state, rogue, uid), have: rogue.gear });
  let found: Found;
  if (ready.length > 0) {
    found = { status: { status: "ready", options: ready } };
  } else if (def.fast && def.fast.trigger !== "ownTurn") {
    const fast = def.fast as FastPlay & { trigger: TriggerKind };
    found = reactionStatus(
      state,
      fast.trigger,
      fast.waitsFor,
      (t) => canPlay(state, rogue, uid, t),
      fast.whyNot ? (t) => fast.whyNot?.(ctx, t) as Explanation : undefined,
      gear,
    );
  } else {
    const ownTurnFast = def.fast?.trigger === "ownTurn";
    const spends = ownTurnFast ? "nothing" : def.type === "event" ? "eventAction" : "action";
    found =
      turnBlock(state, rogue, spends) ??
      gear ??
      unmet(
        state,
        rogue,
        def,
        "played",
        (def.fast ? def.fast.whyNot?.(ctx, null) : def.action?.whyNot?.(ctx)) ??
          genericWhy(def.name, cardText(def)),
      );
  }
  return { ...found.status, uid, zone: "hand", ...word(state, rogue, def, found) };
}

/** A card whose condition is all that is in the way, given its own explanation: stopped by something in play, or simply not met. */
function unmet(
  state: GameState,
  rogue: RogueState,
  def: PlayerCardDef,
  played: "played" | "used",
  own: Explanation,
): Found {
  const by = own.stoppedBy;
  if (def.onlyUnseen && !isUnseen(state, rogue)) {
    // An enemy that stops the card can also be the only one that sees its rogue.
    const others = state.enemies.filter(
      (e) => !by?.some((b) => b.kind === "enemy" && b.enemy === e.uid),
    );
    if (!by || !isUnseen({ ...state, enemies: others }, rogue)) {
      return blocked({ kind: "conditionNotMet" }, notUnseen(state, rogue, def.name, played));
    }
  }
  return blocked(by ? { kind: "stopped", by } : { kind: "conditionNotMet" }, own);
}

function genericWhy(name: string, text: string): Explanation {
  return { plain: "Can't be played right now", detail: `${name}'s condition isn't met: "${text}"` };
}

function abilityState(
  state: GameState,
  rogue: RogueState,
  item: InPlayCard,
  ability: ItemAbility,
): CardState {
  const def = playerDefOf(state, item.uid);
  const ctx = { state, rogue, uid: item.uid, item };
  const ready = myOptions(
    state,
    rogue,
    (o) => o.kind === "ability" && o.card === item.uid && o.ability === ability.id,
  );
  const need = ability.gear ?? 0;
  const gear =
    rogue.gear >= need ? null : blocked({ kind: "notEnoughGear", need, have: rogue.gear });
  let found: Found;
  if (ready.length > 0) {
    found = { status: { status: "ready", options: ready } };
  } else if (ability.exhaust && item.exhausted) {
    found = blocked({ kind: "exhausted" });
  } else if (ability.spendUse && item.usesLeft !== null && item.usesLeft <= 0) {
    found = blocked({ kind: "noUsesLeft" });
  } else if (ability.timing !== "action" && ability.timing !== "free") {
    const timing = ability.timing;
    found = reactionStatus(
      state,
      timing,
      ability.waitsFor,
      (t) => !ability.canUse || ability.canUse(ctx, t),
      ability.whyNot ? (t) => ability.whyNot?.(ctx, t) as Explanation : undefined,
      gear,
    );
  } else {
    found =
      turnBlock(state, rogue, ability.timing === "action" ? "action" : "nothing") ??
      gear ??
      unmet(
        state,
        rogue,
        def,
        "used",
        ability.whyNot?.(ctx, null) ?? genericWhy(`${def.name}: ${ability.label}`, cardText(def)),
      );
  }
  return {
    ...found.status,
    uid: item.uid,
    zone: "inPlay",
    ability: ability.id,
    ...word(state, rogue, def, found, ability),
  };
}

// ── Wording ───────────────────────────────────────────────────────────────────

/** Every state's plain and detail lines, worded in one place. */
function word(
  state: GameState,
  rogue: RogueState,
  def: PlayerCardDef,
  found: Found,
  ability?: ItemAbility,
): Explanation {
  // Every card in play has one ability, so the card's name is enough; name the ability if not.
  const name =
    ability && (def.abilities?.length ?? 0) > 1 ? `${def.name} (${ability.label})` : def.name;
  const who = rogueDef(rogue).name;
  const status = found.status;
  switch (status.status) {
    case "ready": {
      const option = state.pending?.options.find((o) => o.id === status.options[0]);
      return {
        plain: ability ? "Ready to use" : "Ready to play",
        detail: `${name} is offered now as "${option?.label ?? status.options[0]}".`,
      };
    }
    case "waiting": {
      const label = status.waitingFor.label;
      const base = `${name} waits for ${label} (the "${status.waitingFor.trigger}" timing).`;
      return {
        plain: `Waits for ${label}`,
        detail: found.notThisTime
          ? `${base} It is that moment now, but not this time: ${found.notThisTime.detail}`
          : `${base} That moment isn't now.`,
      };
    }
    case "blocked":
      return wordBlocked(
        state,
        status.reason,
        name,
        who,
        found.why,
        def,
        ability ? "used" : "played",
      );
  }
}

function wordBlocked(
  state: GameState,
  reason: BlockedReason,
  name: string,
  who: string,
  why: Explanation | undefined,
  def: PlayerCardDef,
  played: "played" | "used",
): Explanation {
  switch (reason.kind) {
    case "notYourTurn": {
      const active = rogueDef(getRogue(state, reason.activeRogue)).name;
      return {
        plain: "Not your turn",
        detail: `${name} is ${played} on your own turn, and it is ${active}'s turn.`,
      };
    }
    case "noActionsLeft":
      if (reason.forEvents) {
        return {
          plain: "The action left is for an event",
          detail: `${name} takes one of the turn's actions, and the one ${who} has left can only be used to play an Event.`,
        };
      }
      return {
        plain: "No actions left",
        detail: `${name} takes one of the turn's actions, and ${who} has none left.`,
      };
    case "notEnoughGear": {
      // Only playing a card can be discounted: an ability costs what it says.
      const discount = played === "played" ? def.cost - reason.need : 0;
      return {
        plain: `Needs ${reason.need} gear`,
        detail: `${name} costs ${reason.need} gear${played === "used" ? " to use" : ""}${discount > 0 ? ` (${def.cost}, less ${discount})` : ""}, and ${who} has ${reason.have}.`,
      };
    }
    case "exhausted":
      return {
        plain: "Exhausted until the next round",
        detail: `${name} exhausts when used, and readies at the next Refresh.`,
      };
    case "noUsesLeft":
      return {
        plain: "No uses left",
        detail: `${name} spends a use, and ${def.name} has none left.`,
      };
    case "turnPhase":
      if (reason.phase === "over") {
        return {
          plain: "The game is over",
          detail: `${name} can't be ${played}: the game is over.`,
        };
      }
      if (reason.phase !== "turns") {
        return {
          plain: `Not during the ${PHASE_NAMES[reason.phase]}`,
          detail: `${name} is ${played} during your own turn, and the game is in the ${PHASE_NAMES[reason.phase]}.`,
        };
      }
      // Nobody is asked anything yet: the rules are still playing out what was done.
      if (reason.prompt === null) {
        return {
          plain: "Something is still happening",
          detail: `${name} is ${played} from your turn's options, once what is happening now is over.`,
        };
      }
      return {
        plain: "Finish what's happening first",
        detail: `${name} is ${played} from your turn's options, and the game is waiting on a ${reason.prompt} prompt: "${state.pending?.message ?? ""}".`,
      };
    case "conditionNotMet":
    case "stopped":
      return why ?? genericWhy(name, cardText(def));
  }
}
