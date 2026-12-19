import type { RogueDef } from "../defs.ts";
import { canMove, moveRogue } from "../engine/effects.ts";
import { confirm } from "../engine/prompt.ts";
import { getLocation, visibleSide } from "../engine/state.ts";

const NEUTRAL: [string, number][] = [
  ["shiv", 2],
  ["lockpicks", 2],
  ["hidden-cache", 2],
  ["skillful", 2],
  ["good-luck-charm", 1],
  ["first-aid", 1],
];

export const ROGUES: RogueDef[] = [
  {
    id: "spider",
    name: "Spider",
    title: "The Boss",
    classes: ["mastermind", "brute"],
    stats: { might: 3, dexterity: 2, agility: 1, will: 3 },
    health: 8,
    ability: "The first event you play each round costs 1 less.",
    deck: [
      ["not-today", 2],
      ["masterstroke", 2],
      ["cool-head", 2],
      ["plans-within-plans", 2],
      ["all-according-to-plan", 2],
      ["smash-in-the-door", 2],
      ["chokehold", 2],
      ["brute-force", 2],
      ["crowbar", 2],
      ["rusty-sword", 2],
      ...NEUTRAL,
    ],
    eventDiscount: (rogue) => (rogue.eventsPlayedThisRound === 0 ? 1 : 0),
  },
  {
    id: "lydia",
    name: "Lydia",
    title: "The Master Thief",
    classes: ["burglar", "grifter"],
    stats: { might: 1, dexterity: 3, agility: 2, will: 2 },
    health: 6,
    ability:
      "When you remove the last lock from a location, you can move there without spending an action.",
    deck: [
      ["finesse", 2],
      ["dodge", 2],
      ["hand-crossbow", 2],
      ["silent-boots", 2],
      ["sonoscope", 2],
      ["quick", 2],
      ["sleight-of-hand", 2],
      ["spycraft", 2],
      ["they-went-that-way", 2],
      ["stolen-uniform", 2],
      ...NEUTRAL,
    ],
    *afterLastLockRemoved(state, rogue, cell) {
      if (cell === rogue.location || !canMove(state, rogue, cell)) return;
      const name = visibleSide(getLocation(state, cell)).name;
      if (yield* confirm(rogue.id, `Move to ${name} without spending an action?`)) {
        yield* moveRogue(state, rogue, cell);
      }
    },
  },
];
