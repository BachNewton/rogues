import type { RogueDef } from "../defs.ts";
import { discardFromHand } from "../engine/effects.ts";
import { choose } from "../engine/prompt.ts";
import { cardName } from "../engine/state.ts";
import type { CardClass } from "../types.ts";

/** Each class's 10 cards in a deck. A deck is its rogue's two classes plus the neutral 10. */
const CLASS_CARDS: Record<CardClass, [string, number][]> = {
  mastermind: [
    ["not-today", 2],
    ["masterstroke", 2],
    ["cool-head", 2],
    ["plans-within-plans", 2],
    ["all-according-to-plan", 2],
  ],
  brute: [
    ["smash-in-the-door", 2],
    ["chokehold", 2],
    ["brute-force", 2],
    ["crowbar", 2],
    ["rusty-sword", 2],
  ],
  burglar: [
    ["finesse", 2],
    ["dodge", 2],
    ["hand-crossbow", 2],
    ["silent-boots", 2],
    ["sonoscope", 2],
  ],
  grifter: [
    ["quick", 2],
    ["sleight-of-hand", 2],
    ["lure", 2],
    ["they-went-that-way", 2],
    ["stolen-uniform", 2],
  ],
  mage: [
    ["knock", 2],
    ["blood-lance", 2],
    ["invisibility", 2],
    ["transmutation", 2],
    ["arcane-focus", 2],
  ],
  neutral: [
    ["shiv", 2],
    ["lockpicks", 2],
    ["hidden-cache", 2],
    ["skillful", 2],
    ["good-luck-charm", 1],
    ["first-aid", 1],
  ],
};

/** A rogue with the deck its classes make. */
function withDeck(def: Omit<RogueDef, "deck">): RogueDef {
  const [first, second] = def.classes;
  return { ...def, deck: [...CLASS_CARDS[first], ...CLASS_CARDS[second], ...CLASS_CARDS.neutral] };
}

export const ROGUES: RogueDef[] = (
  [
    {
      id: "spider",
      name: "Spider",
      title: "The Boss",
      classes: ["mastermind", "brute"],
      stats: { might: 3, dexterity: 2, agility: 1, will: 3 },
      health: 8,
      ability: "The first event you play each round costs 1 less.",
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
        "When you remove the last lock from a location, your next move this turn doesn't cost an action.",
      freeMoveAfterLastLock: true,
    },
    {
      id: "zara",
      name: "Zara",
      title: "The Assassin",
      classes: ["brute", "burglar"],
      stats: { might: 2, dexterity: 2, agility: 3, will: 1 },
      health: 7,
      ability: "When you attack while hidden, you deal +1 damage.",
      attackBonusDamage: ({ rogue }) => (rogue.hidden ? 1 : 0),
    },
    {
      id: "falo",
      name: "Falo",
      title: "The Charlatan",
      classes: ["grifter", "mastermind"],
      stats: { might: 1, dexterity: 2, agility: 2, will: 3 },
      health: 6,
      ability:
        "Before rolling a skill test, you can discard a card from your hand to get +2 to the test.",
      beforeOwnTest: {
        label: "Discard a card for +2",
        canUse: (_state, rogue) => rogue.hand.length > 0,
        *resolve(state, rogue, test) {
          const picked = yield* choose(
            rogue.id,
            "Discard which card for +2?",
            rogue.hand.map((uid) => ({
              value: String(uid),
              label: cardName(state, uid),
              card: uid,
            })),
          );
          discardFromHand(state, rogue, Number(picked));
          test.bonus += 2;
        },
      },
    },
    {
      id: "whisper",
      name: "Whisper",
      title: "The Thaumaturge",
      classes: ["mage", "mastermind"],
      stats: { might: 2, dexterity: 2, agility: 1, will: 3 },
      health: 7,
      ability: "You have an additional action each turn that can only be used to play an Event.",
      eventActions: 1,
    },
    {
      id: "grav",
      name: "Grav",
      title: "The Occultist",
      classes: ["mage", "grifter"],
      stats: { might: 1, dexterity: 3, agility: 2, will: 2 },
      health: 6,
      ability: "While you are hidden, non-unique enemies cannot enter or leave your location.",
      wardsWhileHidden: true,
    },
  ] satisfies Omit<RogueDef, "deck">[]
).map(withDeck);
