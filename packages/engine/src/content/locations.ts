/** Location cards: face-down backs, Jailbreak's rooms, and the passages. */
import type { LocationDef } from "../defs.ts";
import {
  addLocks,
  discardFromDeck,
  drawCards,
  escapeScenario,
  gainGear,
  raiseAlarm,
} from "../engine/effects.ts";
import { spawnFromSetAside } from "../engine/enemies.ts";
import { choose } from "../engine/prompt.ts";
import { skillTest } from "../engine/skillTest.ts";
import { cardName, defOf, enemiesAt, getLocation, log } from "../engine/state.ts";
import {
  deckOf,
  findIn,
  handOf,
  inPlayOf,
  moveCard,
  SET_ASIDE,
  shufflePile,
} from "../engine/zones.ts";
import type { Uid } from "../types.ts";

const BACKS: LocationDef[] = [
  {
    id: "prison-cell",
    name: "Prison Cell",
    type: "Prison — Unrevealed",
    side: "back",
    defense: 10,
    locks: { count: 1, perRogue: true },
    text: "",
  },
  {
    id: "front-office-back",
    name: "Front Office",
    type: "Prison — Unrevealed",
    side: "back",
    defense: 8,
    locks: { count: 2, perRogue: true },
    text: "",
  },
  {
    id: "barracks-back",
    name: "Barracks",
    type: "Prison — Unrevealed",
    side: "back",
    defense: 12,
    locks: { count: 0, perRogue: false },
    text: "",
  },
  {
    id: "passage-back",
    name: "Passage",
    type: "Passage — Unrevealed",
    side: "back",
    defense: 8,
    locks: null,
    text: "",
  },
];

const ROOMS: LocationDef[] = [
  {
    id: "cell-block-a",
    name: "Cell Block A",
    type: "Prison",
    side: "front",
    defense: 8,
    locks: { count: 2, perRogue: true },
    setupText: "Rogues start here.",
    text: "draw a card and gain 1 gear. (Limit once each per round.)",
    actions: [
      {
        id: "scrounge",
        label: "Draw a card and gain 1 gear",
        costText: "As an action, ",
        limit: "rogueRound",
        *resolve({ state, rogue }) {
          yield* drawCards(state, rogue, 1);
          if (rogue.status === "active") gainGear(state, rogue, 1);
        },
      },
    ],
  },
  {
    id: "cell-block-gate",
    name: "Cell Block Gate",
    type: "Prison",
    side: "front",
    defense: 8,
    locks: { count: 2, perRogue: true },
    text: "When you end your turn here, discard the top card of your deck.",
    *endOfTurn({ state, rogue }) {
      discardFromDeck(state, rogue, 1);
    },
  },
  {
    id: "barlos-cell",
    name: "Barlo's Cell",
    type: "Prison",
    side: "front",
    defense: null,
    locks: null,
    text: "test 9 Will or Might to convince Barlo to come with you.",
    actions: [
      {
        id: "convince",
        label: "Convince Barlo to come with you",
        costText: "As an action, ",
        limit: null,
        canUse: ({ state }) => !state.rogues.some((r) => r.withBarlo),
        *resolve({ state, rogue }) {
          const stat = yield* choose(rogue.id, "Convince Barlo with…", [
            { value: "will", label: "Will" },
            { value: "might", label: "Might" },
          ]);
          const result = yield* skillTest(state, rogue, {
            stat: stat === "might" ? "might" : "will",
            target: 9,
            label: "Convince Barlo",
          });
          if (result.success) {
            rogue.withBarlo = true;
            log(state, { type: "barloJoined", rogue: rogue.id });
            // His card is theirs to use from now on, as if they had played it.
            const barlo = findIn(state, SET_ASIDE, "barlo");
            if (barlo !== null) moveCard(state, barlo, inPlayOf(rogue.id), SET_ASIDE);
          }
        },
      },
    ],
  },
  {
    id: "holding-cells",
    name: "Holding Cells",
    type: "Prison",
    side: "front",
    defense: null,
    locks: null,
    text: "choose one: gain 4 gear, or search your deck for an item card and draw it. (Limit once each per game.)",
    actions: [
      {
        id: "take",
        label: "Gain 4 gear or draw an item",
        costText: "As an action, ",
        limit: "rogueGame",
        *resolve({ state, rogue }) {
          const items = rogue.deck.filter((uid) => {
            const def = defOf(state, uid);
            return def.category === "player" && def.type === "item";
          });
          const answer = yield* choose(rogue.id, "Gear or an item?", [
            { value: "gear", label: "Gain 4 gear" },
            ...items.map((uid) => ({
              value: String(uid),
              label: `Take ${cardName(state, uid)}`,
              card: uid,
            })),
          ]);
          if (answer === "gear") {
            gainGear(state, rogue, 4);
            return;
          }
          const uid: Uid = Number(answer);
          moveCard(state, uid, handOf(rogue.id), deckOf(rogue.id));
          shufflePile(state, deckOf(rogue.id));
        },
      },
    ],
  },
  {
    id: "front-office",
    name: "Front Office",
    type: "Prison",
    side: "front",
    defense: 8,
    locks: null,
    revealText:
      "Imperial Guards have Hunter for the rest of the scenario. If Varick has not appeared yet, he appears here.",
    text: "",
    *onReveal({ state, cell }) {
      state.hunters.push("imperial-guard");
      log(state, { type: "gainedHunter", defId: "imperial-guard" });
      // Once he has appeared he is set aside no longer, wherever he is or whatever became of him.
      spawnFromSetAside(state, "varick", cell);
    },
  },
  {
    id: "barracks",
    name: "Barracks",
    type: "Prison",
    side: "front",
    defense: null,
    locks: null,
    revealText: "Two Imperial Guards appear here.",
    text: "While you are Hidden or there are no guards here, gain 3 gear and 1 XP. (Group limit once per game.)",
    // The scenario sets aside two guards for it, outside the encounter deck.
    *onReveal({ state, cell }) {
      for (let i = 0; i < 2; i++) spawnFromSetAside(state, "imperial-guard", cell);
    },
    actions: [
      {
        id: "raid",
        label: "Raid the barracks: gain 3 gear and 1 XP",
        costText: "As an action: ",
        limit: "groupGame",
        canUse: ({ state, rogue, cell }) =>
          rogue.hidden || !enemiesAt(state, cell).some((e) => e.defId === "imperial-guard"),
        *resolve({ state, rogue }) {
          gainGear(state, rogue, 3);
          state.bonusXp += 1;
          log(state, { type: "xp", amount: 1, reason: "Raided the barracks" });
        },
      },
    ],
  },
  {
    id: "escape",
    name: "Escape",
    type: "Exit",
    side: "front",
    defense: 10,
    locks: { count: 2, perRogue: true },
    text: "When you move here, you escape from the scenario.",
    *onEnter({ state, rogue }) {
      escapeScenario(state, rogue);
    },
  },
];

const PASSAGES: LocationDef[] = [
  {
    id: "empty-hall",
    name: "Empty Hall",
    type: "Passage",
    side: "front",
    defense: 8,
    locks: null,
    noHiding: true,
    text: "You can't be hidden here.",
  },
  {
    id: "patrol-route",
    name: "Patrol Route",
    type: "Passage",
    side: "front",
    defense: 8,
    locks: null,
    revealText: "An Imperial Guard appears here.",
    text: "",
    // The scenario sets aside a guard for each Patrol Route, outside the encounter deck.
    *onReveal({ state, cell }) {
      spawnFromSetAside(state, "imperial-guard", cell);
    },
  },
  {
    id: "trapped-hallway",
    name: "Trapped Hallway",
    type: "Passage",
    side: "front",
    defense: 8,
    locks: null,
    text: "When a player enters this location, test 8 Agility. If you fail, raise the Alarm level and this location loses this ability.",
    *onEnter({ state, rogue, cell }) {
      const result = yield* skillTest(state, rogue, {
        stat: "agility",
        target: 8,
        label: "Trapped Hallway",
      });
      if (result.success) return;
      yield* raiseAlarm(state, 1);
      getLocation(state, cell).disabled.push("onEnter");
      log(state, { type: "abilityLost", cell, ability: "onEnter" });
    },
  },
  {
    id: "sudden-portcullis",
    name: "Sudden Portcullis",
    type: "Passage",
    side: "front",
    defense: 8,
    locks: null,
    revealText: "Place 1P locks on this location.",
    text: "",
    *onReveal({ state, cell }) {
      addLocks(state, cell, state.startingRogues);
    },
  },
];

export const LOCATIONS: LocationDef[] = [...BACKS, ...ROOMS, ...PASSAGES];
