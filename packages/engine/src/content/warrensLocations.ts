/** The Warrens' location cards: face-down backs, alleys, storefronts, hideouts, the start and the exits. */
import type { LocationDef } from "../defs.ts";
import { useUpAction } from "../engine/actions.ts";
import { escapeScenario, gainGear, loseGear } from "../engine/effects.ts";
import { spawnFromSetAside } from "../engine/enemies.ts";
import { revealLocation } from "../engine/moving.ts";
import { choose, chooseCards, type Gen } from "../engine/prompt.ts";
import { skillTest } from "../engine/skillTest.ts";
import { log } from "../engine/state.ts";
import { deckOf, discardOf, moveCard, shufflePile } from "../engine/zones.ts";
import type { CellId, GameState, RogueState } from "../types.ts";
import { getLocationDef } from "./registry.ts";
import { chooseStat } from "./statChoice.ts";
import { canBeTreated, treat } from "./treatment.ts";

const ALLEY = { type: "Alley", side: "front", defense: 7, locks: null } as const;
const STOREFRONT = {
  type: "Storefront",
  side: "front",
  defense: 9,
  locks: { count: 1, perRogue: true },
} as const;
const HIDEOUT = {
  type: "Hideout",
  side: "front",
  defense: 11,
  locks: { count: 1, perRogue: true },
  hidesBoss: true,
} as const;

/** The hideouts nobody has found yet. */
export function hiddenHideouts(state: GameState): CellId[] {
  return state.locations
    .filter((l) => !l.revealed && getLocationDef(l.front).type === HIDEOUT.type)
    .map((l) => l.cell);
}

/** The rogue picks a face-down hideout, wherever it is, and it's revealed. */
function* revealHideout(state: GameState, rogue: RogueState): Gen {
  const cell = yield* choose(
    rogue.id,
    "Reveal which hideout?",
    hiddenHideouts(state).map((c) => ({ value: c, label: `Hideout (${c})`, cell: c })),
  );
  yield* revealLocation(state, cell);
}

const BACKS: LocationDef[] = [
  { ...ALLEY, id: "alley-back", name: "Alley" },
  { ...STOREFRONT, id: "storefront-back", name: "Storefront" },
  { ...HIDEOUT, id: "hideout-back", name: "Hideout" },
].map((back) => ({ ...back, type: `${back.type} — Unrevealed`, side: "back", text: "" }));

const ALLEYS: LocationDef[] = [
  {
    ...ALLEY,
    id: "tight-squeeze",
    name: "Tight Squeeze",
    text: "It takes an additional action to move out of this location.",
    moveOut: 1,
  },
  {
    ...ALLEY,
    id: "shortcut",
    name: "Shortcut",
    text: "Moving out of this location doesn't cost an action.",
    moveOut: "free",
  },
  {
    ...ALLEY,
    id: "quiet-alley",
    name: "Quiet Alley",
    text: "You don't draw a card during the Refresh phase here.",
    noRefreshDraw: true,
  },
  {
    ...ALLEY,
    id: "beggars-row",
    name: "Beggar's Row",
    text: "spend 3 gear to reveal a hideout of your choice. (Group limit once per game.)",
    actions: [
      {
        id: "ask",
        label: "Spend 3 gear to reveal a hideout",
        costText: "As an action, ",
        limit: "groupGame",
        canUse: ({ state, rogue }) => rogue.gear >= 3 && hiddenHideouts(state).length > 0,
        *resolve({ state, rogue }) {
          loseGear(state, rogue, 3);
          yield* revealHideout(state, rogue);
        },
      },
    ],
  },
  {
    ...ALLEY,
    id: "busy-sidestreet",
    name: "Busy Sidestreet",
    text: "Events cost 1 less to play here.",
    playDiscount: (card) => (card.type === "event" ? 1 : 0),
  },
  { ...ALLEY, id: "nondescript-alley", name: "Nondescript Alley", text: "" },
];

const STOREFRONTS: LocationDef[] = [
  {
    ...STOREFRONT,
    id: "bar",
    name: "Bar",
    text: "test 10 Might or Mind. If you succeed, reveal a hideout of your choice. (One success per game.)",
    actions: [
      {
        id: "listen",
        label: "Test 10 Might or Mind to reveal a hideout",
        costText: "As an action, ",
        limit: "groupSuccess",
        canUse: ({ state }) => hiddenHideouts(state).length > 0,
        *resolve({ state, rogue, cell }) {
          const { success } = yield* skillTest(state, rogue, {
            stat: yield* chooseStat(rogue, "Test which stat?", ["mind", "might"]),
            target: 10,
            label: "Bar",
          });
          if (!success) return;
          useUpAction(state, cell, "listen");
          yield* revealHideout(state, rogue);
        },
      },
    ],
  },
  {
    ...STOREFRONT,
    id: "fence",
    name: "Fence",
    text: "When you scrap a card here, you get 1 more gear.",
    scrapBonus: 1,
  },
  {
    ...STOREFRONT,
    id: "gambling-den",
    name: "Gambling Den",
    text: "test 10, with no stat added. If you succeed, gain 6 gear and 1 XP. (One success per game.)",
    actions: [
      {
        id: "gamble",
        label: "Gamble 2 gear: test 10, with no stat",
        costText: "As an action, spend 2 gear: ",
        limit: "groupSuccess",
        canUse: ({ rogue }) => rogue.gear >= 2,
        *resolve({ state, rogue, cell }) {
          loseGear(state, rogue, 2);
          const { success } = yield* skillTest(state, rogue, {
            stat: null,
            target: 10,
            label: "Gambling Den",
          });
          if (!success) return;
          useUpAction(state, cell, "gamble");
          gainGear(state, rogue, 6);
          state.bonusXp += 1;
          log(state, { type: "xp", amount: 1, reason: "Won at the Gambling Den" });
        },
      },
    ],
  },
  {
    ...STOREFRONT,
    id: "inn",
    name: "Inn",
    text: "shuffle up to 5 cards from your discard pile into your deck. (Limit once each per game.)",
    actions: [
      {
        id: "rest",
        label: "Shuffle up to 5 discarded cards into your deck",
        costText: "As an action, ",
        limit: "rogueGame",
        canUse: ({ rogue }) => rogue.discard.length > 0,
        *resolve({ state, rogue }) {
          const max = Math.min(5, rogue.discard.length);
          const picked = yield* chooseCards(
            rogue.id,
            max === 1 ? "Shuffle the card back?" : `Shuffle up to ${max} cards back`,
            "Shuffle back",
            rogue.discard,
            max,
          );
          for (const uid of picked) {
            moveCard(state, uid, deckOf(rogue.id), discardOf(rogue.id));
          }
          shufflePile(state, deckOf(rogue.id));
        },
      },
    ],
  },
  {
    ...STOREFRONT,
    id: "market",
    name: "Market",
    text: "Items cost 1 less to play here.",
    playDiscount: (card) => (card.type === "item" ? 1 : 0),
  },
];

const HIDEOUTS: LocationDef[] = [
  {
    ...HIDEOUT,
    id: "smugglers-den",
    name: "Smugglers Den",
    text: "If you defeat or subvert the boss here, gain 1 XP.",
    bossXp: 1,
  },
  {
    ...HIDEOUT,
    id: "surgeon",
    name: "Surgeon",
    text: "heal 2 damage or discard an injury. (Limit once each per game.)",
    actions: [
      {
        id: "treat",
        label: "Heal 2 damage or discard an injury",
        costText: "As an action, ",
        limit: "rogueGame",
        canUse: ({ state, rogue }) => canBeTreated(state, rogue),
        *resolve({ state, rogue }) {
          yield* treat(state, rogue.id, rogue);
        },
      },
    ],
  },
  {
    ...HIDEOUT,
    id: "pact-altar",
    name: "Pact Altar",
    text: "Enemies here have +2 Defense and Awareness. Spells cost 2 less to play here.",
    enemyBonus: 2,
    playDiscount: (card) => (card.subtype === "Spell" ? 2 : 0),
  },
  {
    ...HIDEOUT,
    id: "safehouse",
    name: "Safehouse",
    text: "escape from the scenario.",
    actions: [
      {
        id: "escape",
        label: "Escape from the scenario",
        costText: "As an action, ",
        limit: null,
        *resolve({ state, rogue }) {
          escapeScenario(state, rogue);
        },
      },
    ],
  },
  {
    ...HIDEOUT,
    id: "gang-barracks",
    name: "Gang Barracks",
    revealText: "Two Street Toughs appear here.",
    text: "",
    // The scenario sets aside two for it, outside the threat deck.
    *onReveal({ state, cell }) {
      for (let i = 0; i < 2; i++) spawnFromSetAside(state, "street-tough", cell);
    },
  },
];

const ENDS: LocationDef[] = [
  {
    ...ALLEY,
    id: "warrens-start",
    name: "Start",
    type: "Start",
    setupText: "Rogues start here.",
    text: "",
  },
  {
    id: "warrens-exit",
    name: "Exit",
    type: "Exit",
    side: "front",
    defense: 10,
    locks: null,
    text: "When you move here, you escape from the scenario.",
    *onEnter({ state, rogue }) {
      escapeScenario(state, rogue);
    },
  },
];

export const WARRENS_LOCATIONS: LocationDef[] = [
  ...BACKS,
  ...ALLEYS,
  ...STOREFRONTS,
  ...HIDEOUTS,
  ...ENDS,
];
