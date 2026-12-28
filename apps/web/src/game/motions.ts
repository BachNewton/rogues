/**
 * How the screen moves from what it showed to what it shows next: the motions
 * that carry the eye from one to the other, planned from the events logged in
 * between. The screen changes only when the game store presents something (a
 * step of the rules' own, or the game as it stands), so the same plan serves
 * the player's own click, a partner's command arriving from the room and a
 * step: whatever changed is in the log between the two.
 *
 * A plan is pure. It names each thing by what it is (a card's uid, a rogue's
 * deck, a piece, a room), as an anchor that the views put on whatever shows
 * that thing (`data-motion`), and `view/Motion.tsx` plays it on the page.
 *
 * Every motion here says something, and is never needed to understand it:
 * the state underneath is already the new one, and the "now" box and the log
 * say the same in words.
 */
import {
  type CellId,
  type GameEvent,
  type GameState,
  type HeldCosts,
  type RogueId,
  type RoundPhase,
  type SkillTest,
  testStatus,
  type Uid,
  type Zone,
  zoneOf,
} from "@rogues/engine";
import { rollTimes } from "./rollPlay.ts";
import { struckWith } from "./weapons.ts";

/**
 * The anchors views put on what they show (`data-motion`), so a motion finds a
 * thing by what it is. What stands for several things (one token for identical
 * enemies) has the anchor of each, with a space between them.
 */
export const anchor = {
  card: (uid: Uid) => `card:${uid}`,
  deck: (rogue: RogueId) => `deck:${rogue}`,
  discard: (rogue: RogueId) => `discard:${rogue}`,
  hand: (rogue: RogueId) => `hand:${rogue}`,
  inPlay: (rogue: RogueId) => `inplay:${rogue}`,
  gear: (rogue: RogueId) => `gear:${rogue}`,
  /** The acting rogue's row of pips, one per action. */
  actions: (rogue: RogueId) => `actions:${rogue}`,
  /** An item's marks on its face: its uses, and that it's exhausted. */
  uses: (uid: Uid) => `uses:${uid}`,
  health: (rogue: RogueId) => `health:${rogue}`,
  rogue: (rogue: RogueId) => `piece:rogue:${rogue}`,
  enemy: (uid: Uid) => `piece:enemy:${uid}`,
  room: (cell: CellId) => `room:${cell}`,
  locks: (cell: CellId) => `locks:${cell}`,
  attachment: (uid: Uid) => `attach:${uid}`,
  /** The "now" box, */
  now: "now",
  /** the card beside it, */
  nowCard: "now:card",
  /** whose moment it is, at its top, where a card played for an action goes, */
  stage: "stage",
  /** and what a step did, with what moves on from it. */
  nowDid: "now:did",
  /** A roll in the box: the dice, what they come to, */
  dice: "roll:dice",
  rollSum: "roll:sum",
  /** what a card adds, where that card goes when it is played for it, */
  term: (uid: Uid) => `term:${uid}`,
  /** each number added, and its stretch of the track (the dice's is the first), */
  rollTerm: (i: number) => `roll:term:${i}`,
  rollPart: (i: number) => `roll:part:${i}`,
  /** the total, and how it came out. */
  rollTotal: "roll:total",
  outcome: "roll:outcome",
  /** The round strip's phases: the track they are joined into, and each of them. */
  phases: "phases",
  phase: (id: RoundPhase) => `phase:${id}`,
  /** An objective's mark in the summary. */
  objective: (id: string) => `objective:${id}`,
  /** The Alarm, in the strip. */
  alarm: "alarm",
  /** The round strip's count of the enemies that will attack. */
  enemies: "enemies",
  /** The encounter deck, on screen while the round's encounters are drawn, */
  encounterDeck: "encounterDeck",
  /** and the round strip's Encounters phase, where a card drawn at any other time comes from. */
  encounters: "phase:encounters",
} as const;

/**
 * How long each kind of motion takes, in milliseconds as designed: played at
 * the game's speed (`scaled`). A beat lasts as long as its longest
 * motion.
 *
 * The game is dense with decisions, and a player takes their time over each:
 * nothing here needs to hurry. Each motion is long enough for the eye to find
 * what moves, follow it and see where it lands, and what surprises (a room
 * turning over, an enemy arriving, a blow) is given more. None of it holds a
 * player up: a press brings it to its end at once.
 */
export const MOTION_MS = {
  /** A card travelling from one place to another. */
  card: 560,
  /** A card leaving a deck for anywhere but a hand or play: it turns face up over the deck, then goes, slowly enough to read what it was. */
  lost: 1300,
  /** A piece carried from one room to another: across the map, so the eye has further to follow. */
  carry: 750,
  /** A room turning over: its back turning away (two fifths), then its face turning in. */
  turn: 1200,
  /** A piece arriving where it is. */
  enter: 650,
  /** A piece going: falling, when it was defeated or died. */
  leave: 800,
  /** An enemy lunging at a rogue, up to the moment it reaches them. */
  strike: 450,
  /** A blow landing: the token flinches, and the amount rises off it (and stays twice as long). */
  hit: 750,
  /** What a card adds going onto a roll already made. */
  fill: 600,
  /** A roll's outcome landing. */
  outcome: 400,
  /** The encounter deck coming on screen as its step begins, or going once it is over. */
  deck: 700,
  /** A card pulled from it, turning over on its way beside the "now" box. */
  pull: 800,
  /** A deck shaken as it's shuffled. */
  shuffle: 600,
  /** What was held (pips, gear, an item's uses) becoming spent, or coming back. */
  tally: 420,
  /** A room's locks changing: its marks swell and settle at their new number. */
  locks: 450,
  /** The light on the round's phases going from one to the next. */
  phase: 700,
} as const;

/**
 * The rest between one beat and the next, as designed, so a sequence reads as
 * separate things happening: the rogue arrives, then the room turns, then the
 * guard comes. None after a lunge: the blow lands as it reaches the rogue. None
 * before a roll's outcome: it comes as the total settles it.
 */
export const REST_MS = 180;

/**
 * How long a card beside the "now" box is seen by itself, as designed, before
 * the box says anything of it or what it does begins: one the game brings, and
 * one the player reached for, who knows it already.
 */
export const CARD_FIRST_MS = { brought: 950, chosen: 280 } as const;

/** How long the encounter deck takes to come out from behind the last card drawn, and to go back behind the next, as designed. */
export const DECK_MS = { out: 280, back: 420 } as const;

/**
 * How long after one card another follows it out of the same deck, or into it,
 * as designed: close enough to read as one act, far enough apart to count.
 */
export const APART_MS = 340;

/**
 * A card played from the hand is held up, large, for everyone to see what it
 * is, then goes to the discard pile. What it does begins as soon as it is up,
 * and goes on beside it.
 */
export const HELD_UP_MS = 1250;
export const PUT_DOWN_MS = 460;

/**
 * An objective achieved or lost, as its card, in milliseconds as designed: it
 * is whipped out and read, then a sticker is slapped on it or it is ripped in
 * two, and it is tossed aside. Only the reading takes its time.
 */
export const SETTLED_MS = {
  out: 270,
  /** To read one card, and what each more beside it adds. */
  read: 1200,
  readMore: 500,
  slap: 90,
  /** The sticker seen on it. */
  stuck: 480,
  rip: 180,
  /** The halves seen apart. */
  apart: 190,
  toss: 350,
  /** How long after one card the next is dealt with. */
  next: 350,
} as const;

/** When each thing happens to a card, from when it is whipped out, with `count` of them on screen. */
export function settledTimes(standing: Settled["standing"], count: number) {
  const { out, read, readMore, slap, stuck, rip, apart, toss } = SETTLED_MS;
  /** Read by now: the sticker comes down on it, or the rip starts. */
  const act = out + read + readMore * (count - 1);
  /** The sticker is on, or the card is in two. */
  const done = act + (standing === "done" ? slap : rip);
  const tossed = done + (standing === "done" ? stuck : apart);
  return { act, done, tossed, gone: tossed + toss };
}

/** How long the cards of objectives settled together take, one just after another. */
export function settledMs(cards: readonly Pick<Settled, "standing">[]): number {
  return Math.max(
    0,
    ...cards.map((c, i) => i * SETTLED_MS.next + settledTimes(c.standing, cards.length).gone),
  );
}

export type Motion =
  /**
   * A card going from one place to another. It goes from where it was shown
   * to where it is shown next; `from` and `to` are its zones' anchors, for
   * where it wasn't shown (a deck, a pile). `back` says which ends show it
   * face down. `lost`: it left a deck to be neither held nor used, so it shows its
   * face on the way. `played`: it was played from the hand and is done with, so
   * it is held up on its way to the discard pile. `to` null: nowhere on screen shows it, so it goes out of
   * sight. `after`: how long into its beat it starts, when it isn't the first
   * out of its deck.
   */
  | {
      kind: "card";
      card: Uid;
      from: string | null;
      to: string | null;
      back: { from: boolean; to: boolean };
      lost?: true;
      played?: true;
      after?: number;
    }
  /** A piece carried to where it is now, lifted above the pieces it passes. */
  | { kind: "carry"; piece: string }
  /** A room turning over, its pieces standing. */
  | { kind: "turn"; room: string }
  /** A piece arriving: an enemy brought in, a card attached to a room. */
  | { kind: "enter"; piece: string }
  /** A piece going: falling (defeated, dead) or fading. */
  | { kind: "leave"; piece: string; fall: boolean }
  /**
   * An enemy lunging at a rogue. `held`: the blow hasn't landed yet (a window
   * on the damage is open), so the enemy stays at the rogue until the next
   * change.
   */
  | { kind: "strike"; piece: string; target: string; held: boolean }
  /** A blow landing on a piece, with the amount it did. */
  | { kind: "hit"; piece: string; amount: number }
  /** The dice of a roll thrown, then each of its `bonuses` going onto the total (`game/rollPlay.ts`): what comes after waits for them. */
  | { kind: "dice"; bonuses: number }
  /** The last `added` of a roll's bonuses going onto it, for a roll already made that a card just changed. */
  | { kind: "fill"; added: number }
  /** The outcome of a roll landing, once the total has settled it. */
  | { kind: "outcome" }
  /** A deck shaken as it's shuffled. */
  | { kind: "shuffle"; pile: string }
  /** A row of pips or a number that was partly held: what was held goes (`spent`), or comes back. */
  | { kind: "tally"; what: string; spent: boolean }
  /** A room's locks changing, once what changed them has been seen. */
  | { kind: "locks"; locks: string }
  /** The encounter deck coming on screen, or going. */
  | { kind: "deck"; on: boolean }
  /** The light on the round's phases going from one to the next; `wraps` when a new round begins, off the end and in at the start. */
  | { kind: "phase"; from: RoundPhase; to: RoundPhase; wraps: boolean };

export interface Beat {
  motions: Motion[];
  /** How long it lasts, as designed. */
  ms: number;
  /** When it starts, from the start of the plan, as designed. */
  at: number;
}

/** How long a motion takes, as designed. */
export function motionMs(motion: Motion): number {
  if (motion.kind === "dice") return rollTimes(motion.bonuses).outcome;
  if (motion.kind === "card" && motion.from === anchor.encounterDeck) return MOTION_MS.pull;
  return motion.kind === "card" && motion.lost ? MOTION_MS.lost : MOTION_MS[motion.kind];
}

/**
 * Something shown that keeps how it looked on the screen before, until a beat
 * starts or ends: a pile's count until the card going to it lands, a rogue's
 * health until the blow lands, an enemy until the dice that defeated it land.
 * Something that wasn't shown before stays out of sight until then, and so does
 * something `blank`, whose old look would say what is no longer so. `after`
 * is how long past that it lasts: past the beat's start for a deck several
 * cards leave, past its end for the pile a card held up goes to.
 */
export interface Hold {
  anchor: string;
  beat: number;
  at: "start" | "end";
  after?: number;
  blank?: true;
}

/**
 * An objective achieved or lost, shown as its card over whatever the screen
 * goes on to. It is no beat: nothing waits for it, a press doesn't cut it
 * short, and it starts once what settled it has been seen (`at`, as designed).
 */
export interface Settled {
  objective: string;
  standing: "done" | "lost";
  at: number;
}

export interface Plan {
  beats: Beat[];
  holds: Hold[];
  settled?: Settled[];
}

/** Where a card in a zone shows when it doesn't show itself: its pile, the place it lies in, the "now" box. */
export function zoneAnchor(zone: Zone): string | null {
  switch (zone.kind) {
    case "deck":
      return anchor.deck(zone.rogue);
    case "hand":
      return anchor.hand(zone.rogue);
    case "discard":
      return anchor.discard(zone.rogue);
    case "inPlay":
      return anchor.inPlay(zone.rogue);
    case "resolving":
      return anchor.stage;
    case "encounterDeck":
      return anchor.encounterDeck;
    case "enemies":
    case "attached":
      return anchor.room(zone.cell);
    default:
      return null;
  }
}

/** A rogue's own zone, where their cards come and go. */
const OWN = new Set<Zone["kind"]>(["deck", "hand", "discard", "inPlay"]);

/** The deck a card leaves or enters, if it does. */
function deckOf({ from, to, back }: Extract<Motion, { kind: "card" }>): string | null {
  return back.from ? from : back.to ? to : null;
}

/** A pile whose count shows: it changes when a card lands in it. */
function pileOf(zone: Zone): string | null {
  if (zone.kind === "deck") return anchor.deck(zone.rogue);
  if (zone.kind === "discard") return anchor.discard(zone.rogue);
  return null;
}

/**
 * How many things these events added to a roll made before them: the cards
 * among what the test has had since its dice landed that were played in them.
 */
function addedTo(events: readonly GameEvent[], after: GameState, test: SkillTest): number {
  const rolled = after.log.find((e) => e.type === "rolled" && e.test.id === test.id);
  if (rolled?.type !== "rolled" || events.includes(rolled)) return 0;
  return test.boosts
    .slice(rolled.test.boosts.length)
    .filter(
      (b) =>
        b.amount !== 0 &&
        b.card !== null &&
        events.some((e) => e.type === "cardMoved" && e.card === b.card),
    ).length;
}

/** The total length of a plan, as designed. */
export function planMs(plan: Plan | null): number {
  return Math.max(0, ...(plan?.beats ?? []).map((beat) => beat.at + beat.ms));
}

/**
 * How much of a plan's start is only the round going to its next phase, as
 * designed. Nothing else moves yet and the "now" box already says what the
 * phase is, so a step's own time runs meanwhile.
 */
export function leadMs(plan: Plan | null): number {
  const first = plan?.beats[0];
  return first?.motions.every((m) => m.kind === "phase" || m.kind === "deck") ? first.ms : 0;
}

/** The "now" box and its card, which change together as a new thing comes into them. */
const NOW_PARTS = [anchor.now, anchor.nowCard] as const;

/** The beat in which what was held is spent, and the "now" box lets go of the cards it is done with. */
const SPEND = "spend";

/** Where what is held shows, besides the cards played: the rogue's pips, their gear, the items used. */
function tallies(held: HeldCosts, spent: boolean): Motion[] {
  return [
    ...(held.actions + held.eventActions > 0 ? [anchor.actions(held.rogue)] : []),
    ...(held.gear > 0 ? [anchor.gear(held.rogue)] : []),
    ...held.items.map((item) => anchor.uses(item.card)),
  ].map((what) => ({ kind: "tally", what, spent }));
}

/**
 * The motions of backing out: everything that was held comes back at once, the
 * cards to the hand and the rest where it shows.
 */
export function planBack(held: HeldCosts): Plan {
  const cards = held.cards.map(
    (card): Motion => ({
      kind: "card",
      card,
      from: anchor.stage,
      to: anchor.hand(held.rogue),
      back: { from: false, to: false },
    }),
  );
  const motions = [...cards, ...tallies(held, false)];
  if (motions.length === 0) return { beats: [], holds: [] };
  const ms = Math.max(...motions.map(motionMs));
  return { beats: [{ motions, ms, at: 0 }], holds: [] };
}

/**
 * The motions that take the screen to `after` from what it showed before,
 * given what was logged in between. Motions come in beats, in the order of the
 * events; next to each other, motions of one kind share a beat (every rogue's
 * draw at Refresh, the cards given up from an opening hand), and each beat starts as
 * the one before it lands.
 *
 * `held` is what the action being built up to held on the screen before, and
 * holds on the one after. What was held and no longer is has been spent, which
 * no event says: that comes first, and the dice land with it.
 *
 * `inBox` is the cards played that the "now" box had on the screen before, and
 * has on the one after (`cardsInBox`), whatever pile the engine has put them
 * in. A card goes from the hand to the box, and to its pile only once the box
 * is done with it, first of all that follows. One already in the pile
 * comes out of it when the box takes it up again, last (Transmutation's test,
 * at the end of the turn it was played in).
 *
 * `phase` is the round's phase the strip showed as happening, and the one it
 * shows now: the light goes there where the log says the round did, so before
 * what the new phase does.
 *
 * The "now" box follows the same order: the card beside it is seen by itself
 * before the box says anything (`view/Motion.tsx` holds it back), and what came
 * of it is said once all of it has been seen.
 */
export function plan(
  events: readonly GameEvent[],
  after: GameState,
  held: { was: HeldCosts | null; now: HeldCosts | null } = { was: null, now: null },
  phase: { was: RoundPhase | null; now: RoundPhase | null } = { was: null, now: null },
  inBox: { was: readonly Uid[]; now: readonly Uid[] } = { was: [], now: [] },
): Plan {
  const beats: Beat[] = [];
  const holds: Hold[] = [];
  let group: string | null = null;
  /** The card motion already planned for a card that moves again. */
  const cards = new Map<Uid, { motion: Extract<Motion, { kind: "card" }>; beat: number }>();
  const defeated = new Map<Uid, boolean>();
  let strike: Extract<Motion, { kind: "strike" }> | null = null;
  /** How long before its blow lands each enemy's attacker starts to swing, or shoots: the enemy stands as it was until then. */
  const swings = new Map<string, number>();

  const add = (motion: Motion, kind: string): number => {
    let beat = beats.at(-1);
    if (!beat || kind !== group) {
      beat = { motions: [], ms: 0, at: 0 };
      beats.push(beat);
      group = kind;
    }
    if (motion.kind === "card") {
      // Cards out of one deck, or into it, go one after another.
      const deck = deckOf(motion);
      const ahead = beat.motions.filter((m) => m.kind === "card" && deck && deckOf(m) === deck);
      if (ahead.length > 0) motion.after = ahead.length * APART_MS;
    }
    beat.motions.push(motion);
    const after = motion.kind === "card" ? (motion.after ?? 0) : 0;
    beat.ms = Math.max(beat.ms, after + motionMs(motion));
    return beats.length - 1;
  };
  const hold = (name: string | null, beat: number, at: Hold["at"], after = 0) => {
    if (name === null || beat < 0) return;
    const next: Hold = { anchor: name, beat, at, ...(after > 0 && { after }) };
    const i = holds.findIndex((h) => h.anchor === name);
    const same = holds[i];
    // Held until the latest of what changes it.
    const later =
      !same ||
      beat > same.beat ||
      (beat === same.beat && (at === same.at ? after > (same.after ?? 0) : at === "end"));
    if (!same) holds.push(next);
    else if (later) holds[i] = next;
  };
  /** The last beat so far: a number that changes with no motion of its own changes when it lands. */
  const last = () => beats.length - 1;
  /** A card changed a roll already made: once it has landed, what it adds goes onto the total, then the outcome comes. */
  const reroll = (test: SkillTest) => {
    const added = addedTo(events, after, test);
    if (added === 0) return;
    hold(anchor.now, add({ kind: "fill", added }, "fill"), "start");
    add({ kind: "outcome" }, "outcome");
  };

  /** The "now" box goes on showing what it did until something new has turned up. */
  const holdNow = (beat: number) => {
    // A card leaving its stage is on its way already: the box is empty until then.
    const blank = done.length > 0;
    for (const name of NOW_PARTS)
      holds.push({ anchor: name, beat, at: "end", ...(blank && { blank }) });
  };

  /** Whether the log says itself where a card went. */
  const logged = (card: Uid) => events.some((e) => e.type === "cardMoved" && e.card === card);
  /** The cards the box is done with. One the rules have moved on since goes there straight from the box. */
  const done = inBox.was.filter((card) => !inBox.now.includes(card) && !logged(card));
  for (const card of done) {
    // Played for good (Cool Head), it goes out of the game: no pile has it.
    const pile = pileOf(zoneOf(after, card));
    const back = { from: false, to: false };
    hold(pile, add({ kind: "card", card, from: anchor.stage, to: pile, back }, SPEND), "end");
  }
  const spent = held.was && held.was.since !== held.now?.since ? held.was : null;
  if (spent) for (const motion of tallies(spent, true)) add(motion, SPEND);

  /** The objectives settled, each with the beat that shows what settled it. */
  const settled: (Omit<Settled, "at"> & { beat: number })[] = [];
  /** The event with which the round came to the phase it is in now. */
  const turning =
    phase.was && phase.now && phase.was !== phase.now
      ? events.findLast((e) => e.type === "phase" || e.type === "threatStep")
      : undefined;

  /** How long before a beat the card that brings it about is seen by itself. */
  const leads = new Map<number, number>();
  /** The encounter deck comes on as the light reaches Encounters, and goes as it leaves. */
  const deckMoves = (phase.was === "encounters") !== (phase.now === "encounters");
  const moveDeck = () => {
    if (deckMoves) add({ kind: "deck", on: phase.now === "encounters" }, "phase");
  };
  if (!turning) moveDeck();
  /** A card pulled from the encounter deck: once it is out from behind the last. */
  const pulled = phase.was === "encounters" ? { after: DECK_MS.out } : {};

  /** An Alarm threshold was just reached: what comes into play next is its doing. */
  let threshold = false;
  /** The card just played from the hand, until it is put away. */
  let played: Uid | null = null;
  for (const e of events) {
    if (e === turning && phase.was && phase.now) {
      const wraps = phase.now === "refresh";
      const beat = add({ kind: "phase", from: phase.was, to: phase.now, wraps }, "phase");
      hold(anchor.phases, beat, "start");
      moveDeck();
    }
    switch (e.type) {
      case "played":
        played = e.card;
        break;
      case "objectiveSettled":
        settled.push({ objective: e.objective, standing: e.standing, beat: last() });
        break;
      case "cardMoved":
      case "cardCreated": {
        const from: Zone | null = e.type === "cardMoved" ? e.from : null;
        const to = e.type === "cardMoved" ? e.to : e.zone;
        const deck = from?.kind === "deck" || from?.kind === "encounterDeck";
        if (to.kind === "enemies") {
          const piece = anchor.enemy(e.card);
          const drawn = from?.kind === "encounterDeck" || cards.has(e.card);
          if (drawn && !cards.has(e.card)) {
            const motion: Extract<Motion, { kind: "card" }> = {
              kind: "card",
              card: e.card,
              from: anchor.encounterDeck,
              to: anchor.nowCard,
              back: { from: true, to: false },
              ...pulled,
            };
            cards.set(e.card, { motion, beat: add(motion, `drawn:${e.card}`) });
          }
          const beat = add({ kind: "enter", piece }, drawn ? `enter:${e.card}` : "enter");
          // Its card is read before it is met.
          if (drawn) leads.set(beat, CARD_FIRST_MS.brought);
          hold(piece, beat, "start");
          hold(anchor.enemies, beat, "start");
          // On its own, or it is told by the card or the room that reached the threshold.
          if (threshold && events[0]?.type === "alarmThreshold") holdNow(beat);
          threshold = false;
          if (from) hold(pileOf(from), beat, "start");
          break;
        }
        if (to.kind === "attached") {
          const piece = anchor.attachment(e.card);
          const beat = add({ kind: "enter", piece }, "enter");
          hold(piece, beat, "start");
          if (from) hold(pileOf(from), beat, "start");
          break;
        }
        if (from?.kind === "enemies") {
          const piece = anchor.enemy(e.card);
          const fall = defeated.get(e.card) ?? false;
          const beat = add({ kind: "leave", piece, fall }, "leave");
          hold(piece, beat, "start");
          hold(anchor.enemies, beat, "start");
          break;
        }
        // An encounter card is seen coming to the "now" box, which tells what becomes of it itself.
        if (!from || !(deck || OWN.has(from.kind) || OWN.has(to.kind))) break;
        const stays = inBox.now.includes(e.card);
        const already = cards.get(e.card);
        if (already && stays) break;
        if (already) {
          already.motion.to = zoneAnchor(to);
          already.motion.back.to = to.kind === "deck";
          hold(pileOf(to), already.beat, "end");
          break;
        }
        const shown = e.card === played && from.kind === "hand" && to.kind === "discard" && !stays;
        const motion: Extract<Motion, { kind: "card" }> = {
          kind: "card",
          card: e.card,
          from: zoneAnchor(from),
          to: stays ? anchor.stage : zoneAnchor(to),
          back: { from: deck, to: to.kind === "deck" },
          // Into a hand, into play or onto the stage, it is there to be read once it lands.
          ...(from.kind === "deck" &&
            !["hand", "inPlay", "resolving"].includes(to.kind) && { lost: true }),
          ...(shown && { played: true }),
          ...(from.kind === "encounterDeck" && pulled),
        };
        // Each encounter is its own, resolved before the next is drawn.
        const each = from.kind === "encounterDeck" ? `:${e.card}` : "";
        const beat = add(motion, `card:${from.kind}>${to.kind}${each}`);
        cards.set(e.card, { motion, beat });
        hold(pileOf(from), beat, "start", motion.after);
        if (!stays) hold(pileOf(to), beat, "end", shown ? HELD_UP_MS + PUT_DOWN_MS : 0);
        break;
      }
      case "shuffled":
        if (e.zone.kind === "deck") {
          const pile = anchor.deck(e.zone.rogue);
          hold(pile, add({ kind: "shuffle", pile }, "shuffle"), "start");
        }
        break;
      case "moved":
        add({ kind: "carry", piece: anchor.rogue(e.rogue) }, "carry");
        break;
      case "enemyMoved":
        add({ kind: "carry", piece: anchor.enemy(e.enemy) }, `carry:${e.enemy}`);
        break;
      case "revealed": {
        const room = anchor.room(e.cell);
        // Face down until it turns: the rogue walks into the unknown.
        const beat = add({ kind: "turn", room }, "turn");
        hold(room, beat, "start");
        holdNow(beat);
        break;
      }
      case "enemyAttacked":
        strike = {
          kind: "strike",
          piece: anchor.enemy(e.enemy),
          target: anchor.rogue(e.rogue),
          held: false,
        };
        // Whose blow it is, is seen first.
        leads.set(add(strike, `strike:${e.enemy}`), CARD_FIRST_MS.brought);
        break;
      case "damage":
      case "damagePrevented": {
        const piece = anchor.rogue(e.rogue);
        const amount = e.type === "damage" ? e.amount : 0;
        const beat = add({ kind: "hit", piece, amount }, "hit");
        hold(anchor.health(e.rogue), beat, "start");
        strike = null;
        break;
      }
      case "healed":
        hold(anchor.health(e.rogue), last(), "end");
        break;
      case "enemyDamaged": {
        const piece = anchor.enemy(e.enemy);
        const beat = add({ kind: "hit", piece, amount: e.amount }, "hit");
        const { swing } = struckWith(after, e.enemy);
        if (swing) {
          swings.set(piece, swing.lead);
          hold(piece, beat, "start");
        }
        break;
      }
      case "enemyDefeated": {
        defeated.set(e.enemy, e.killed);
        // The blow that defeats it is told by its fall alone.
        const beat = beats.at(-1);
        const only = beat?.motions.length === 1 ? beat.motions[0] : undefined;
        if (only?.kind === "hit" && only.piece === anchor.enemy(e.enemy)) {
          beats.pop();
          group = null;
        }
        break;
      }
      case "rolled":
        add({ kind: "dice", bonuses: testStatus(after, e.test).terms.length }, `dice:${e.test.id}`);
        add({ kind: "outcome" }, "outcome");
        break;
      case "testResolved":
        reroll(e.test);
        break;
      case "gear":
        // Gear that is only held is marked at once: it hasn't gone anywhere.
        if (e.rogue === held.now?.rogue && e.amount < 0) break;
        hold(anchor.gear(e.rogue), last(), "end");
        break;
      case "locks": {
        const locks = anchor.locks(e.cell);
        hold(locks, add({ kind: "locks", locks }, "locks"), "start");
        break;
      }
      case "alarm":
        hold(anchor.alarm, last(), "end");
        break;
      case "alarmThreshold":
        threshold = true;
        break;
      case "died":
      case "escaped": {
        const piece = anchor.rogue(e.rogue);
        hold(piece, add({ kind: "leave", piece, fall: e.type === "died" }, "leave"), "start");
        break;
      }
      default:
        break;
    }
  }
  for (const card of inBox.now) {
    if (inBox.was.includes(card) || logged(card)) continue;
    const pile = pileOf(zoneOf(after, card));
    const back = { from: false, to: false };
    hold(pile, add({ kind: "card", card, from: pile, to: anchor.stage, back }, "again"), "start");
  }
  // An attack whose blow waits on a window: the enemy stays at the rogue until it lands.
  const trigger = after.pending?.trigger;
  // A roll changed, and still open to an answer.
  if (trigger?.kind === "afterRoll") reroll(trigger.test);
  if (strike && trigger?.kind === "wouldTakeDamage" && trigger.source === "enemy") {
    strike.held = true;
  }
  if (beats.some((beat) => beat.motions.some((m) => m.kind !== "phase" && m.kind !== "deck"))) {
    holds.push({ anchor: anchor.nowDid, beat: last(), at: "end", blank: true });
  }
  // Each beat starts as the one before lands, after a rest where there is one, and after the swing of the blow it shows.
  beats.forEach((beat, i) => {
    const swing = Math.max(
      0,
      ...beat.motions.map((m) => ("piece" in m && swings.get(m.piece)) || 0),
    );
    const prev = beats[i - 1];
    const lead = (leads.get(i) ?? 0) + swing;
    if (!prev) {
      beat.at = lead;
      return;
    }
    const lunge = prev.motions.every((m) => m.kind === "strike");
    const outcome = beat.motions.every((m) => m.kind === "outcome");
    // Rolling is what spends what was held: the dice land as it goes. A card the box is only
    // done with holds nothing up, but a card taking its place there.
    const together =
      prev === beats[0] &&
      (spent !== null
        ? beat.motions.every((m) => m.kind === "dice")
        : done.length > 0 && !beat.motions.some((m) => m.kind === "card" && m.to === anchor.stage));
    const from = together ? prev.at : prev.at + prev.ms + (lunge || outcome ? 0 : REST_MS);
    beat.at = from + lead;
  });
  if (settled.length === 0) return { beats, holds };
  return {
    beats,
    holds,
    settled: settled.map(({ beat, ...card }) => {
      const cause = beats[beat];
      return { ...card, at: cause ? cause.at + cause.ms : 0 };
    }),
  };
}
