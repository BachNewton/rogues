/** Player cards: the four classes, the neutral cards, and Jailbreak's rewards. */
import type { CardContext, Explanation, PlayerCardDef } from "../defs.ts";
import {
  canMove,
  discardFromPlay,
  drawCards,
  gainGear,
  heal,
  hideFromEnemy,
  isPinned,
  lockTargets,
  loseGear,
  moveRogue,
  nearbyLockedCells,
  removeLocks,
} from "../engine/effects.ts";
import { discardEnemy } from "../engine/enemies.ts";
import { choose, type Gen } from "../engine/prompt.ts";
import {
  type AttemptOptions,
  attackTargets,
  attemptAttack,
  attemptHide,
  attemptPickLock,
  hideTarget,
  nearbyEnemies,
} from "../engine/rules.ts";
import { evaluate, skillTest } from "../engine/skillTest.ts";
import {
  activeRogues,
  cardName,
  defOf,
  enemyDef,
  getEnemy,
  getLocation,
  getRogue,
  isHiddenFrom,
  isHiddenHere,
  neighbours,
  rogueDef,
  roguesAt,
  visibleSide,
} from "../engine/state.ts";
import { deckOf, discardOf, moveCard, shufflePile } from "../engine/zones.ts";
import type { CellId, RogueState, Trigger, Uid } from "../types.ts";
import {
  aroundRogue,
  condition,
  describeTest,
  enemiesIn,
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
  if (cells.length === 1) return cells[0] as CellId;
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

function* chooseEnemy(ctx: CardContext, enemies: Uid[], message: string): Gen<Uid> {
  if (enemies.length === 1) return enemies[0] as Uid;
  const answer = yield* choose(
    ctx.rogue.id,
    message,
    enemies.map((uid) => ({
      value: String(uid),
      label: `${enemyDef(getEnemy(ctx.state, uid)).name} (${getEnemy(ctx.state, uid).location})`,
      enemy: uid,
    })),
  );
  return Number(answer);
}

function* chooseRogue(ctx: CardContext, rogues: RogueState[], message: string): Gen<RogueState> {
  if (rogues.length === 1) return rogues[0] as RogueState;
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

/** An item that attacks an enemy at the rogue's location as an action, spending a use. */
function weaponAttack(
  id: string,
  options: (ctx: CardContext, enemy: Uid) => AttemptOptions & { bonusDamage?: number },
): NonNullable<PlayerCardDef["abilities"]> {
  return [
    {
      id,
      label: "Attack",
      timing: "action",
      spendUse: true,
      canUse: (ctx) => attackTargets(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) => noEnemyToAttack(ctx.state, ctx.rogue, cardName(ctx.state, ctx.uid)),
      *resolve(ctx) {
        const enemy = yield* chooseEnemy(
          ctx,
          attackTargets(ctx.state, ctx.rogue),
          "Attack which enemy?",
        );
        yield* attemptAttack(ctx.state, ctx.rogue, enemy, {
          ...options(ctx, enemy),
          source: ctx.uid,
        });
      },
    },
  ];
}

/** An item that picks a lock as an action, spending a use; `extra` adds a condition of its own. */
function lockTool(
  options: AttemptOptions & { extraLocks?: number },
  extra?: { canUse(ctx: CardContext): boolean; whyNot(ctx: CardContext): Explanation },
): NonNullable<PlayerCardDef["abilities"]> {
  return [
    {
      id: "pick",
      label: "Pick a lock",
      timing: "action",
      spendUse: true,
      canUse: (ctx) =>
        lockTargets(ctx.state, ctx.rogue).length > 0 && (extra ? extra.canUse(ctx) : true),
      whyNot: (ctx) =>
        lockTargets(ctx.state, ctx.rogue).length === 0 || !extra
          ? noLockToPick(ctx.state, ctx.rogue, cardName(ctx.state, ctx.uid))
          : extra.whyNot(ctx),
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

/** Will test against an enemy's Awareness, for Spycraft and They Went That Way. */
function* outwit(ctx: CardContext, label: string): Gen<{ enemy: Uid; success: boolean }> {
  const enemy = yield* chooseEnemy(
    ctx,
    nearbyEnemies(ctx.state, ctx.rogue),
    `${label}: which enemy?`,
  );
  const result = yield* skillTest(ctx.state, ctx.rogue, {
    stat: "will",
    target: enemyDef(getEnemy(ctx.state, enemy)).awareness,
    label,
  });
  return { enemy, success: result.success };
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
    cost: 4,
    uses: null,
    text: "Fast. Play at the start of the round. Rogues get +2 to all of their skill tests this round.",
    fast: {
      trigger: "startOfRound",
      *resolve(ctx) {
        ctx.state.roundTestBonus += 2;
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
        for (let i = 0; i < 3 && target.discard.length > 0; i++) {
          const answer = yield* choose(ctx.rogue.id, `Shuffle a card back (${3 - i} left)`, [
            ...[...new Set(target.discard)].map((uid) => ({
              value: String(uid),
              label: cardName(ctx.state, uid),
            })),
            { value: "done", label: "Done" },
          ]);
          if (answer === "done") break;
          const uid = Number(answer);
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
    text: "Action. Choose a Rogue at your location to draw three cards. Can't be played if there is an enemy at your location.",
    action: {
      canPlay: (ctx) =>
        ctx.rogue.location !== null &&
        !ctx.state.enemies.some((e) => e.location === ctx.rogue.location),
      whyNot: (ctx) =>
        ctx.rogue.location === null
          ? { plain: "Not on the map", detail: `${nameOf(ctx.rogue)} isn't on the map.` }
          : {
              plain: "An enemy is here",
              detail: `Plans within Plans can't be played with an enemy at your location, ${place(ctx.state, ctx.rogue.location)}. Enemies there: ${enemiesIn(ctx.state, [ctx.rogue.location])}.`,
            },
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
    text: "Fast. Play when a Rogue would fail a skill test at your location. They get +2 to that test.",
    fast: {
      trigger: "afterRoll",
      waitsFor: "a failing test at your location",
      whyNot(ctx, trigger) {
        const rule = "when a Rogue at your location would fail a skill test, after the roll";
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
        if (test.dice[0] === 1 && test.dice[1] === 1) {
          return {
            plain: "Double 1s always fail",
            detail: `All According to Plan is played ${rule}. ${what}: double 1s fail whatever the total, so +2 can't save it.`,
          };
        }
        return {
          plain: "The test is succeeding",
          detail: `All According to Plan is played ${rule}. ${what} and is succeeding (total ${evaluate(ctx.state, tested, test).total}).`,
        };
      },
      canPlay(ctx, trigger) {
        if (trigger?.kind !== "afterRoll" || !trigger.test.dice) return false;
        const tested = getRogue(ctx.state, trigger.test.rogue);
        if (tested.location !== ctx.rogue.location) return false;
        const [a, b] = trigger.test.dice;
        if (a === 1 && b === 1) return false;
        return !evaluate(ctx.state, tested, trigger.test).success;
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
    text: "Action. Remove two locks from your location or an adjacent location.",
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
        yield* removeLocks(ctx.state, ctx.rogue, cell, 2);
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
    text: "Fast. Play when you attack an enemy. You get +2 Might to this attack and deal +1 damage if it succeeds.",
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
        test.bonus += 2;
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
    uses: 4,
    text: "As an action spend a charge: Pick a lock, adding your Might value to the attempt.",
    abilities: lockTool({ extraStats: ["might"], label: "Crowbar" }),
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
    text: "As an action, spend a charge: Attack an enemy with +1 Might and deal +1 damage.",
    abilities: weaponAttack("attack", () => ({ bonus: 1, bonusDamage: 1, label: "Rusty Sword" })),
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
    text: "Fast. Play when you attempt to pick a lock. You get +2 Dexterity for this test and remove an additional lock if you succeed.",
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
        test.bonus += 2;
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
    text: "As an action spend a charge: Attack an enemy at your location or an adjacent location. If you are hidden, add your Dexterity to the attack.",
    abilities: [
      {
        id: "attack",
        label: "Attack",
        timing: "action",
        spendUse: true,
        canUse: (ctx) => attackTargets(ctx.state, ctx.rogue, true).length > 0,
        whyNot: (ctx) => noEnemyToAttack(ctx.state, ctx.rogue, "Hand Crossbow", true),
        *resolve(ctx) {
          const enemy = yield* chooseEnemy(
            ctx,
            attackTargets(ctx.state, ctx.rogue, true),
            "Shoot which enemy?",
          );
          const hidden = isHiddenFrom(ctx.rogue, getEnemy(ctx.state, enemy));
          yield* attemptAttack(ctx.state, ctx.rogue, enemy, {
            extraStats: hidden ? ["dexterity"] : [],
            label: "Hand Crossbow",
          });
        },
      },
    ],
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
    text: "After you move, exhaust Silent Boots to attempt to Hide without spending an action.",
    abilities: [
      {
        id: "hide",
        label: "Hide",
        timing: "afterMove",
        exhaust: true,
        waitsFor: "your move",
        canUse: (ctx, trigger) =>
          trigger?.kind === "afterMove" &&
          trigger.rogue === ctx.rogue.id &&
          hideTarget(ctx.state, ctx.rogue) !== null,
        whyNot(ctx, trigger) {
          if (trigger?.kind !== "afterMove" || trigger.rogue !== ctx.rogue.id) {
            return {
              plain: "Only after you move",
              detail: "Silent Boots are used after you move. You haven't just moved.",
            };
          }
          return noEnemyNearby(
            ctx.state,
            ctx.rogue,
            "Silent Boots",
            "hide you from the enemies at your location and connected ones.",
          );
        },
        *resolve(ctx) {
          yield* attemptHide(ctx.state, ctx.rogue, { label: "Silent Boots" });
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
    text: "As an action spend a charge: Attempt to pick a lock. If you succeed, remove an additional lock. Use this ability only if you are hidden or if there are no enemies at your location or any connected locations.",
    abilities: lockTool(
      { extraLocks: 1, label: "Sonoscope" },
      {
        canUse: (ctx) =>
          isHiddenHere(ctx.state, ctx.rogue) || hideTarget(ctx.state, ctx.rogue) === null,
        whyNot: (ctx) => ({
          plain: "Only when hidden or unseen",
          detail: `Sonoscope is used only if you are hidden or there are no enemies at your location or any connected one. ${nameOf(ctx.rogue)} isn't hidden, and enemies are near: ${enemiesIn(ctx.state, aroundRogue(ctx.state, ctx.rogue))}.`,
        }),
      },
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
    text: "Fast. Move to an adjacent location.",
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
        if (isPinned(ctx.state, ctx.rogue)) {
          return {
            plain: "Pinned here",
            detail: `Quick moves you, and an enemy at ${place(ctx.state, here)} stops rogues there moving unless they are hidden from it. Enemies there: ${enemiesIn(ctx.state, [here])}.`,
          };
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
        yield* moveRogue(ctx.state, ctx.rogue, cell);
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
    id: "spycraft",
    name: "Spycraft",
    type: "event",
    subtype: "Scheme",
    cardClass: "grifter",
    cost: 1,
    uses: null,
    text: "Action. Test Will against the Awareness of an enemy at your location or an adjacent location. If you succeed, hide from them and remove two locks.",
    action: {
      canPlay: (ctx) => nearbyEnemies(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) =>
        noEnemyNearby(
          ctx.state,
          ctx.rogue,
          "Spycraft",
          "tests Will against an enemy at your location or a connected one.",
        ),
      *resolve(ctx) {
        const { enemy, success } = yield* outwit(ctx, "Spycraft");
        if (!success) return;
        hideFromEnemy(ctx.state, ctx.rogue, enemy);
        const cells = nearbyLockedCells(ctx.state, ctx.rogue);
        if (cells.length === 0) return;
        const cell = yield* chooseCell(ctx, cells, "Remove two locks where?");
        yield* removeLocks(ctx.state, ctx.rogue, cell, 2);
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
    text: "Action. Test Will against the Awareness of an enemy at your location or an adjacent location. If you succeed, discard them, or hide from them instead if they are Unique.",
    action: {
      canPlay: (ctx) => nearbyEnemies(ctx.state, ctx.rogue).length > 0,
      whyNot: (ctx) =>
        noEnemyNearby(
          ctx.state,
          ctx.rogue,
          "They Went That Way",
          "tests Will against an enemy at your location or a connected one.",
        ),
      *resolve(ctx) {
        const { enemy, success } = yield* outwit(ctx, "They Went That Way");
        if (!success) return;
        const target = getEnemy(ctx.state, enemy);
        if (enemyDef(target).unique) hideFromEnemy(ctx.state, ctx.rogue, enemy);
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
    text: "Spend a use and exhaust: Attempt to Hide without spending an action. Add your Will to the test.",
    abilities: [
      {
        id: "hide",
        label: "Hide",
        timing: "free",
        exhaust: true,
        spendUse: true,
        canUse: (ctx) => hideTarget(ctx.state, ctx.rogue) !== null,
        whyNot: (ctx) =>
          noEnemyNearby(
            ctx.state,
            ctx.rogue,
            "Stolen Uniform",
            "hides you from the enemies at your location and connected ones.",
          ),
        *resolve(ctx) {
          yield* attemptHide(ctx.state, ctx.rogue, {
            extraStats: ["will"],
            label: "Stolen Uniform",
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
    text: "As an action spend a use: Attack with +2 Might.",
    abilities: weaponAttack("attack", () => ({ bonus: 2, label: "Shiv" })),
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
    text: "As an action spend a charge: Pick locks with +2 Dexterity.",
    abilities: lockTool({ bonus: 2, label: "Lockpicks" }),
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
    text: "Spend a use and exhaust: You get +2 to a Will test or +1 to another test.",
    abilities: [
      {
        id: "luck",
        label: "+1 (+2 on a Will test)",
        timing: "beforeTest",
        exhaust: true,
        spendUse: true,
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
    cost: 1,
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
        const answer =
          choices.length === 1
            ? (choices[0] as { value: string }).value
            : yield* choose(ctx.rogue.id, "Heal or treat an injury?", choices);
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
    text: "Exhaust and spend 1 gear: Pick locks without spending an action. Your base Dexterity is +2 for this attempt.",
    abilities: [
      {
        id: "pick",
        label: "Pick a lock (1 gear)",
        timing: "free",
        exhaust: true,
        canUse: (ctx) => ctx.rogue.gear >= 1 && lockTargets(ctx.state, ctx.rogue).length > 0,
        whyNot: (ctx) =>
          ctx.rogue.gear < 1
            ? {
                plain: "Needs 1 gear",
                detail: `Barlo's lock pick costs 1 gear, and ${nameOf(ctx.rogue)} has ${ctx.rogue.gear}.`,
              }
            : noLockToPick(ctx.state, ctx.rogue, "Barlo"),
        *resolve(ctx) {
          loseGear(ctx.state, ctx.rogue, 1);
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
    text: "Action: Attack with +2 Might. Against a Shadow, this attack gets an additional +2 Might and deals +1 damage.",
    abilities: weaponAttack("attack", (ctx, enemy) => {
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
  ...NEUTRAL,
  ...REWARDS,
];
