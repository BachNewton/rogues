/** Location cards: face-down backs, Jailbreak's rooms, and the passages. */
import type { LocationDef } from "../defs.ts";
import { addLocks, drawCards, escapeScenario, gainGear, raiseAlarm } from "../engine/effects.ts";
import { spawnEnemy } from "../engine/enemies.ts";
import { choose } from "../engine/prompt.ts";
import { skillTest } from "../engine/skillTest.ts";
import { cardName, defOf, enemiesAt, getLocation, log, shuffle } from "../engine/state.ts";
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
    defense: 10,
    locks: { count: 1, perRogue: true },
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
    text: "Rogues start here. As an action, draw a card and gain 1 gear. (Limit once each per round.)",
    actions: [
      {
        id: "scrounge",
        label: "Draw a card and gain 1 gear",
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
    text: "",
  },
  {
    id: "barlos-cell",
    name: "Barlo's Cell",
    type: "Prison",
    side: "front",
    defense: null,
    locks: null,
    text: "As an action, test 9 Will or Might to convince Barlo to come with you.",
    actions: [
      {
        id: "convince",
        label: "Convince Barlo to come with you",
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
    text: "As an action, test 7 Will to make a deal. If you succeed, gain 5 gear or search your deck for an item card and draw it. (Limit once each per game.)",
    actions: [
      {
        id: "deal",
        label: "Make a deal",
        limit: "rogueGame",
        *resolve({ state, rogue }) {
          const result = yield* skillTest(state, rogue, {
            stat: "will",
            target: 7,
            label: "Make a deal",
          });
          if (!result.success) return;
          const items = rogue.deck.filter((uid) => {
            const def = defOf(state, uid);
            return def.category === "player" && def.type === "item";
          });
          const answer = yield* choose(rogue.id, "Your end of the deal", [
            { value: "gear", label: "Gain 5 gear" },
            ...items.map((uid) => ({ value: String(uid), label: `Take ${cardName(state, uid)}` })),
          ]);
          if (answer === "gear") {
            gainGear(state, rogue, 5);
            return;
          }
          const uid: Uid = Number(answer);
          rogue.deck = rogue.deck.filter((c) => c !== uid);
          rogue.hand.push(uid);
          shuffle(state, rogue.deck);
          log(state, { type: "drew", rogue: rogue.id, count: 1 });
        },
      },
    ],
  },
  {
    id: "front-office",
    name: "Front Office",
    type: "Prison",
    side: "front",
    defense: 10,
    locks: null,
    text: "On Reveal: If Alarm is 9 or lower, put Varick into play here. If he is already in play at another location, move him here.",
    *onReveal({ state, cell }) {
      if (state.alarm > 9) return;
      const inPlay = state.enemies.find((e) => e.defId === "varick");
      if (inPlay) {
        if (inPlay.location !== cell) {
          log(state, { type: "enemyMoved", enemy: inPlay.uid, from: inPlay.location, to: cell });
          inPlay.location = cell;
        }
        return;
      }
      const uid = state.setAside.find((u) => state.cards[u]?.defId === "varick");
      if (uid === undefined) return;
      state.setAside = state.setAside.filter((u) => u !== uid);
      spawnEnemy(state, uid, cell);
    },
  },
  {
    id: "barracks",
    name: "Barracks",
    type: "Prison",
    side: "front",
    defense: null,
    locks: null,
    text: "On Reveal: Move all Imperial Guards to this location. If there are none, search the encounter deck and discard pile for two to play here. As an action: While you are Hidden or there are no guards here, gain 3 gear and 1 XP. (Group limit once per game.)",
    *onReveal({ state, cell }) {
      const guards = state.enemies.filter((e) => e.defId === "imperial-guard");
      if (guards.length > 0) {
        for (const guard of guards) {
          if (guard.location === cell) continue;
          log(state, { type: "enemyMoved", enemy: guard.uid, from: guard.location, to: cell });
          guard.location = cell;
        }
        return;
      }
      const isGuard = (uid: Uid) => state.cards[uid]?.defId === "imperial-guard";
      const found = [
        ...state.encounterDeck.filter(isGuard),
        ...state.encounterDiscard.filter(isGuard),
      ].slice(0, 2);
      state.encounterDeck = state.encounterDeck.filter((u) => !found.includes(u));
      state.encounterDiscard = state.encounterDiscard.filter((u) => !found.includes(u));
      shuffle(state, state.encounterDeck);
      for (const uid of found) spawnEnemy(state, uid, cell);
    },
    actions: [
      {
        id: "raid",
        label: "Raid the barracks: gain 3 gear and 1 XP",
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
    noHideAction: true,
    text: "You can't take the Hide action at this location.",
  },
  {
    id: "patrol-route",
    name: "Patrol Route",
    type: "Passage",
    side: "front",
    defense: 8,
    locks: null,
    text: "On Reveal: Search the encounter deck for an Imperial Guard and put them at this location.",
    *onReveal({ state, cell }) {
      const uid = state.encounterDeck.find((u) => state.cards[u]?.defId === "imperial-guard");
      if (uid === undefined) return;
      state.encounterDeck = state.encounterDeck.filter((u) => u !== uid);
      shuffle(state, state.encounterDeck);
      spawnEnemy(state, uid, cell);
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
      raiseAlarm(state, 1);
      getLocation(state, cell).disabled.push("onEnter");
    },
  },
  {
    id: "sudden-portcullis",
    name: "Sudden Portcullis",
    type: "Passage",
    side: "front",
    defense: 8,
    locks: null,
    text: "On Reveal: Place 1P locks on this location.",
    *onReveal({ state, cell }) {
      addLocks(state, cell, state.startingRogues);
    },
  },
];

export const LOCATIONS: LocationDef[] = [...BACKS, ...ROOMS, ...PASSAGES];
