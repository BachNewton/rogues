/** Scenario 1: Jailbreak. */
import type { ScenarioDef } from "../defs.ts";
import { spawnFromSetAside } from "../engine/enemies.ts";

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
  // Varick, and an Imperial Guard for each Patrol Route to bring in.
  setAside: ["varick", "imperial-guard", "imperial-guard"],
  alarmThresholds: [
    {
      level: 10,
      text: "Put Varick into play in the Front Office.",
      *effect(state) {
        const office = state.locations.find((l) => l.front === "front-office");
        if (office) spawnFromSetAside(state, "varick", office.cell);
      },
    },
    { level: 20, text: null },
  ],
  objectives(state) {
    const escaped = state.rogues.filter((r) => r.status === "escaped");
    return [
      {
        id: "escape",
        label: "Escape: at least one Rogue escapes",
        xp: 2,
        achieved: escaped.length > 0,
      },
      {
        id: "escape-all",
        label: "Escape: every Rogue escapes",
        xp: 2,
        achieved: escaped.length === state.startingRogues,
      },
      {
        id: "rescue-barlo",
        label: "Rescue Barlo",
        xp: 1,
        achieved: escaped.some((r) => r.withBarlo),
      },
      {
        id: "value-of-life",
        label: "Value of Life: kill no human enemies",
        xp: 2,
        achieved: state.humansKilled === 0,
      },
      {
        id: "value-of-justice",
        label: "Value of Justice: defeat the prison warden",
        xp: 1,
        achieved: state.defeated.some((uid) => state.cards[uid]?.defId === "varick"),
      },
    ];
  },
};
