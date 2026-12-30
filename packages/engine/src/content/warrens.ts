/** Scenario 2: The Warrens. */
import type { ScenarioDef } from "../defs.ts";
import { addLocks, killRogue } from "../engine/effects.ts";
import { revealLocation } from "../engine/moving.ts";
import { activeRogues, cellsOfType, nearest, pickRandom } from "../engine/state.ts";
import { WARRENS_BOSSES, WARRENS_OBJECTIVES } from "./warrensBosses.ts";
import { hiddenHideouts } from "./warrensLocations.ts";

export const WARRENS: ScenarioDef = {
  id: "warrens",
  name: "The Warrens",
  // A alley, R storefront, * hideout, E exit, S start
  //    1 2 3 4 5 6 7 8
  // A  . . . E . . . .
  // B  E R A A A * A E
  // C  . * A A A A A .
  // D  . R R * R A A .
  // E  . R A A R A R .
  // F  E A A A A * A .
  // G  . * R S R R A E
  // H  . . . E . . . .
  cells: [
    { cell: "A4", front: "warrens-exit", back: null },
    { cell: "B1", front: "warrens-exit", back: null },
    { cell: "B2", pool: "storefronts", back: "storefront-back" },
    { cell: "B3", pool: "alleys", back: "alley-back" },
    { cell: "B4", pool: "alleys", back: "alley-back" },
    { cell: "B5", pool: "alleys", back: "alley-back" },
    { cell: "B6", pool: "hideouts", back: "hideout-back" },
    { cell: "B7", pool: "alleys", back: "alley-back" },
    { cell: "B8", front: "warrens-exit", back: null },
    { cell: "C2", pool: "hideouts", back: "hideout-back" },
    { cell: "C3", pool: "alleys", back: "alley-back" },
    { cell: "C4", pool: "alleys", back: "alley-back" },
    { cell: "C5", pool: "alleys", back: "alley-back" },
    { cell: "C6", pool: "alleys", back: "alley-back" },
    { cell: "C7", pool: "alleys", back: "alley-back" },
    { cell: "D2", pool: "storefronts", back: "storefront-back" },
    { cell: "D3", pool: "storefronts", back: "storefront-back" },
    { cell: "D4", pool: "hideouts", back: "hideout-back" },
    { cell: "D5", pool: "storefronts", back: "storefront-back" },
    { cell: "D6", pool: "alleys", back: "alley-back" },
    { cell: "D7", pool: "alleys", back: "alley-back" },
    { cell: "E2", pool: "storefronts", back: "storefront-back" },
    { cell: "E3", pool: "alleys", back: "alley-back" },
    { cell: "E4", pool: "alleys", back: "alley-back" },
    { cell: "E5", pool: "storefronts", back: "storefront-back" },
    { cell: "E6", pool: "alleys", back: "alley-back" },
    { cell: "E7", pool: "storefronts", back: "storefront-back" },
    { cell: "F1", front: "warrens-exit", back: null },
    { cell: "F2", pool: "alleys", back: "alley-back" },
    { cell: "F3", pool: "alleys", back: "alley-back" },
    { cell: "F4", pool: "alleys", back: "alley-back" },
    { cell: "F5", pool: "alleys", back: "alley-back" },
    { cell: "F6", pool: "hideouts", back: "hideout-back" },
    { cell: "F7", pool: "alleys", back: "alley-back" },
    { cell: "G2", pool: "hideouts", back: "hideout-back" },
    { cell: "G3", pool: "storefronts", back: "storefront-back" },
    { cell: "G4", front: "warrens-start", back: null },
    { cell: "G5", pool: "storefronts", back: "storefront-back" },
    { cell: "G6", pool: "storefronts", back: "storefront-back" },
    { cell: "G7", pool: "alleys", back: "alley-back" },
    { cell: "G8", front: "warrens-exit", back: null },
    { cell: "H4", front: "warrens-exit", back: null },
  ],
  connections: [
    ["B1", "B2"],
    ["B2", "B3"],
    ["B5", "B6"],
    ["B7", "B8"],
    ["C3", "C4"],
    ["C4", "C5"],
    ["C6", "C7"],
    ["D3", "D4"],
    ["D4", "D5"],
    ["D5", "D6"],
    ["D6", "D7"],
    ["E2", "E3"],
    ["E3", "E4"],
    ["E5", "E6"],
    ["E6", "E7"],
    ["F1", "F2"],
    ["F2", "F3"],
    ["F4", "F5"],
    ["F6", "F7"],
    ["G2", "G3"],
    ["G5", "G6"],
    ["G6", "G7"],
    ["G7", "G8"],
    ["A4", "B4"],
    ["B2", "C2"],
    ["B3", "C3"],
    ["B4", "C4"],
    ["B5", "C5"],
    ["B6", "C6"],
    ["B7", "C7"],
    ["C2", "D2"],
    ["C3", "D3"],
    ["C5", "D5"],
    ["C7", "D7"],
    ["D2", "E2"],
    ["D3", "E3"],
    ["D4", "E4"],
    ["D6", "E6"],
    ["D7", "E7"],
    ["E3", "F3"],
    ["E4", "F4"],
    ["E5", "F5"],
    ["E7", "F7"],
    ["F3", "G3"],
    ["F4", "G4"],
    ["F5", "G5"],
    ["F6", "G6"],
    ["F7", "G7"],
    ["G4", "H4"],
  ],
  pools: {
    alleys: [
      ...copies("tight-squeeze", 2),
      ...copies("shortcut", 2),
      ...copies("quiet-alley", 2),
      ...copies("beggars-row", 4),
      ...copies("busy-sidestreet", 4),
      ...copies("nondescript-alley", 6),
    ],
    storefronts: [
      ...copies("bar", 2),
      ...copies("fence", 2),
      ...copies("gambling-den", 2),
      ...copies("inn", 2),
      ...copies("market", 2),
    ],
    hideouts: ["smugglers-den", "surgeon", "pact-altar", "safehouse", "gang-barracks"],
  },
  startCell: "G4",
  threatDeck: [
    // Undercity
    ["cutpurse", 2],
    ["urchin", 3],
    ["street-tough", 2],
    // Scum and Villainy
    ["knife-wound", 2],
    ["hit-man", 2],
    ["loaded-dice", 2],
    ["thrown-brick", 2],
    // Safehouse
    ["razor-wire", 2],
    ["bar-the-exits", 4],
    // Vengeance
    ["best-served-cold", 2],
    ["dig-two-graves", 2],
    // The Warrens
    ["turned-around", 2],
  ],
  // The Gang Barracks' two.
  setAside: ["street-tough", "street-tough"],
  bosses: WARRENS_BOSSES.map((boss) => boss.id),
  alarmThresholds: [
    {
      level: 8,
      text: "Reveal a random hideout and place 1 lock on it for each rogue.",
      *effect(state) {
        const hidden = hiddenHideouts(state);
        if (hidden.length === 0) return;
        const cell = pickRandom(state, hidden);
        addLocks(state, cell, state.startingRogues);
        yield* revealLocation(state, cell);
      },
    },
    {
      level: 16,
      text: "For each rogue, place 2 locks on the exit nearest them.",
      *effect(state) {
        const exits = cellsOfType(state, "Exit");
        for (const rogue of activeRogues(state)) {
          const exit = rogue.location && nearest(state, rogue.location, exits);
          if (exit) addLocks(state, exit, 2);
        }
      },
    },
    {
      level: 24,
      text: "From now on, each rogue draws 2 threat cards every round.",
      threatsEach: 2,
    },
    {
      level: 32,
      text: "All remaining rogues are killed.",
      *effect(state) {
        for (const rogue of activeRogues(state)) killRogue(state, rogue);
      },
    },
  ],
  objectives: WARRENS_OBJECTIVES,
};

function copies(id: string, count: number): string[] {
  return Array<string>(count).fill(id);
}
