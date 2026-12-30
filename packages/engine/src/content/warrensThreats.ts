/** The Warrens' threat cards: its criminals and its dangers. */
import type { DangerDef, EnemyDef } from "../defs.ts";
import {
  addLocks,
  dealDamage,
  discardFromDeck,
  discardFromPlay,
  loseGear,
} from "../engine/effects.ts";
import { discardEnemy } from "../engine/enemies.ts";
import { keptBy } from "../engine/leaving.ts";
import { moveRogue } from "../engine/moving.ts";
import { skillTest } from "../engine/skillTest.ts";
import { cellsOfType, distancesFrom, log, nearest, pickRandom } from "../engine/state.ts";
import { inPlayOf, moveCard } from "../engine/zones.ts";
import { chooseStat } from "./statChoice.ts";

const CRIMINAL: Pick<EnemyDef, "category" | "traits" | "unique"> = {
  category: "enemy",
  traits: ["Human", "Criminal"],
  unique: false,
};

const ENEMIES: EnemyDef[] = [
  {
    ...CRIMINAL,
    id: "urchin",
    name: "Urchin",
    defense: 6,
    awareness: 9,
    damage: 0,
    health: () => 1,
    addsToRolls: -1,
    text: "Rogues at this location get -1 to all rolls.",
  },
  {
    ...CRIMINAL,
    id: "street-tough",
    name: "Street Tough",
    defense: 10,
    awareness: 8,
    damage: 2,
    health: () => 3,
    text: "Action: Spend 3 gear to discard Street Tough.",
    actions: [
      {
        id: "pay-off",
        label: "Pay off Street Tough: 3 gear",
        which: "Pay off which Street Tough?",
        canUse: ({ rogue }) => rogue.gear >= 3,
        *resolve({ state, rogue, enemy }) {
          loseGear(state, rogue, 3);
          discardEnemy(state, enemy);
        },
      },
    ],
  },
  {
    ...CRIMINAL,
    id: "hit-man",
    name: "Hit Man",
    defense: 10,
    awareness: 8,
    damage: 3,
    health: () => 4,
    hunter: () => true,
    leavesAfterAttack: true,
    text: "Hunter. When Hit Man attacks, discard him.",
  },
];

const DANGERS: DangerDef[] = [
  {
    category: "danger",
    id: "cutpurse",
    name: "Cutpurse",
    subtype: "Attack",
    text: "Test 10 Dexterity or Mind. If you fail, lose all your gear.",
    *resolve({ state, rogue }) {
      const result = yield* skillTest(state, rogue, {
        stat: yield* chooseStat(rogue, "Test which stat?", ["dexterity", "mind"]),
        target: 10,
        label: "Cutpurse",
      });
      if (!result.success) loseGear(state, rogue, rogue.gear);
      return "discard";
    },
  },
  {
    category: "danger",
    id: "knife-wound",
    name: "Knife Wound",
    subtype: "Injury",
    text: "Injury — Put Knife Wound into play. At the end of your turn, test 10 Might. If you succeed, discard Knife Wound. If you fail, take 1 damage.",
    *resolve({ state, rogue, uid }) {
      moveCard(state, uid, inPlayOf(rogue.id));
      return "keep";
    },
    onRogue: {
      *endOfTurn({ state, rogue, uid }) {
        const result = yield* skillTest(state, rogue, {
          stat: "might",
          target: 10,
          label: "Knife Wound",
        });
        if (result.success) discardFromPlay(state, rogue, uid);
        else yield* dealDamage(state, rogue, 1, "danger");
      },
    },
  },
  {
    category: "danger",
    id: "loaded-dice",
    name: "Loaded Dice",
    subtype: "Trick",
    text: "During your next turn, whenever you roll, use the lower die twice instead of adding the dice together.",
    *resolve({ state, rogue, uid }) {
      moveCard(state, uid, inPlayOf(rogue.id));
      return "keep";
    },
    onRogue: { lowerDieTwice: true, untilTurnEnds: true },
  },
  {
    category: "danger",
    id: "thrown-brick",
    name: "Thrown Brick",
    subtype: "Attack",
    text: "Test 7 Agility. If you fail, take 2 damage.",
    *resolve({ state, rogue }) {
      const result = yield* skillTest(state, rogue, {
        stat: "agility",
        target: 7,
        label: "Thrown Brick",
      });
      if (!result.success) yield* dealDamage(state, rogue, 2, "danger");
      return "discard";
    },
  },
  {
    category: "danger",
    id: "razor-wire",
    name: "Razor Wire",
    subtype: "Trap",
    text: "Attach to your location. When a Rogue leaves this location, they take 1 damage. Action: Test 10 Dexterity. If you succeed, discard Razor Wire.",
    *resolve({ state, rogue, uid }) {
      if (!rogue.location) return "discard";
      moveCard(state, uid, { kind: "attached", cell: rogue.location });
      return "keep";
    },
    attachment: {
      damageOnLeaving: 1,
      action: {
        id: "cut",
        label: "Cut the Razor Wire",
        *resolve({ state, rogue }) {
          const result = yield* skillTest(state, rogue, {
            stat: "dexterity",
            target: 10,
            label: "Cut the Razor Wire",
          });
          return result.success ? "discard" : "keep";
        },
      },
    },
  },
  {
    category: "danger",
    id: "bar-the-exits",
    name: "Bar the Exits",
    subtype: "Security",
    text: "Put three locks on the nearest Exit.",
    *resolve({ state, rogue }) {
      const exit = rogue.location && nearest(state, rogue.location, cellsOfType(state, "Exit"));
      if (exit) addLocks(state, exit, 3);
      return "discard";
    },
  },
  {
    category: "danger",
    id: "best-served-cold",
    name: "Best Served Cold",
    subtype: "Stress",
    text: "Put Best Served Cold into play. When you move twice during your turn, discard the top card of your deck. (Only on the second move.)",
    *resolve({ state, rogue, uid }) {
      moveCard(state, uid, inPlayOf(rogue.id));
      return "keep";
    },
    onRogue: {
      *onMove({ state, rogue, uid }, moves) {
        if (moves !== 2) return;
        log(state, { type: "dangerActed", card: uid, rogue: rogue.id });
        discardFromDeck(state, rogue, 1);
      },
    },
  },
  {
    category: "danger",
    id: "dig-two-graves",
    name: "Dig Two Graves",
    subtype: "Stress",
    text: "Put Dig Two Graves into play. If you deal damage to an enemy, discard this and take 2 damage. At the end of your turn, test 10 Mind and discard this if you succeed.",
    *resolve({ state, rogue, uid }) {
      moveCard(state, uid, inPlayOf(rogue.id));
      return "keep";
    },
    onRogue: {
      *onDamageDealt({ state, rogue, uid }) {
        discardFromPlay(state, rogue, uid);
        yield* dealDamage(state, rogue, 2, "danger");
      },
      *endOfTurn({ state, rogue, uid }) {
        const result = yield* skillTest(state, rogue, {
          stat: "mind",
          target: 10,
          label: "Dig Two Graves",
        });
        if (result.success) discardFromPlay(state, rogue, uid);
      },
    },
  },
  {
    category: "danger",
    id: "turned-around",
    name: "Turned Around",
    subtype: "Stress",
    text: "Move to a random revealed Alley 2 locations away. (If there is none, 1 location away.)",
    *resolve({ state, rogue }) {
      if (!rogue.location || keptBy(state, { rogue })) return "discard";
      const steps = distancesFrom(state, rogue.location);
      const alleys = cellsOfType(state, "Alley");
      const away = (n: number) => alleys.filter((cell) => steps.get(cell) === n);
      const to = [away(2), away(1)].find((cells) => cells.length > 0);
      if (to) yield* moveRogue(state, rogue, pickRandom(state, to));
      return "discard";
    },
  },
];

export const WARRENS_THREATS: (EnemyDef | DangerDef)[] = [...ENEMIES, ...DANGERS];
