/** The Warrens' bosses, Harlowe and his four lieutenants, and the objectives they are. */
import type { EnemyAction, EnemyDef, ObjectiveDef } from "../defs.ts";
import { dealDamage, loseGear } from "../engine/effects.ts";
import { enemyHealth, subversion, subvert } from "../engine/enemies.ts";
import { skillTest } from "../engine/skillTest.ts";
import { isOver } from "../engine/state.ts";
import type { GameState } from "../types.ts";

const BOSS: Pick<EnemyDef, "category" | "traits" | "unique" | "boss"> = {
  category: "enemy",
  traits: ["Human", "Criminal"],
  unique: true,
  boss: true,
};

const subverting = (action: Omit<EnemyAction, "id">): EnemyAction[] => [
  { id: "subvert", ...action },
];

export const WARRENS_BOSSES: EnemyDef[] = [
  {
    ...BOSS,
    id: "harlowe",
    name: "Harlowe, the Traitor",
    defense: 9,
    awareness: 9,
    damage: 2,
    health: (state) => 4 * state.startingRogues,
    retaliate: true,
    strongerIn: { type: "Hideout", by: 2 },
    text: "Retaliate. +2 Defense and +2 Awareness while in a Hideout.",
  },
  {
    ...BOSS,
    id: "kella",
    name: "Kella, the Brute",
    defense: 10,
    awareness: 8,
    damage: 3,
    health: (state) => 5 * state.startingRogues,
    subverted: "once",
    text: "Action: Subvert Kella. Use only if she has 1 health per Rogue or less remaining.",
    actions: subverting({
      label: "Subvert Kella",
      canUse: ({ state, enemy }) =>
        enemyHealth(state, enemy) - enemy.damage <= state.startingRogues,
      *resolve({ state, enemy }) {
        subvert(state, enemy);
      },
    }),
  },
  {
    ...BOSS,
    id: "seva",
    name: "Seva, the Cutpurse",
    defense: 12,
    awareness: 10,
    damage: 1,
    health: (state) => 2 * state.startingRogues,
    subverted: "perRogue",
    text: "Action: Spend 4 gear. Do this once for each Rogue in the scenario to subvert Seva. (Any Rogue can.)",
    actions: subverting({
      label: "Subvert Seva: 4 gear",
      canUse: ({ rogue }) => rogue.gear >= 4,
      *resolve({ state, rogue, enemy }) {
        loseGear(state, rogue, 4);
        subvert(state, enemy);
      },
    }),
  },
  {
    ...BOSS,
    id: "mavic",
    name: "Mavic, the Pactmage",
    defense: 10,
    awareness: 14,
    damage: 1,
    health: (state) => 3 * state.startingRogues,
    subverted: "perRogue",
    text: "Action: Take 1 damage. Do this once for each Rogue in the scenario to subvert Mavic. (Any Rogue can.)",
    actions: subverting({
      label: "Subvert Mavic: take 1 damage",
      // It counts even if the damage kills.
      *resolve({ state, rogue, enemy }) {
        subvert(state, enemy);
        yield* dealDamage(state, rogue, 1, "other");
      },
    }),
  },
  {
    ...BOSS,
    id: "laris",
    name: "Laris, the Face",
    defense: 8,
    awareness: 10,
    damage: 2,
    health: (state) => 3 * state.startingRogues,
    subverted: "perRogue",
    text: "Action: While hidden, test 9 Mind. Succeed once for each Rogue in the scenario to subvert Laris. (Any Rogue can.)",
    actions: subverting({
      label: "Subvert Laris: test 9 Mind",
      canUse: ({ rogue }) => rogue.hidden,
      *resolve({ state, rogue, enemy }) {
        const { success } = yield* skillTest(state, rogue, {
          stat: "mind",
          target: 9,
          label: "Subvert Laris",
        });
        if (success) subvert(state, enemy);
      },
    }),
  },
];

/** How a boss left play; null for one who hasn't. */
function fateOf(state: GameState, id: string): "killed" | "spared" | "subverted" | null {
  for (const e of state.log) {
    if (e.type !== "enemyDefeated" && e.type !== "enemySubverted") continue;
    if (state.cards[e.enemy]?.defId !== id) continue;
    if (e.type === "enemySubverted") return "subverted";
    return e.killed ? "killed" : "spared";
  }
  return null;
}

/** How far along a boss still to be beaten is. */
function sofar(state: GameState, id: string, name: string): string {
  const boss = state.enemies.find((e) => e.defId === id);
  if (!boss) return isOver(state) ? `${name} was never found.` : `${name} hasn't been found yet.`;
  const max = enemyHealth(state, boss);
  const steps = subversion(state, boss);
  const turned = steps && steps.done > 0 ? `, and is ${steps.done} of ${steps.of} subverted` : "";
  return `${name} has ${max - boss.damage} of ${max} health left${turned}.`;
}

const lieutenant = (id: string, name: string): ObjectiveDef => ({
  id,
  name: `Defeat or subvert ${name}`,
  text: null,
  key: false,
  xp: 2,
  card: null,
  enemy: id,
  check(state) {
    const fate = fateOf(state, id);
    if (fate) {
      const how = fate === "subverted" ? "subverted" : "defeated";
      return { standing: "done", progress: `${name} was ${how}.` };
    }
    return { standing: isOver(state) ? "lost" : "open", progress: sofar(state, id, name) };
  },
});

export const WARRENS_OBJECTIVES: ObjectiveDef[] = [
  {
    id: "harlowe",
    name: "Kill Harlowe",
    text: null,
    key: true,
    xp: 5,
    card: null,
    enemy: "harlowe",
    check(state) {
      const fate = fateOf(state, "harlowe");
      if (fate === "killed") return { standing: "done", progress: "Harlowe was killed." };
      if (fate) return { standing: "lost", progress: "Harlowe was spared." };
      return {
        standing: isOver(state) ? "lost" : "open",
        progress: sofar(state, "harlowe", "Harlowe"),
      };
    },
  },
  lieutenant("kella", "Kella"),
  lieutenant("seva", "Seva"),
  lieutenant("mavic", "Mavic"),
  lieutenant("laris", "Laris"),
  {
    id: "no-other-humans",
    name: "Kill no other humans",
    text: "Harlowe and his lieutenants don't count.",
    key: false,
    xp: 2,
    card: null,
    check(state) {
      const killed = state.humansKilled;
      if (killed > 0) {
        return {
          standing: "lost",
          progress: `${killed} other human${killed === 1 ? "" : "s"} killed.`,
        };
      }
      return { standing: isOver(state) ? "done" : "open", progress: "No other human killed." };
    },
  },
];
