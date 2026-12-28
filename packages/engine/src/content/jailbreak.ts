/** Scenario 1: Jailbreak. */
import type { ScenarioDef } from "../defs.ts";
import { killRogue } from "../engine/effects.ts";
import { enemyHealth, spawnFromSetAside } from "../engine/enemies.ts";
import { activeRogues, isOver, rogueDef } from "../engine/state.ts";
import type { GameState } from "../types.ts";

export const JAILBREAK: ScenarioDef = {
  id: "jailbreak",
  name: "Jailbreak",
  //      1                 2                    3                    4
  // A  Cell              Hallway                                  Exit
  // B  Starting Cell     Hallway                                  Front Office
  // C  Cell              Hallway                                  Hallway
  // D                    Guard Room           Hallway              Hallway
  // E                                                             Barracks
  cells: [
    { cell: "A1", pool: "cells", back: "prison-cell" },
    { cell: "A2", pool: "passages", back: "passage-back" },
    { cell: "A4", front: "escape", back: null },
    { cell: "B1", front: "cell-block-a", back: null },
    { cell: "B2", pool: "passages", back: "passage-back" },
    { cell: "B4", front: "front-office", back: "front-office-back" },
    { cell: "C1", pool: "cells", back: "prison-cell" },
    { cell: "C2", pool: "passages", back: "passage-back" },
    { cell: "C4", pool: "passages", back: "passage-back" },
    { cell: "D2", front: "cell-block-gate", back: null },
    { cell: "D3", pool: "passages", back: "passage-back" },
    { cell: "D4", pool: "passages", back: "passage-back" },
    { cell: "E4", front: "barracks", back: "barracks-back" },
  ],
  // The cells in column 1 connect only to the hallway on their right.
  connections: [
    ["A1", "A2"],
    ["B1", "B2"],
    ["C1", "C2"],
    ["A2", "B2"],
    ["B2", "C2"],
    ["C2", "D2"],
    ["D2", "D3"],
    ["D3", "D4"],
    ["A4", "B4"],
    ["B4", "C4"],
    ["C4", "D4"],
    ["D4", "E4"],
  ],
  pools: {
    cells: ["barlos-cell", "holding-cells"],
    passages: [
      "empty-hall",
      "empty-hall",
      "patrol-route",
      "patrol-route",
      "trapped-hallway",
      "trapped-hallway",
      "sudden-portcullis",
      "sudden-portcullis",
    ],
  },
  startCell: "B1",
  encounterDeck: [
    ["imperial-guard", 3],
    ["imperial-official", 2],
    ["shadow-servitor", 2],
    ["heightened-security", 2],
    ["raise-the-alarm", 3],
    ["hail-of-arrows", 3],
    ["grasping-shadows", 2],
    ["crack-under-pressure", 2],
    ["encumbered", 2],
    ["sprained-ankle", 2],
  ],
  // Varick, an Imperial Guard for each Patrol Route to bring in, the Barracks' two, and Barlo.
  setAside: [
    "varick",
    "imperial-guard",
    "imperial-guard",
    "imperial-guard",
    "imperial-guard",
    "barlo",
  ],
  alarmThresholds: [
    {
      level: 10,
      text: "Put Varick into play in the Front Office.",
      *effect(state) {
        const office = state.locations.find((l) => l.front === "front-office");
        if (office) spawnFromSetAside(state, "varick", office.cell);
      },
    },
    {
      level: 20,
      text: "All remaining rogues are killed.",
      *effect(state) {
        for (const rogue of activeRogues(state)) killRogue(state, rogue);
      },
    },
  ],
  objectives: [
    {
      id: "escape",
      name: "Escape",
      text: "At least one rogue gets to the exit.",
      key: true,
      xp: 2,
      card: null,
      check(state) {
        const { escaped, line } = escapes(state);
        if (escaped > 0) return { standing: "done", progress: line };
        return { standing: isOver(state) ? "lost" : "open", progress: line };
      },
    },
    {
      id: "escape-all",
      name: "Everyone escapes",
      text: "All rogues escape.",
      key: true,
      xp: 2,
      card: null,
      check(state) {
        const { escaped, line } = escapes(state);
        const dead = state.rogues.filter((r) => r.status === "dead").length;
        if (dead > 0) return { standing: "lost", progress: `${ofRogues(state, dead)} died.` };
        return { standing: escaped === state.startingRogues ? "done" : "open", progress: line };
      },
    },
    {
      id: "rescue-barlo",
      name: "Rescue Barlo",
      text: "A rogue escapes with Barlo.",
      key: false,
      xp: 1,
      card: "Barlo, Old Thief",
      check(state) {
        // He goes with one rogue for good: nobody else can convince him after.
        const guide = state.rogues.find((r) => r.withBarlo);
        if (!guide) {
          return isOver(state)
            ? { standing: "lost", progress: "Barlo was left behind." }
            : { standing: "open", progress: "Barlo is still locked up." };
        }
        const { name } = rogueDef(guide);
        if (guide.status === "escaped") {
          return { standing: "done", progress: `${name} escaped with Barlo.` };
        }
        if (guide.status === "dead") {
          return { standing: "lost", progress: `Barlo was with ${name}, who died.` };
        }
        return { standing: "open", progress: `Barlo is with ${name}.` };
      },
    },
    {
      id: "value-of-life",
      name: "Value of Life",
      text: "Kill no human enemies.",
      key: false,
      xp: 2,
      card: null,
      check(state) {
        const killed = state.humansKilled;
        if (killed > 0) {
          const enemies = killed === 1 ? "enemy" : "enemies";
          return { standing: "lost", progress: `${killed} human ${enemies} killed.` };
        }
        // It can be lost until the last rogue is out.
        return {
          standing: isOver(state) ? "done" : "open",
          progress: "No human enemy killed.",
        };
      },
    },
    {
      id: "value-of-justice",
      name: "Value of Justice",
      text: "Defeat the prison warden.",
      key: false,
      xp: 1,
      card: "Varick's Silver Sword",
      check(state) {
        if (state.defeated.some((uid) => state.cards[uid]?.defId === "varick")) {
          return { standing: "done", progress: "Varick was defeated." };
        }
        if (isOver(state)) return { standing: "lost", progress: "Varick was never defeated." };
        const varick = state.enemies.find((e) => e.defId === "varick");
        if (!varick) return { standing: "open", progress: "Varick isn't in play yet." };
        const health = enemyHealth(state, varick);
        return {
          standing: "open",
          progress: `Varick is in play with ${health - varick.damage} of ${health} health left.`,
        };
      },
    },
  ],
};

/** "1 of 2 rogues". */
function ofRogues(state: GameState, count: number): string {
  return `${count} of ${state.startingRogues} rogue${state.startingRogues === 1 ? "" : "s"}`;
}

function escapes(state: GameState): { escaped: number; line: string } {
  const escaped = state.rogues.filter((r) => r.status === "escaped").length;
  return { escaped, line: `${ofRogues(state, escaped)} escaped.` };
}
