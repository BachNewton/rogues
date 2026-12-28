/** Player cards: the five classes, the neutral cards, and Jailbreak's rewards. */
import type { CardContext, Explanation, ItemAbility, PlayerCardDef } from "../defs.ts";
import {
  addRoundTestBonus,
  canMove,
  dealDamage,
  discardFromDeck,
  discardFromPlay,
  drawCards,
  gainGear,
  heal,
  hide,
  lockTargets,
  loseGear,
  nearbyLockedCells,
  raiseAlarm,
  removeLocks,
} from "../engine/effects.ts";
import { canBeMoved, damageEnemy, discardEnemy, moveEnemyTo } from "../engine/enemies.ts";
import { holdRoom, keepersOf } from "../engine/leaving.ts";
import { moveRogue } from "../engine/moving.ts";
import { type ChoiceAnswer, choose, chooseCards, type Gen } from "../engine/prompt.ts";
import {
  type AttackOptions,
  type AttemptOptions,
  attackTargets,
  attemptAttack,
  attemptPickLock,
  attemptSneak,
  nearbyEnemies,
  sneakTarget,
} from "../engine/rules.ts";
import { evaluate, skillTest } from "../engine/skillTest.ts";
import {
  activeRogues,
  canHide,
  cardName,
  defOf,
  enemyDef,
  getEnemy,
  getLocation,
  getRogue,
  neighbours,
  playerDefOf,
  rogueDef,
  roguesAt,
  visibleSide,
} from "../engine/state.ts";
import { deckOf, discardOf, moveCard, shufflePile } from "../engine/zones.ts";
import type { CellId, RogueState, SkillTest, Trigger, Uid } from "../types.ts";
import {
  aroundRogue,
  cantBeHidden,
  cantSneak,
  condition,
  describeTest,
  keptHere,
  nameOf,
  noEnemyNearby,
  noEnemyToAttack,
  noLockToPick,
  place,
  places,
  triggerTest,
} from "./explain.ts";

// ── Shared pieces ─────────────────────────────────────────────────────────────

function* chooseCell(ctx: CardContext, cells: CellId[], message: string): Gen<CellId> {
  return yield* choose(
    ctx.rogue.id,
    message,
    cells.map((cell) => ({
      value: cell,
      label: visibleSide(getLocation(ctx.state, cell)).name,
      cell,
    })),
  );
}

function enemyAnswers(ctx: CardContext, enemies: Uid[]): ChoiceAnswer[] {
  return enemies.map((uid) => ({
    value: String(uid),
    label: `${enemyDef(getEnemy(ctx.state, uid)).name} (${getEnemy(ctx.state, uid).location})`,
    enemy: uid,
  }));
}

function* chooseEnemy(ctx: CardContext, enemies: Uid[], message: string): Gen<Uid> {
  return Number(yield* choose(ctx.rogue.id, message, enemyAnswers(ctx, enemies)));
}

/** Enemies They Went That Way can do something about: a Unique one only hides the rogue, so not where nobody can be hidden. */
function misleadable(ctx: CardContext): Uid[] {
  const near = nearbyEnemies(ctx.state, ctx.rogue);
  if (canHide(ctx.state, ctx.rogue)) return near;
  return near.filter((uid) => !enemyDef(getEnemy(ctx.state, uid)).unique);
}

function* chooseRogue(ctx: CardContext, rogues: RogueState[], message: string): Gen<RogueState> {
  const answer = yield* choose(
    ctx.rogue.id,
    message,
    rogues.map((r) => ({ value: r.id, label: rogueDef(r).name, rogue: r.id })),
  );
  return getRogue(ctx.state, answer);
}

/** An event card's own test: the trigger's test belongs to the card's player. */
function ownTest(ctx: CardContext, trigger: Trigger | null) {
  if (!trigger || (trigger.kind !== "beforeTest" && trigger.kind !== "afterRoll")) return null;
  return trigger.test.rogue === ctx.rogue.id ? trigger.test : null;
}

/**
 * Why a card played on a test of your own can't be played on this one: there is
 * no test, it's another rogue's, or (`wrongKind`) it's the wrong kind of test.
 */
function notOwnTest(
  ctx: CardContext,
  trigger: Trigger | null,
  name: string,
  rule = "on your own test, before the roll",
  wrongKind = "Not your test",
): Explanation {
  const test = triggerTest(trigger);
  if (!test) {
    return {
      plain: "No test right now",
      detail: `${name} is played ${rule}. No test is being made.`,
    };
  }
  const detail = `${name} is played ${rule}. This test is ${describeTest(ctx.state, test)}.`;
  return { plain: test.rogue === ctx.rogue.id ? wrongKind : "Not your test", detail };
}

/** The enemies a weapon can attack: at the rogue's location, and at connected ones if it is Ranged. */
function weaponTargets(ctx: CardContext): Uid[] {
  return attackTargets(ctx.state, ctx.rogue, playerDefOf(ctx.state, ctx.uid).ranged);
}

/** An item that attacks an enemy as an action, spending a use. */
function weaponAttack(
  costText: string,
  options: (ctx: CardContext, enemy: Uid) => AttackOptions,
): NonNullable<PlayerCardDef["abilities"]> {
  return [
    {
      id: "attack",
      label: "Attack",
      timing: "action",
      spendUse: true,
      costText,
      canUse: (ctx) => weaponTargets(ctx).length > 0,
      whyNot: (ctx) => {
        const { name, ranged } = playerDefOf(ctx.state, ctx.uid);
        return noEnemyToAttack(ctx.state, ctx.rogue, name, ranged);
      },
      *resolve(ctx) {
        const enemy = yield* chooseEnemy(ctx, weaponTargets(ctx), "Attack which enemy?");
        yield* attemptAttack(ctx.state, ctx.rogue, enemy, {
          ...options(ctx, enemy),
          source: ctx.uid,
        });
      },
    },
  ];
}

/** An item that picks a lock as an action, spending a use or exhausting. */
function lockTool(
  options: AttemptOptions & { extraLocks?: number },
  cost: Pick<ItemAbility, "exhaust" | "spendUse" | "costText">,
): NonNullable<PlayerCardDef["abilities"]> {
  return [
    {
      id: "pick",
      label: "Pick a lock",
      timing: "action",
      ...cost,
      canUse: (ctx) => lockTargets(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) => noLockToPick(ctx.state, ctx.rogue, cardName(ctx.state, ctx.uid)),
      *resolve(ctx) {
        const cell = yield* chooseCell(
          ctx,
          lockTargets(ctx.state, ctx.rogue),
          "Pick a lock where?",
        );
        yield* attemptPickLock(ctx.state, ctx.rogue, cell, { ...options, source: ctx.uid });
      },
    },
  ];
}

// ── Mastermind (blue) ─────────────────────────────────────────────────────────

const MASTERMIND: PlayerCardDef[] = [
  {
    category: "player",
    id: "not-today",
    name: "Not Today",
    type: "event",
    subtype: "Trick",
    cardClass: "mastermind",
    cost: 2,
    uses: null,
    text: "Fast. Play when a Rogue draws an encounter card. Cancel it and they draw a new encounter card.",
    fast: {
      trigger: "encounterDrawn",
      *resolve(_ctx, trigger) {
        if (trigger?.kind === "encounterDrawn") trigger.cancelled = true;
      },
    },
  },
  {
    category: "player",
    id: "masterstroke",
    name: "Masterstroke",
    type: "event",
    subtype: "Scheme",
    cardClass: "mastermind",
    cost: 3,
    uses: null,
    text: "Action. Rogues get +2 to all of their skill tests this round.",
    action: {
      *resolve(ctx) {
        addRoundTestBonus(ctx.state, ctx.uid, 2);
      },
    },
  },
  {
    category: "player",
    id: "cool-head",
    name: "Cool Head",
    type: "event",
    subtype: "Talent",
    cardClass: "mastermind",
    cost: 1,
    uses: null,
    text: "Action. Shuffle up to three cards from a Rogue's discard pile into their deck. Remove Cool Head from the game.",
    action: {
      canPlay: (ctx) => activeRogues(ctx.state).some((r) => r.discard.length > 0),
      whyNot: (ctx) => ({
        plain: "Every discard pile is empty",
        detail: `Cool Head shuffles up to three cards from a Rogue's discard pile into their deck. Every Rogue still in the game has an empty discard pile (${activeRogues(
          ctx.state,
        )
          .map((r) => `${nameOf(r)}: ${r.discard.length}`)
          .join(", ")}).`,
      }),
      *resolve(ctx) {
        const owner = getRogue(ctx.state, ctx.state.cards[ctx.uid]?.owner as string);
        moveCard(ctx.state, ctx.uid, { kind: "removed", rogue: owner.id }, discardOf(owner.id));
        const candidates = activeRogues(ctx.state).filter((r) => r.discard.length > 0);
        if (candidates.length === 0) return;
        const target = yield* chooseRogue(ctx, candidates, "Whose discard pile?");
        const max = Math.min(3, target.discard.length);
        const picked = yield* chooseCards(
          ctx.rogue.id,
          max === 1 ? "Shuffle the card back?" : `Shuffle up to ${max} cards back`,
          "Shuffle back",
          target.discard,
          max,
        );
        for (const uid of picked) {
          moveCard(ctx.state, uid, deckOf(target.id), discardOf(target.id));
        }
        shufflePile(ctx.state, deckOf(target.id));
      },
    },
  },
  {
    category: "player",
    id: "plans-within-plans",
    name: "Plans within Plans",
    type: "event",
    subtype: "Scheme",
    cardClass: "mastermind",
    cost: 2,
    uses: null,
    text: "Action. Choose a Rogue at your location to draw three cards. Play only when Unseen.",
    onlyUnseen: true,
    action: {
      *resolve(ctx) {
        const here = roguesAt(ctx.state, ctx.rogue.location as CellId);
        const target = yield* chooseRogue(ctx, here, "Who draws three cards?");
        yield* drawCards(ctx.state, target, 3);
      },
    },
  },
  {
    category: "player",
    id: "all-according-to-plan",
    name: "All According to Plan",
    type: "event",
    subtype: "Trick",
    cardClass: "mastermind",
    cost: 1,
    uses: null,
    text: "Fast. Play when a Rogue at your location fails a skill test by 2 or less. They get +2 to that test.",
    fast: {
      trigger: "afterRoll",
      waitsFor: "a test at your location failing by 2 or less",
      whyNot(ctx, trigger) {
        const rule =
          "when a Rogue at your location fails a skill test by 2 or less, after the roll";
        const test = triggerTest(trigger);
        if (!test?.dice) {
          return {
            plain: "No roll to save",
            detail: `All According to Plan is played ${rule}. No test has just been rolled.`,
          };
        }
        const tested = getRogue(ctx.state, test.rogue);
        const what = `${describeTest(ctx.state, test)} rolled ${test.dice[0]} and ${test.dice[1]}`;
        if (tested.location !== ctx.rogue.location) {
          return {
            plain: "The test isn't at your location",
            detail: `All According to Plan is played ${rule}. ${what} at ${tested.location ?? "nowhere"}, and ${nameOf(ctx.rogue)} is at ${ctx.rogue.location ?? "nowhere"}.`,
          };
        }
        const { success, total, margin } = evaluate(ctx.state, tested, test);
        if (!success) {
          return {
            plain: `Failing by ${-margin}`,
            detail: `All According to Plan is played ${rule}. ${what} and is failing by ${-margin} (total ${total}, needs ${test.target}).`,
          };
        }
        return {
          plain: "The test is succeeding",
          detail: `All According to Plan is played ${rule}. ${what} and is succeeding (total ${total}).`,
        };
      },
      canPlay(ctx, trigger) {
        if (trigger?.kind !== "afterRoll" || !trigger.test.dice) return false;
        const tested = getRogue(ctx.state, trigger.test.rogue);
        if (tested.location !== ctx.rogue.location) return false;
        // By the total alone: double 1s fail even when it meets the target, and this can be played then too.
        const { success, margin } = evaluate(ctx.state, tested, trigger.test);
        return !success && margin >= -2;
      },
      *resolve(_ctx, trigger) {
        if (trigger?.kind === "afterRoll") trigger.test.bonus += 2;
      },
    },
  },
];

// ── Brute (red) ───────────────────────────────────────────────────────────────

const BRUTE: PlayerCardDef[] = [
  {
    category: "player",
    id: "smash-in-the-door",
    name: "Smash in the Door",
    type: "event",
    subtype: "Scheme",
    cardClass: "brute",
    cost: 4,
    uses: null,
    text: "Action. Remove two locks.",
    action: {
      canPlay: (ctx) => nearbyLockedCells(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) => ({
        plain: "No locks here or next door",
        detail: `Smash in the Door removes two locks from your location or a connected one. None of ${places(ctx.state, aroundRogue(ctx.state, ctx.rogue))} has a lock.`,
      }),
      *resolve(ctx) {
        const cell = yield* chooseCell(
          ctx,
          nearbyLockedCells(ctx.state, ctx.rogue),
          "Smash which door?",
        );
        removeLocks(ctx.state, ctx.rogue, cell, 2);
      },
    },
  },
  {
    category: "player",
    id: "chokehold",
    name: "Chokehold",
    type: "event",
    subtype: "Talent",
    cardClass: "brute",
    cost: 2,
    uses: null,
    text: "Action. Attack an enemy with +2 Might and deal +1 damage if you succeed. If this attack defeats the enemy, you can choose not to count as killing them for purposes of scenario objectives.",
    action: {
      canPlay: (ctx) => attackTargets(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) => noEnemyToAttack(ctx.state, ctx.rogue, "Chokehold"),
      *resolve(ctx) {
        const enemy = yield* chooseEnemy(
          ctx,
          attackTargets(ctx.state, ctx.rogue),
          "Attack which enemy?",
        );
        yield* attemptAttack(ctx.state, ctx.rogue, enemy, {
          bonus: 2,
          bonusDamage: 1,
          mayChooseNotToKill: true,
          label: "Chokehold",
          source: ctx.uid,
        });
      },
    },
  },
  {
    category: "player",
    id: "brute-force",
    name: "Brute Force",
    type: "event",
    subtype: "Talent",
    cardClass: "brute",
    cost: 1,
    uses: null,
    text: "Fast. Play when you attack an enemy. You get +1 Might to this attack and deal +1 damage if it succeeds.",
    fast: {
      trigger: "beforeTest",
      waitsFor: "an attack",
      canPlay: (ctx, trigger) => ownTest(ctx, trigger)?.kind === "attack",
      whyNot: (ctx, trigger) =>
        notOwnTest(
          ctx,
          trigger,
          "Brute Force",
          "on your own attack, before the roll",
          "Not an attack",
        ),
      *resolve(ctx, trigger) {
        const test = ownTest(ctx, trigger);
        if (!test) return;
        test.bonus += 1;
        test.bonusDamage += 1;
      },
    },
  },
  {
    category: "player",
    id: "crowbar",
    name: "Crowbar",
    type: "item",
    subtype: "Tool",
    cardClass: "brute",
    cost: 3,
    uses: null,
    text: "Pick a lock, adding your Might value to the attempt.",
    abilities: lockTool(
      { extraStats: ["might"], label: "Crowbar" },
      { exhaust: true, costText: "As an action, exhaust Crowbar: " },
    ),
  },
  {
    category: "player",
    id: "rusty-sword",
    name: "Rusty Sword",
    type: "item",
    subtype: "Weapon",
    cardClass: "brute",
    cost: 3,
    uses: 3,
    text: "Attack an enemy with +1 Might and deal +1 damage.",
    abilities: weaponAttack("As an action, spend a charge: ", () => ({
      bonus: 1,
      bonusDamage: 1,
      label: "Rusty Sword",
    })),
  },
];

// ── Burglar (green) ───────────────────────────────────────────────────────────

const BURGLAR: PlayerCardDef[] = [
  {
    category: "player",
    id: "finesse",
    name: "Finesse",
    type: "event",
    subtype: "Talent",
    cardClass: "burglar",
    cost: 1,
    uses: null,
    text: "Fast. Play when you attempt to pick a lock. You get +1 Dexterity for this test and remove an additional lock if you succeed.",
    fast: {
      trigger: "beforeTest",
      waitsFor: "a lock pick",
      canPlay: (ctx, trigger) => ownTest(ctx, trigger)?.kind === "pickLock",
      whyNot: (ctx, trigger) =>
        notOwnTest(
          ctx,
          trigger,
          "Finesse",
          "on your own attempt to pick a lock, before the roll",
          "Not a lock pick",
        ),
      *resolve(ctx, trigger) {
        const test = ownTest(ctx, trigger);
        if (!test) return;
        test.bonus += 1;
        test.extraLocks += 1;
      },
    },
  },
  {
    category: "player",
    id: "dodge",
    name: "Dodge",
    type: "event",
    subtype: "Trick",
    cardClass: "burglar",
    cost: 0,
    uses: null,
    text: "Fast. Play when you would take damage from an enemy or danger. Prevent that damage.",
    fast: {
      trigger: "wouldTakeDamage",
      waitsFor: "damage from an enemy or danger",
      canPlay: (ctx, trigger) =>
        trigger?.kind === "wouldTakeDamage" &&
        trigger.rogue === ctx.rogue.id &&
        (trigger.source === "enemy" || trigger.source === "danger"),
      whyNot(ctx, trigger) {
        const rule = "when you would take damage from an enemy or danger";
        if (trigger?.kind !== "wouldTakeDamage") {
          return {
            plain: "No damage incoming",
            detail: `Dodge is played ${rule}. No damage is incoming.`,
          };
        }
        const target = getRogue(ctx.state, trigger.rogue);
        if (target.id !== ctx.rogue.id) {
          return {
            plain: "Only your own damage",
            detail: `Dodge is played ${rule}. The incoming ${trigger.amount} damage is to ${nameOf(target)}.`,
          };
        }
        return {
          plain: `Not ${trigger.source} damage`,
          detail: `Dodge is played ${rule}. This damage comes from ${trigger.source}.`,
        };
      },
      *resolve(_ctx, trigger) {
        if (trigger?.kind === "wouldTakeDamage") trigger.prevented = true;
      },
    },
  },
  {
    category: "player",
    id: "hand-crossbow",
    name: "Hand Crossbow",
    type: "item",
    subtype: "Weapon",
    cardClass: "burglar",
    cost: 2,
    uses: 4,
    text: "Attack with Dexterity instead of Might. If you are hidden and succeed, this attack does not reveal you.",
    ranged: true,
    abilities: weaponAttack("As an action, spend a use: ", () => ({
      stat: "dexterity",
      staysHidden: true,
      label: "Hand Crossbow",
    })),
  },
  {
    category: "player",
    id: "silent-boots",
    name: "Silent Boots",
    type: "item",
    subtype: "Clothing",
    cardClass: "burglar",
    cost: 3,
    uses: null,
    text: "Sneak without spending an action. Use this only if you have moved this turn.",
    abilities: [
      {
        id: "sneak",
        label: "Sneak",
        timing: "free",
        exhaust: true,
        costText: "Exhaust Silent Boots: ",
        canUse: (ctx) => ctx.rogue.movedThisTurn && sneakTarget(ctx.state, ctx.rogue) !== null,
        whyNot(ctx) {
          if (!ctx.rogue.movedThisTurn) {
            return {
              plain: "Only once you've moved",
              detail: `Silent Boots are used only if you have moved this turn, and ${nameOf(ctx.rogue)} hasn't.`,
            };
          }
          return cantSneak(ctx.state, ctx.rogue, "Silent Boots", "let");
        },
        *resolve(ctx) {
          yield* attemptSneak(ctx.state, ctx.rogue, { label: "Silent Boots" });
        },
      },
    ],
  },
  {
    category: "player",
    id: "sonoscope",
    name: "Sonoscope",
    type: "item",
    subtype: "Tool",
    cardClass: "burglar",
    cost: 3,
    uses: 3,
    text: "Attempt to pick a lock. If you succeed, remove an additional lock. Use only when Unseen.",
    onlyUnseen: true,
    abilities: lockTool(
      { extraLocks: 1, label: "Sonoscope" },
      { spendUse: true, costText: "As an action spend a charge: " },
    ),
  },
];

// ── Grifter (gold) ────────────────────────────────────────────────────────────

const GRIFTER: PlayerCardDef[] = [
  {
    category: "player",
    id: "quick",
    name: "Quick",
    type: "event",
    subtype: "Talent",
    cardClass: "grifter",
    cost: 1,
    uses: null,
    text: "Fast. Move to an adjacent location without taking opportunity attacks.",
    fast: {
      trigger: "ownTurn",
      canPlay: (ctx) => movableCells(ctx).length > 0,
      whyNot: (ctx) => {
        if (!ctx.rogue.location) {
          return { plain: "Not on the map", detail: `${nameOf(ctx.rogue)} isn't on the map.` };
        }
        const here = ctx.rogue.location;
        const locked = (cell: CellId) => getLocation(ctx.state, cell).locks;
        if (locked(here) > 0) {
          return {
            plain: "Locked in here",
            detail: `Quick moves you to a connected location, and no one leaves a location with locks on it. ${place(ctx.state, here)} has ${locked(here)}.`,
          };
        }
        const [keeper, ...others] = keepersOf(ctx.state, ctx.rogue);
        if (keeper && neighbours(ctx.state, here).some((cell) => locked(cell) === 0)) {
          return keptHere(
            ctx.state,
            ctx.rogue,
            [keeper, ...others],
            "Quick moves you to a connected location.",
          );
        }
        return {
          plain: "Nowhere to move",
          detail: `Quick moves you to a connected location without locks. From ${place(ctx.state, here)}: ${neighbours(
            ctx.state,
            here,
          )
            .map((cell) => `${cell} has ${locked(cell)} lock${locked(cell) === 1 ? "" : "s"}`)
            .join(", ")}.`,
        };
      },
      *resolve(ctx) {
        const cells = movableCells(ctx);
        if (cells.length === 0) return;
        const cell = yield* chooseCell(ctx, cells, "Move where?");
        yield* moveRogue(ctx.state, ctx.rogue, cell, { unopposed: true });
      },
    },
  },
  {
    category: "player",
    id: "sleight-of-hand",
    name: "Sleight of Hand",
    type: "event",
    subtype: "Trick",
    cardClass: "grifter",
    cost: 1,
    uses: null,
    text: "Fast. Play when you roll a 1 on a die. Change that die to a 6 instead.",
    fast: {
      trigger: "afterRoll",
      waitsFor: "you rolling a 1",
      canPlay: (ctx, trigger) => ownTest(ctx, trigger)?.dice?.includes(1) === true,
      whyNot(ctx, trigger) {
        const rule = "when you roll a 1 on a die";
        const test = ownTest(ctx, trigger);
        if (!test) return notOwnTest(ctx, trigger, "Sleight of Hand", rule);
        if (!test.dice) {
          return {
            plain: "Not rolled yet",
            detail: `Sleight of Hand is played ${rule}, after the roll. ${describeTest(ctx.state, test)} hasn't been rolled.`,
          };
        }
        return {
          plain: "No 1 rolled",
          detail: `Sleight of Hand is played when you roll a 1 on a die. ${describeTest(ctx.state, test)} rolled ${test.dice[0]} and ${test.dice[1]}.`,
        };
      },
      *resolve(ctx, trigger) {
        const test = ownTest(ctx, trigger);
        if (!test?.dice) return;
        test.dice = test.dice[0] === 1 ? [6, test.dice[1]] : [test.dice[0], 6];
      },
    },
  },
  {
    category: "player",
    id: "lure",
    name: "Lure",
    type: "event",
    subtype: "Scheme",
    cardClass: "grifter",
    cost: 1,
    uses: null,
    text: "Action. You may move an enemy from an adjacent location to your location. You and enemies can't leave your location this round.",
    action: {
      *resolve(ctx) {
        const { state, rogue } = ctx;
        const here = rogue.location;
        if (!here) return;
        const near = neighbours(state, here);
        const enemies = state.enemies.filter(
          (e) => near.includes(e.location) && canBeMoved(state, e, here),
        );
        if (enemies.length > 0) {
          const lured = yield* choose(rogue.id, "Move an enemy here?", [
            ...enemyAnswers(
              ctx,
              enemies.map((e) => e.uid),
            ),
            { value: "none", label: "Move no enemy" },
          ]);
          if (lured !== "none") moveEnemyTo(state, getEnemy(state, Number(lured)), here);
        }
        holdRoom(state, { cell: here, card: ctx.uid, rogues: [rogue.id], enemies: true });
      },
    },
  },
  {
    category: "player",
    id: "they-went-that-way",
    name: "They Went That Way",
    type: "event",
    subtype: "Trick",
    cardClass: "grifter",
    cost: 2,
    uses: null,
    text: "Action. Test Will against the Awareness of an enemy at your location or an adjacent location. If you succeed, discard them. If they are Unique, you become Hidden instead.",
    action: {
      canPlay: (ctx) => misleadable(ctx).length > 0,
      whyNot: (ctx) =>
        nearbyEnemies(ctx.state, ctx.rogue).length > 0
          ? cantBeHidden(ctx.state, ctx.rogue)
          : noEnemyNearby(
              ctx.state,
              ctx.rogue,
              "They Went That Way",
              "tests Will against an enemy at your location or a connected one.",
            ),
      *resolve(ctx) {
        const enemy = yield* chooseEnemy(ctx, misleadable(ctx), "They Went That Way: which enemy?");
        const target = getEnemy(ctx.state, enemy);
        const { success } = yield* skillTest(ctx.state, ctx.rogue, {
          stat: "will",
          target: enemyDef(target).awareness,
          label: "They Went That Way",
        });
        if (!success) return;
        if (enemyDef(target).unique) hide(ctx.state, ctx.rogue);
        else discardEnemy(ctx.state, target);
      },
    },
  },
  {
    category: "player",
    id: "stolen-uniform",
    name: "Stolen Uniform",
    type: "item",
    subtype: "Clothing",
    cardClass: "grifter",
    cost: 3,
    uses: 3,
    text: "Sneak, adding your Will to the total.",
    abilities: [
      {
        id: "sneak",
        label: "Sneak",
        timing: "action",
        spendUse: true,
        costText: "As an action, spend a use: ",
        canUse: (ctx) => sneakTarget(ctx.state, ctx.rogue) !== null,
        whyNot: (ctx) => cantSneak(ctx.state, ctx.rogue, "Stolen Uniform", "lets"),
        *resolve(ctx) {
          yield* attemptSneak(ctx.state, ctx.rogue, {
            extraStats: ["will"],
            label: "Stolen Uniform",
            source: ctx.uid,
          });
        },
      },
    ],
  },
];

function movableCells(ctx: CardContext): CellId[] {
  if (!ctx.rogue.location) return [];
  return neighbours(ctx.state, ctx.rogue.location).filter((cell) =>
    canMove(ctx.state, ctx.rogue, cell),
  );
}

// ── Mage ──────────────────────────────────────────────────────────────────────

/** Whether a test was started by a Spell card: one played as a rogue's action, or as it falls due at the end of their turn. */
function isSpellTest(ctx: CardContext, test: SkillTest | null): boolean {
  if (test?.source?.kind !== "card") return false;
  const def = defOf(ctx.state, test.source.card);
  return def.category === "player" && def.subtype === "Spell";
}

/*
 * A Spell works whatever the dice say: its rogue rolls for whether it costs
 * them something. Its effect lands as they roll, never before, so the test
 * carries it (`onCommit` in `runTest`), with what is at stake (`price`).
 */
const MAGE: PlayerCardDef[] = [
  {
    category: "player",
    id: "knock",
    name: "Knock",
    type: "event",
    subtype: "Spell",
    cardClass: "mage",
    cost: 2,
    uses: null,
    text: "Action. Pick two locks. Test 9 Dexterity or increase the Alarm by 1.",
    action: {
      canPlay: (ctx) => lockTargets(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) => noLockToPick(ctx.state, ctx.rogue, "Knock"),
      *resolve(ctx) {
        const { state, rogue } = ctx;
        const cell = yield* chooseCell(ctx, lockTargets(state, rogue), "Pick two locks where?");
        const { locks } = getLocation(state, cell);
        const { success } = yield* skillTest(
          state,
          rogue,
          {
            stat: "dexterity",
            target: 9,
            label: "Knock",
            cell,
            price: {
              effect: `${locks > 1 ? "two locks are" : "the last lock is"} picked at ${visibleSide(getLocation(state, cell)).name}`,
              cost: "the Alarm rises by 1",
            },
          },
          function* () {
            removeLocks(state, rogue, cell, 2);
          },
        );
        if (!success) yield* raiseAlarm(state, 1);
      },
    },
  },
  {
    category: "player",
    id: "blood-lance",
    name: "Blood Lance",
    type: "event",
    subtype: "Spell",
    cardClass: "mage",
    cost: 2,
    uses: null,
    text: "Action. Deal 2 damage to an enemy at your location. Test 9 Might or take 1 damage.",
    action: {
      canPlay: (ctx) => attackTargets(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) => noEnemyToAttack(ctx.state, ctx.rogue, "Blood Lance", false, "damages"),
      *resolve(ctx) {
        const { state, rogue } = ctx;
        const uid = yield* chooseEnemy(ctx, attackTargets(state, rogue), "Damage which enemy?");
        const enemy = getEnemy(state, uid);
        const { success } = yield* skillTest(
          state,
          rogue,
          {
            stat: "might",
            target: 9,
            label: "Blood Lance",
            price: {
              effect: `${enemyDef(enemy).name} takes 2 damage`,
              cost: `${nameOf(rogue)} takes 1 damage`,
            },
          },
          function* () {
            yield* damageEnemy(state, rogue, enemy, 2);
          },
        );
        if (!success) yield* dealDamage(state, rogue, 1, "other");
      },
    },
  },
  {
    category: "player",
    id: "invisibility",
    name: "Invisibility",
    type: "event",
    subtype: "Spell",
    cardClass: "mage",
    cost: 1,
    uses: null,
    text: "Action. You become Hidden. Test 9 Will or discard 5 cards from your deck.",
    action: {
      canPlay: (ctx) => canHide(ctx.state, ctx.rogue),
      whyNot: (ctx) => cantBeHidden(ctx.state, ctx.rogue),
      *resolve({ state, rogue }) {
        const { success } = yield* skillTest(
          state,
          rogue,
          {
            stat: "will",
            target: 9,
            label: "Invisibility",
            price: {
              effect: `${nameOf(rogue)} becomes hidden`,
              cost: `${nameOf(rogue)} discards the top 5 cards of their deck`,
            },
          },
          function* () {
            hide(state, rogue);
          },
        );
        if (!success) discardFromDeck(state, rogue, 5);
      },
    },
  },
  {
    category: "player",
    id: "transmutation",
    name: "Transmutation",
    type: "event",
    subtype: "Spell",
    cardClass: "mage",
    cost: 1,
    uses: null,
    text: "Action. You gain 5 Gear. At the end of your turn, test 9 Agility or lose 5 Gear.",
    action: {
      *resolve({ state, rogue }) {
        gainGear(state, rogue, 5);
      },
      endOfTurn: {
        text: ({ rogue }) =>
          `As this turn ends, ${nameOf(rogue)} tests 9 Agility. On a failure, they lose 5 gear, or what they have if it is less.`,
        *resolve({ state, rogue }) {
          const { success } = yield* skillTest(state, rogue, {
            stat: "agility",
            target: 9,
            label: "Transmutation",
            price: {
              effect: null,
              cost: `${nameOf(rogue)} loses 5 gear, or what they have if it is less`,
            },
          });
          if (!success) loseGear(state, rogue, 5);
        },
      },
    },
  },
  {
    category: "player",
    id: "arcane-focus",
    name: "Arcane Focus",
    type: "item",
    subtype: "Charm",
    cardClass: "mage",
    cost: 3,
    uses: 4,
    text: "You get +2 on a test on a Spell card.",
    abilities: [
      {
        id: "focus",
        label: "+2 on a Spell's test",
        timing: "beforeTest",
        exhaust: true,
        spendUse: true,
        costText: "Spend a use and exhaust: ",
        waitsFor: "your test on a Spell, before the roll",
        canUse: (ctx, trigger) => isSpellTest(ctx, ownTest(ctx, trigger)),
        whyNot: (ctx, trigger) =>
          notOwnTest(
            ctx,
            trigger,
            "Arcane Focus",
            "on your own test on a Spell card, before the roll",
            "Not a Spell's test",
          ),
        *resolve(ctx, trigger) {
          const test = ownTest(ctx, trigger);
          if (test) test.bonus += 2;
        },
      },
    ],
  },
];

// ── Neutral (grey) ────────────────────────────────────────────────────────────

const NEUTRAL: PlayerCardDef[] = [
  {
    category: "player",
    id: "shiv",
    name: "Shiv",
    type: "item",
    subtype: "Weapon",
    cardClass: "neutral",
    cost: 1,
    uses: 4,
    text: "Attack with +2 Might.",
    abilities: weaponAttack("As an action spend a use: ", () => ({ bonus: 2, label: "Shiv" })),
  },
  {
    category: "player",
    id: "lockpicks",
    name: "Lockpicks",
    type: "item",
    subtype: "Tool",
    cardClass: "neutral",
    cost: 2,
    uses: 4,
    text: "Pick locks with +2 Dexterity.",
    abilities: lockTool(
      { bonus: 2, label: "Lockpicks" },
      { spendUse: true, costText: "As an action spend a charge: " },
    ),
  },
  {
    category: "player",
    id: "good-luck-charm",
    name: "Good Luck Charm",
    type: "item",
    subtype: "Charm",
    cardClass: "neutral",
    cost: 1,
    uses: 3,
    text: "You get +2 to a Will test or +1 to another test.",
    abilities: [
      {
        id: "luck",
        label: "+1 (+2 on a Will test)",
        timing: "beforeTest",
        exhaust: true,
        spendUse: true,
        costText: "Spend a use and exhaust: ",
        waitsFor: "your test, before the roll",
        canUse: (ctx, trigger) => ownTest(ctx, trigger) !== null,
        whyNot: (ctx, trigger) => notOwnTest(ctx, trigger, "Good Luck Charm"),
        *resolve(ctx, trigger) {
          const test = ownTest(ctx, trigger);
          if (test) test.bonus += test.stats[0] === "will" ? 2 : 1;
        },
      },
    ],
  },
  {
    category: "player",
    id: "hidden-cache",
    name: "Hidden Cache",
    type: "event",
    subtype: "Scheme",
    cardClass: "neutral",
    cost: 1,
    uses: null,
    text: "Action. Gain 4 gear.",
    action: {
      *resolve(ctx) {
        gainGear(ctx.state, ctx.rogue, 4);
      },
    },
  },
  {
    category: "player",
    id: "skillful",
    name: "Skillful",
    type: "event",
    subtype: "Talent",
    cardClass: "neutral",
    cost: 2,
    uses: null,
    text: "Fast. Play before rolling for any test. You get +3 to that test.",
    fast: {
      trigger: "beforeTest",
      canPlay: (ctx, trigger) => ownTest(ctx, trigger) !== null,
      whyNot: (ctx, trigger) => notOwnTest(ctx, trigger, "Skillful"),
      *resolve(ctx, trigger) {
        const test = ownTest(ctx, trigger);
        if (test) test.bonus += 3;
      },
    },
  },
  {
    category: "player",
    id: "first-aid",
    name: "First Aid",
    type: "event",
    subtype: "Talent",
    cardClass: "neutral",
    cost: 2,
    uses: null,
    text: "Action. Heal 2 damage or discard an injury from a Rogue at your location.",
    action: {
      canPlay: (ctx) => firstAidTargets(ctx).length > 0,
      whyNot(ctx) {
        const here = ctx.rogue.location;
        if (!here)
          return { plain: "Not on the map", detail: `${nameOf(ctx.rogue)} isn't on the map.` };
        const facts = activeRogues(ctx.state).map((r) =>
          r.location === here ? condition(ctx.state, r) : `${nameOf(r)} is at ${r.location}`,
        );
        return {
          plain: "No wounded rogue here",
          detail: `First Aid targets a Rogue at your location (${here}) who is damaged or injured. ${facts.join(". ")}.`,
        };
      },
      *resolve(ctx) {
        const target = yield* chooseRogue(ctx, firstAidTargets(ctx), "Treat whom?");
        const injuries = injuriesOf(ctx, target);
        const choices = [
          ...(target.health < target.maxHealth ? [{ value: "heal", label: "Heal 2 damage" }] : []),
          ...injuries.map((uid) => ({
            value: String(uid),
            label: `Discard ${cardName(ctx.state, uid)}`,
          })),
        ];
        const answer = yield* choose(ctx.rogue.id, "Heal or treat an injury?", choices);
        if (answer === "heal") heal(ctx.state, target, 2);
        else discardFromPlay(ctx.state, target, Number(answer));
      },
    },
  },
];

function injuriesOf(ctx: CardContext, rogue: RogueState): Uid[] {
  return rogue.inPlay
    .map((c) => c.uid)
    .filter((uid) => {
      const def = defOf(ctx.state, uid);
      return def.category === "danger" && def.injury !== undefined;
    });
}

function firstAidTargets(ctx: CardContext): RogueState[] {
  if (!ctx.rogue.location) return [];
  return roguesAt(ctx.state, ctx.rogue.location).filter(
    (r) => r.health < r.maxHealth || injuriesOf(ctx, r).length > 0,
  );
}

// ── Jailbreak rewards (not in the starting decks) ─────────────────────────────

/** What Barlo asks for each lock he picks. */
const BARLO_GEAR = 1;

const REWARDS: PlayerCardDef[] = [
  {
    category: "player",
    id: "barlo",
    name: "Barlo, Old Thief",
    type: "ally",
    subtype: "Ally",
    cardClass: "neutral",
    cost: 2,
    uses: null,
    text: "Pick locks without spending an action. Your base Dexterity is +2 for this attempt.",
    abilities: [
      {
        id: "pick",
        label: `Pick a lock (${BARLO_GEAR} gear)`,
        timing: "free",
        exhaust: true,
        gear: BARLO_GEAR,
        costText: `Exhaust and spend ${BARLO_GEAR} gear: `,
        canUse: (ctx) => lockTargets(ctx.state, ctx.rogue).length > 0,
        whyNot: (ctx) => noLockToPick(ctx.state, ctx.rogue, "Barlo"),
        *resolve(ctx) {
          const cell = yield* chooseCell(
            ctx,
            lockTargets(ctx.state, ctx.rogue),
            "Pick a lock where?",
          );
          yield* attemptPickLock(ctx.state, ctx.rogue, cell, {
            bonus: 2,
            label: "Barlo",
            source: ctx.uid,
          });
        },
      },
    ],
  },
  {
    category: "player",
    id: "varicks-silver-sword",
    name: "Varick's Silver Sword",
    type: "item",
    subtype: "Silver Weapon",
    cardClass: "neutral",
    cost: 1,
    uses: null,
    text: "Attack with +2 Might. Against a Shadow, this attack gets an additional +2 Might and deals +1 damage.",
    abilities: weaponAttack("Action: ", (ctx, enemy) => {
      const shadow = enemyDef(getEnemy(ctx.state, enemy)).traits.includes("Shadow");
      return { bonus: shadow ? 4 : 2, bonusDamage: shadow ? 1 : 0, label: "Varick's Silver Sword" };
    }),
  },
];

export const PLAYER_CARDS: PlayerCardDef[] = [
  ...MASTERMIND,
  ...BRUTE,
  ...BURGLAR,
  ...GRIFTER,
  ...MAGE,
  ...NEUTRAL,
  ...REWARDS,
];
