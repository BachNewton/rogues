/** Encounter cards: Jailbreak's enemies and dangers, and the set-aside warden. */
import type { DangerDef, EnemyDef } from "../defs.ts";
import { addLocks, dealDamage, discardFromPlay, loseGear, raiseAlarm } from "../engine/effects.ts";
import { choose } from "../engine/prompt.ts";
import { skillTest } from "../engine/skillTest.ts";
import {
  cardName,
  defOf,
  getLocation,
  locationDefense,
  nearest,
  roguesAt,
} from "../engine/state.ts";
import { deckOf, discardOf, inPlayOf, moveCard, topOf } from "../engine/zones.ts";

const ENEMIES: EnemyDef[] = [
  {
    category: "enemy",
    id: "imperial-guard",
    name: "Imperial Guard",
    traits: ["Human"],
    unique: false,
    defense: 8,
    awareness: 8,
    damage: 1,
    health: () => 2,
    text: "",
  },
  {
    category: "enemy",
    id: "imperial-official",
    name: "Imperial Official",
    traits: ["Human"],
    unique: false,
    defense: 6,
    awareness: 6,
    damage: 0,
    health: () => 1,
    *onAttack(state) {
      yield* raiseAlarm(state, 1);
    },
    text: "When Imperial Official attacks, raise the Alarm level.",
  },
  {
    category: "enemy",
    id: "shadow-servitor",
    name: "Shadow Servitor",
    traits: ["Shadow"],
    unique: false,
    defense: 12,
    awareness: 8,
    damage: 2,
    health: () => 4,
    canMove: (state) => state.alarm >= 5,
    whyStill: (state) => `It moves only at Alarm 5 or more, and the Alarm is ${state.alarm}.`,
    hunter: (state) => state.alarm >= 10,
    text: "Does not move unless Alarm is at least 5. Gains Hunter if Alarm is 10 or higher.",
  },
  {
    category: "enemy",
    id: "varick",
    name: "Varick, the Prison Warden",
    traits: ["Human"],
    unique: true,
    defense: 8,
    awareness: 10,
    damage: 2,
    health: (state) => 4 + 2 * state.startingRogues,
    hunter: () => true,
    retaliate: true,
    pinsRogues: true,
    text: "Hunter, Retaliate. +2 Health per player. While at Varick's location, you can't pick locks or move unless you are hidden.",
  },
];

const DANGERS: DangerDef[] = [
  {
    category: "danger",
    id: "heightened-security",
    name: "Heightened Security",
    subtype: "Security",
    text: "Put two locks on the nearest locked location.",
    *resolve({ state, rogue }) {
      if (!rogue.location) return "discard";
      const locked = state.locations.filter((l) => l.locks > 0).map((l) => l.cell);
      const cell = nearest(state, rogue.location, locked);
      if (cell) addLocks(state, cell, 2);
      return "discard";
    },
  },
  {
    category: "danger",
    id: "raise-the-alarm",
    name: "Raise the Alarm",
    subtype: "Security",
    text: "Test 12 Agility. If you fail, increase the Alarm level.",
    *resolve({ state, rogue }) {
      const result = yield* skillTest(state, rogue, {
        stat: "agility",
        target: 12,
        label: "Raise the Alarm",
      });
      if (!result.success) yield* raiseAlarm(state, 1);
      return "discard";
    },
  },
  {
    category: "danger",
    id: "hail-of-arrows",
    name: "Hail of Arrows",
    subtype: "Attack",
    text: "Test Agility with a DC equal to your room's Defense. If you fail, take 1 damage. If you fail by 3 or more, take 2 damage instead.",
    *resolve({ state, rogue }) {
      if (!rogue.location) return "discard";
      const target = locationDefense(getLocation(state, rogue.location));
      const result = yield* skillTest(state, rogue, {
        stat: "agility",
        target,
        label: "Hail of Arrows",
      });
      if (!result.success) yield* dealDamage(state, rogue, result.margin <= -3 ? 2 : 1, "danger");
      return "discard";
    },
  },
  {
    category: "danger",
    id: "grasping-shadows",
    name: "Grasping Shadows",
    subtype: "Shadow",
    text: "Attach to your location. At the end of each player phase, if there are any Rogues at that location, deal 2 damage to each of them and discard Grasping Shadows.",
    *resolve({ state, rogue, uid }) {
      if (!rogue.location) return "discard";
      moveCard(state, uid, { kind: "attached", cell: rogue.location });
      return "keep";
    },
    attachment: {
      *endOfPlayerPhase(state, _uid, cell) {
        const here = roguesAt(state, cell);
        if (here.length === 0) return "keep";
        for (const rogue of here) yield* dealDamage(state, rogue, 2, "danger");
        return "discard";
      },
    },
  },
  {
    category: "danger",
    id: "crack-under-pressure",
    name: "Crack Under Pressure",
    subtype: "Stress",
    text: "Test 10 Will. If you fail, discard the top 3 cards of your deck.",
    *resolve({ state, rogue }) {
      const result = yield* skillTest(state, rogue, {
        stat: "will",
        target: 10,
        label: "Crack Under Pressure",
      });
      if (!result.success) {
        for (let i = 0; i < 3; i++) {
          const uid = topOf(state, deckOf(rogue.id));
          if (uid === undefined) break;
          moveCard(state, uid, discardOf(rogue.id));
        }
      }
      return "discard";
    },
  },
  {
    category: "danger",
    id: "encumbered",
    name: "Encumbered",
    subtype: "Stress",
    text: "Test 12 Might. If you fail, discard an item from play. If you can't, you lose 3 gear.",
    *resolve({ state, rogue }) {
      const result = yield* skillTest(state, rogue, {
        stat: "might",
        target: 12,
        label: "Encumbered",
      });
      if (result.success) return "discard";
      const items = rogue.inPlay
        .map((c) => c.uid)
        .filter((uid) => {
          const def = defOf(state, uid);
          return def.category === "player" && def.type === "item";
        });
      if (items.length === 0) {
        loseGear(state, rogue, 3);
        return "discard";
      }
      const answer = yield* choose(
        rogue.id,
        "Encumbered: discard an item",
        items.map((uid) => ({ value: String(uid), label: cardName(state, uid), card: uid })),
      );
      discardFromPlay(state, rogue, Number(answer));
      return "discard";
    },
  },
  {
    category: "danger",
    id: "sprained-ankle",
    name: "Sprained Ankle",
    subtype: "Injury",
    text: "Injury — Put Sprained Ankle into play. Moving costs you 2 actions. At the end of your turn, test 10 Might if you moved this turn, or 8 Might if you didn't. If you succeed, discard Sprained Ankle.",
    *resolve({ state, rogue, uid }) {
      moveCard(state, uid, inPlayOf(rogue.id));
      return "keep";
    },
    injury: {
      moveCost: 2,
      *endOfTurn({ state, rogue, uid }) {
        const result = yield* skillTest(state, rogue, {
          stat: "might",
          target: rogue.movedThisTurn ? 10 : 8,
          label: "Sprained Ankle",
        });
        if (result.success) discardFromPlay(state, rogue, uid);
      },
    },
  },
];

export const ENCOUNTER_CARDS: (EnemyDef | DangerDef)[] = [...ENEMIES, ...DANGERS];
