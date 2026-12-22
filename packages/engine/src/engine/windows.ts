/**
 * Reaction windows: moments when Fast cards and item abilities can be used.
 *
 * Every active rogue with something playable may respond. The window stays open
 * until each of them has passed since the last response; a window nobody can
 * respond to is skipped without asking.
 *
 * The moment before a roll is not a window but the test prompt (skillTest.ts):
 * it always asks the testing rogue, who closes it by rolling.
 */
import type {
  GameState,
  Option,
  RogueState,
  SkillTest,
  TestBoost,
  Trigger,
  Uid,
} from "../types.ts";
import { canAfford, canUseAbility, playEvent, resolvingEffect, useAbility } from "./play.ts";
import type { Gen } from "./prompt.ts";
import { activeRogues, cardName, defOf, getRogue, playerDefOf, rogueDef } from "./state.ts";

/** Everything any rogue could do in response to a trigger. */
export function reactionOptions(state: GameState, trigger: Trigger): Option[] {
  const options: Option[] = [];
  for (const rogue of activeRogues(state)) {
    for (const uid of rogue.hand) {
      const def = playerDefOf(state, uid);
      const fast = def.fast;
      if (!fast || fast.trigger !== trigger.kind) continue;
      if (!canAfford(state, rogue, uid)) continue;
      if (fast.canPlay && !fast.canPlay({ state, rogue, uid }, trigger)) continue;
      options.push({
        id: `play:${uid}`,
        player: rogue.id,
        kind: "play",
        label: `Play ${def.name}`,
        card: uid,
      });
    }
    for (const item of rogue.inPlay) {
      const def = defOf(state, item.uid);
      if (def.category !== "player") continue;
      for (const ability of def.abilities ?? []) {
        if (ability.timing !== trigger.kind) continue;
        if (!canUseAbility(state, rogue, item, ability, trigger)) continue;
        options.push({
          id: `ability:${item.uid}:${ability.id}`,
          player: rogue.id,
          kind: "ability",
          label: `${cardName(state, item.uid)}: ${ability.label}`,
          card: item.uid,
          ability: ability.id,
        });
      }
    }
    if (trigger.kind === "beforeTest" && trigger.test.rogue === rogue.id) {
      const own = ownTestAbilityOption(state, rogue, trigger.test);
      if (own) options.push(own);
    }
  }
  return options;
}

const WINDOW_MESSAGES: Record<Exclude<Trigger["kind"], "beforeTest">, string> = {
  afterRoll: "After the roll",
  wouldTakeDamage: "Damage incoming",
  encounterDrawn: "Encounter drawn",
  afterMove: "After moving",
};

export function* openWindow(
  state: GameState,
  trigger: Exclude<Trigger, { kind: "beforeTest" }>,
): Gen {
  const passed = new Set<string>();
  while (true) {
    const options = reactionOptions(state, trigger).filter((o) => !passed.has(o.player));
    if (options.length === 0) return;
    const players = [...new Set(options.map((o) => o.player))];
    for (const player of players) {
      options.push({ id: `pass:${player}`, player, kind: "pass", label: "Pass" });
    }
    const answer = yield {
      kind: "window",
      players,
      message: WINDOW_MESSAGES[trigger.kind],
      options,
      trigger,
    };
    if (answer.kind === "refresh") continue;
    if (answer.kind === "pass") {
      passed.add(answer.player);
      continue;
    }
    yield* respond(state, answer, trigger);
    if (settled(trigger)) return;
    passed.clear();
  }
}

/** Nothing is left to respond to: the damage was prevented, or the encounter card cancelled. */
function settled(trigger: Trigger): boolean {
  if (trigger.kind === "wouldTakeDamage") return trigger.prevented;
  if (trigger.kind === "encounterDrawn") return trigger.cancelled;
  return false;
}

/** Carries out a reaction chosen from reactionOptions. */
export function* respond(state: GameState, answer: Option, trigger: Trigger): Gen {
  const rogue = getRogue(state, answer.player);
  const test = trigger.kind === "beforeTest" || trigger.kind === "afterRoll" ? trigger.test : null;
  const before = test && { ...test };
  if (answer.kind === "play" && answer.card !== undefined) {
    yield* playEvent(state, rogue, answer.card, trigger);
  } else if (answer.kind === "ability" && answer.card !== undefined && answer.ability) {
    yield* useAbility(state, rogue, answer.card, answer.ability, trigger);
  } else if (answer.kind === "rogueAbility" && trigger.kind === "beforeTest" && before) {
    const ability = rogueDef(rogue).beforeOwnTest;
    if (!ability) throw new Error(`${rogue.id} has no ability to use before a test`);
    yield* resolvingEffect(
      state,
      { kind: "rogue", rogue: rogue.id },
      ability.resolve(state, rogue, trigger.test),
    );
    // Recorded even if it added nothing: the record is what makes it once per test.
    trigger.test.boosts.push({
      ...boostBetween(before, trigger.test),
      card: null,
      rogueAbility: rogue.id,
      label: `${rogueDef(rogue).name}'s ability`,
    });
    return;
  }
  if (test && before && answer.card !== undefined) recordBoost(state, test, before, answer.card);
}

/** The testing rogue's own ability as an option at their test prompt, if they can use it now. */
function ownTestAbilityOption(state: GameState, rogue: RogueState, test: SkillTest): Option | null {
  const def = rogueDef(rogue);
  const ability = def.beforeOwnTest;
  if (!ability) return null;
  // A rogue has one ability, so a boost from it means it has been used on this test.
  if (test.boosts.some((b) => b.rogueAbility === rogue.id)) return null;
  if (ability.canUse && !ability.canUse(state, rogue, test)) return null;
  return {
    id: `rogueAbility:${rogue.id}`,
    player: rogue.id,
    kind: "rogueAbility",
    label: `${def.name}: ${ability.label}`,
    rogue: rogue.id,
  };
}

/** What a test gained between two moments. */
function boostBetween(
  before: SkillTest,
  after: SkillTest,
): Pick<TestBoost, "amount" | "bonusDamage" | "extraLocks"> {
  return {
    amount: after.bonus - before.bonus,
    bonusDamage: after.bonusDamage - before.bonusDamage,
    extraLocks: after.extraLocks - before.extraLocks,
  };
}

/** Notes what a response added to a test, so the test can say where its bonuses came from. */
function recordBoost(state: GameState, test: SkillTest, before: SkillTest, card: Uid): void {
  const boost: TestBoost = { card, label: cardName(state, card), ...boostBetween(before, test) };
  if (boost.amount !== 0 || boost.bonusDamage !== 0 || boost.extraLocks !== 0) {
    test.boosts.push(boost);
  }
}
