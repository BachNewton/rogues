/**
 * Reaction windows: moments when Fast cards and item abilities can be used.
 *
 * Every active rogue with something playable may respond. The window stays open
 * until each of them has passed since the last response; a window nobody can
 * respond to is skipped without asking.
 */
import type { GameState, Option, Trigger } from "../types.ts";
import { canAfford, canUseAbility, playEvent, useAbility } from "./play.ts";
import type { Gen } from "./prompt.ts";
import { activeRogues, cardName, defOf, getRogue, playerDefOf } from "./state.ts";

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
  }
  return options;
}

const WINDOW_MESSAGES: Record<Trigger["kind"], string> = {
  startOfRound: "Start of the round",
  beforeTest: "Before the roll",
  afterRoll: "After the roll",
  wouldTakeDamage: "Damage incoming",
  encounterDrawn: "Encounter drawn",
  afterMove: "After moving",
};

export function* openWindow(state: GameState, trigger: Trigger): Gen {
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
    const rogue = getRogue(state, answer.player);
    if (answer.kind === "play" && answer.card !== undefined) {
      yield* playEvent(state, rogue, answer.card, trigger);
    } else if (answer.kind === "ability" && answer.card !== undefined && answer.ability) {
      yield* useAbility(state, rogue, answer.card, answer.ability, trigger);
    }
    passed.clear();
  }
}
