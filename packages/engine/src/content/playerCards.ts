/** Player cards: the four classes, the neutral cards, and Jailbreak's rewards. */
import type { CardContext, PlayerCardDef } from "../defs.ts";
import {
  canMove,
  discardFromPlay,
  drawCards,
  gainGear,
  heal,
  hideFromEnemy,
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
  shuffle,
  visibleSide,
} from "../engine/state.ts";
import type { CellId, RogueState, Trigger, Uid } from "../types.ts";

// ── Shared pieces ─────────────────────────────────────────────────────────────

function* chooseCell(ctx: CardContext, cells: CellId[], message: string): Gen<CellId> {
  if (cells.length === 1) return cells[0] as CellId;
  return yield* choose(
    ctx.rogue.id,
    message,
    cells.map((cell) => ({ value: cell, label: visibleSide(getLocation(ctx.state, cell)).name })),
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
    })),
  );
  return Number(answer);
}

function* chooseRogue(ctx: CardContext, rogues: RogueState[], message: string): Gen<RogueState> {
  if (rogues.length === 1) return rogues[0] as RogueState;
  const answer = yield* choose(
    ctx.rogue.id,
    message,
    rogues.map((r) => ({ value: r.id, label: rogueDef(r).name })),
  );
  return getRogue(ctx.state, answer);
}

/** An event card's own test: the trigger's test belongs to the card's player. */
function ownTest(ctx: CardContext, trigger: Trigger | null) {
  if (!trigger || (trigger.kind !== "beforeTest" && trigger.kind !== "afterRoll")) return null;
  return trigger.test.rogue === ctx.rogue.id ? trigger.test : null;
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
      *resolve(ctx) {
        const enemy = yield* chooseEnemy(
          ctx,
          attackTargets(ctx.state, ctx.rogue),
          "Attack which enemy?",
        );
        yield* attemptAttack(ctx.state, ctx.rogue, enemy, options(ctx, enemy));
      },
    },
  ];
}

/** An item that picks a lock as an action, spending a use. */
function lockTool(
  options: AttemptOptions & { extraLocks?: number },
  canUse?: (ctx: CardContext) => boolean,
): NonNullable<PlayerCardDef["abilities"]> {
  return [
    {
      id: "pick",
      label: "Pick a lock",
      timing: "action",
      spendUse: true,
      canUse: (ctx) =>
        lockTargets(ctx.state, ctx.rogue).length > 0 && (canUse ? canUse(ctx) : true),
      *resolve(ctx) {
        const cell = yield* chooseCell(
          ctx,
          lockTargets(ctx.state, ctx.rogue),
          "Pick a lock where?",
        );
        yield* attemptPickLock(ctx.state, ctx.rogue, cell, options);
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
      *resolve(ctx) {
        const owner = getRogue(ctx.state, ctx.state.cards[ctx.uid]?.owner as string);
        owner.discard = owner.discard.filter((uid) => uid !== ctx.uid);
        owner.removed.push(ctx.uid);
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
          target.discard = target.discard.filter((c) => c !== uid);
          target.deck.push(uid);
        }
        shuffle(ctx.state, target.deck);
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
    text: "Action. Remove two locks from an adjacent location.",
    action: {
      canPlay: (ctx) => adjacentLocked(ctx).length > 0,
      *resolve(ctx) {
        const cell = yield* chooseCell(ctx, adjacentLocked(ctx), "Smash which door?");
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
      canPlay: (ctx, trigger) => ownTest(ctx, trigger)?.kind === "attack",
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

function adjacentLocked(ctx: CardContext): CellId[] {
  if (!ctx.rogue.location) return [];
  return neighbours(ctx.state, ctx.rogue.location).filter(
    (cell) => getLocation(ctx.state, cell).locks > 0,
  );
}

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
      canPlay: (ctx, trigger) => ownTest(ctx, trigger)?.kind === "pickLock",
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
      canPlay: (ctx, trigger) =>
        trigger?.kind === "wouldTakeDamage" &&
        trigger.rogue === ctx.rogue.id &&
        (trigger.source === "enemy" || trigger.source === "danger"),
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
        canUse: (ctx, trigger) =>
          trigger?.kind === "afterMove" &&
          trigger.rogue === ctx.rogue.id &&
          hideTarget(ctx.state, ctx.rogue) !== null,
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
      (ctx) => isHiddenHere(ctx.state, ctx.rogue) || hideTarget(ctx.state, ctx.rogue) === null,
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
      canPlay: (ctx, trigger) => ownTest(ctx, trigger)?.dice?.includes(1) === true,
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
        timing: "afterRoll",
        exhaust: true,
        spendUse: true,
        canUse: (ctx, trigger) => ownTest(ctx, trigger) !== null,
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
        *resolve(ctx) {
          loseGear(ctx.state, ctx.rogue, 1);
          const cell = yield* chooseCell(
            ctx,
            lockTargets(ctx.state, ctx.rogue),
            "Pick a lock where?",
          );
          yield* attemptPickLock(ctx.state, ctx.rogue, cell, { bonus: 2, label: "Barlo" });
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
