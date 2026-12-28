/** The active rogue's turn: what they can do, and doing it. */
import { getLocationDef } from "../content/registry.ts";
import type { LocationAction } from "../defs.ts";
import type { GameState, Option, RogueState } from "../types.ts";
import { canMove, discardFromHand, drawCards, gainGear, lockTargets } from "./effects.ts";
import { moveRogue } from "./moving.ts";
import {
  canAfford,
  canPlay,
  canUseAbility,
  playEvent,
  playItem,
  resolvingEffect,
  useAbility,
} from "./play.ts";
import type { Gen } from "./prompt.ts";
import {
  attackTargets,
  attemptAttack,
  attemptPickLock,
  attemptSneak,
  sneakTarget,
} from "./rules.ts";
import {
  cardName,
  defOf,
  enemyDef,
  getEnemy,
  getLocation,
  neighbours,
  playerDefOf,
  rogueDef,
  visibleSide,
} from "./state.ts";

/** The gear a rogue gains for scrapping a card from their hand. */
export const SCRAP_GEAR = 2;

function locationName(state: GameState, cell: string): string {
  return visibleSide(getLocation(state, cell)).name;
}

function limitKey(cell: string, action: LocationAction): string {
  return `${cell}:${action.id}`;
}

function locationActionAvailable(
  state: GameState,
  rogue: RogueState,
  action: LocationAction,
): boolean {
  const cell = rogue.location as string;
  const key = limitKey(cell, action);
  if (action.limit === "rogueRound" && rogue.usedThisRound.includes(key)) return false;
  if (action.limit === "rogueGame" && rogue.usedThisGame.includes(key)) return false;
  if (action.limit === "groupGame" && state.usedByGroup.includes(key)) return false;
  return action.canUse ? action.canUse({ state, rogue, cell }) : true;
}

/** How many actions the Move action costs the rogue: none if their next move is free (Lydia), else 1, unless an injury in play raises it. */
export function moveActionCost(state: GameState, rogue: RogueState): number {
  if (rogue.freeMove) return 0;
  let cost = 1;
  for (const card of rogue.inPlay) {
    const def = defOf(state, card.uid);
    if (def.category === "danger") cost = Math.max(cost, def.injury?.moveCost ?? 1);
  }
  return cost;
}

/** What every rogue has to spend on a turn. */
const ACTIONS_A_TURN = 4;

/** One kind of action: how many of them a turn gives the rogue, and how many are left. */
export interface ActionCount {
  each: number;
  left: number;
}

/** A rogue's actions, by kind: those that pay for anything, and those that only playing an event can spend, null for a rogue who gets none. */
export interface RogueActions {
  any: ActionCount;
  event: ActionCount | null;
}

/** What a turn gives this rogue to spend, and how much of it is left; none is, but on their turn. */
export function rogueActions(rogue: RogueState): RogueActions {
  const forEvents = rogueDef(rogue).eventActions ?? 0;
  return {
    any: { each: ACTIONS_A_TURN, left: rogue.actionsLeft },
    event: forEvents > 0 ? { each: forEvents, left: rogue.eventActionsLeft } : null,
  };
}

/** What a rogue's turn has left to spend: "2 actions left", with the ones only an event can spend told apart. */
export function actionsLeftText({ actionsLeft, eventActionsLeft }: RogueState): string {
  const count = (n: number) => `${n} action${n === 1 ? "" : "s"} left`;
  if (eventActionsLeft === 0) return count(actionsLeft);
  if (actionsLeft === 0) return `${count(eventActionsLeft)}, for an event`;
  return `${count(actionsLeft)}, and ${eventActionsLeft} for an event`;
}

/** Every option the active rogue has right now. Always includes ending the turn, and holding it until they commit to it. */
export function turnOptions(state: GameState, rogue: RogueState): Option[] {
  const player = rogue.id;
  const endTurn: Option = { id: "endTurn", player, kind: "endTurn", label: "End turn" };
  const hold: Option = { id: "hold", player, kind: "hold", label: "Hold" };
  const passing = rogue.turn === "offered" ? [hold, endTurn] : [endTurn];
  if (!rogue.location) return passing;
  const here = rogue.location;
  const options: Option[] = [];
  /** Offered only when the rogue has enough actions left to pay for it. */
  const action = (option: Omit<Option, "player" | "actionCost">, cost = 1) => {
    if (rogue.actionsLeft >= cost) options.push({ ...option, player, actionCost: cost });
  };
  const free = (option: Omit<Option, "player" | "actionCost">) =>
    options.push({ ...option, player, actionCost: 0 });

  // A move can cost nothing, so it isn't only for a rogue with actions left.
  const moveCost = moveActionCost(state, rogue);
  for (const cell of neighbours(state, here)) {
    if (!canMove(state, rogue, cell)) continue;
    action(
      { id: `move:${cell}`, kind: "move", label: `Move to ${locationName(state, cell)}`, cell },
      moveCost,
    );
  }
  /** An event is paid for with an action only events can spend, for as long as the rogue has one. */
  const playEventCard = (option: Omit<Option, "player" | "actionCost">) => {
    if (rogue.eventActionsLeft > 0) {
      options.push({ ...option, player, actionCost: 1, eventAction: true });
    } else action(option);
  };
  if (rogue.actionsLeft > 0 || rogue.eventActionsLeft > 0) {
    for (const cell of lockTargets(state, rogue)) {
      action({
        id: `pickLock:${cell}`,
        kind: "pickLock",
        label: `Pick a lock at ${locationName(state, cell)}`,
        cell,
      });
    }
    for (const enemy of attackTargets(state, rogue)) {
      action({
        id: `attack:${enemy}`,
        kind: "attack",
        label: `Attack ${enemyDef(getEnemy(state, enemy)).name}`,
        enemy,
      });
    }
    if (sneakTarget(state, rogue) !== null) {
      action({ id: "sneak", kind: "sneak", label: "Sneak" });
    }
    action({ id: "draw", kind: "draw", label: "Draw a card" });
    for (const uid of rogue.hand) {
      action({
        id: `scrap:${uid}`,
        kind: "scrap",
        label: `Scrap ${cardName(state, uid)} for ${SCRAP_GEAR} gear`,
        card: uid,
      });
    }
    for (const uid of rogue.hand) {
      const def = playerDefOf(state, uid);
      if (!canAfford(state, rogue, uid)) continue;
      if (def.type === "item" || def.type === "ally") {
        action({ id: `play:${uid}`, kind: "play", label: `Play ${def.name}`, card: uid });
      } else if (def.action && canPlay(state, rogue, uid, null)) {
        playEventCard({ id: `play:${uid}`, kind: "play", label: `Play ${def.name}`, card: uid });
      }
    }
    for (const item of rogue.inPlay) {
      const def = defOf(state, item.uid);
      if (def.category !== "player") continue;
      for (const ability of def.abilities ?? []) {
        if (ability.timing !== "action") continue;
        if (!canUseAbility(state, rogue, item, ability, null)) continue;
        action({
          id: `ability:${item.uid}:${ability.id}`,
          kind: "ability",
          label: `${def.name}: ${ability.label}`,
          card: item.uid,
          ability: ability.id,
        });
      }
    }
    const location = getLocation(state, here);
    for (const locationAction of getLocationDef(location.front).actions ?? []) {
      if (!locationActionAvailable(state, rogue, locationAction)) continue;
      action({
        id: `location:${locationAction.id}`,
        kind: "locationAction",
        label: locationAction.label,
        cell: here,
        ability: locationAction.id,
      });
    }
  }

  for (const uid of rogue.hand) {
    const def = playerDefOf(state, uid);
    if (def.fast?.trigger !== "ownTurn" || !canAfford(state, rogue, uid)) continue;
    if (!canPlay(state, rogue, uid, null)) continue;
    free({ id: `play:${uid}`, kind: "play", label: `Play ${def.name}`, card: uid });
  }
  for (const item of rogue.inPlay) {
    const def = defOf(state, item.uid);
    if (def.category !== "player") continue;
    for (const ability of def.abilities ?? []) {
      if (ability.timing !== "free") continue;
      if (!canUseAbility(state, rogue, item, ability, null)) continue;
      free({
        id: `ability:${item.uid}:${ability.id}`,
        kind: "ability",
        label: `${def.name}: ${ability.label}`,
        card: item.uid,
        ability: ability.id,
      });
    }
  }

  options.push(...passing);
  return options;
}

/** Carries out one of the options from turnOptions. The caller has already spent the action. */
export function* performTurnOption(state: GameState, rogue: RogueState, option: Option): Gen {
  switch (option.kind) {
    case "move":
      yield* moveRogue(state, rogue, option.cell as string);
      return;
    case "pickLock":
      yield* attemptPickLock(state, rogue, option.cell as string);
      return;
    case "attack":
      yield* attemptAttack(state, rogue, option.enemy as number);
      return;
    case "sneak":
      yield* attemptSneak(state, rogue);
      return;
    case "draw":
      yield* drawCards(state, rogue, 1);
      return;
    case "scrap":
      discardFromHand(state, rogue, option.card as number);
      gainGear(state, rogue, SCRAP_GEAR);
      return;
    case "play": {
      const uid = option.card as number;
      const def = playerDefOf(state, uid);
      if (def.type === "event") yield* playEvent(state, rogue, uid, null);
      else playItem(state, rogue, uid);
      return;
    }
    case "ability":
      yield* useAbility(state, rogue, option.card as number, option.ability as string, null);
      return;
    case "locationAction": {
      const cell = option.cell as string;
      const locationAction = getLocationDef(getLocation(state, cell).front).actions?.find(
        (a) => a.id === option.ability,
      );
      if (!locationAction) throw new Error(`No location action ${option.ability}`);
      const key = limitKey(cell, locationAction);
      if (locationAction.limit === "rogueRound") rogue.usedThisRound.push(key);
      if (locationAction.limit === "rogueGame") rogue.usedThisGame.push(key);
      if (locationAction.limit === "groupGame") state.usedByGroup.push(key);
      yield* resolvingEffect(
        state,
        { kind: "location", cell },
        locationAction.resolve({ state, rogue, cell }),
      );
      return;
    }
    default:
      throw new Error(`Not a turn option: ${option.kind}`);
  }
}
