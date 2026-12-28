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
  type Uid,
  type Zone,
  zoneOf,
} from "@rogues/engine";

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
  /** The rogue's plate in the band, between their cards in play and their hand. */
  plate: (rogue: RogueId) => `plate:${rogue}`,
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
  /** The "now" box's stage. */
  stage: "stage",
  /** A roll in the "now" box: each of its dice, */
  die: "roll:die",
  /** its sum, and in it what only the dice decide (their values, the total), */
  rollSum: "roll:sum",
  rollFigure: "roll:figure",
  /** its bar: what fills it, and the dice's stretch of that, */
  rollBar: "roll:bar",
  rollFill: "roll:fill",
  rollDice: "roll:dice",
  /** its outcome, */
  outcome: "roll:outcome",
  /** and what is said of it: how it came out, what it did, why it matters, how to answer it. */
  rollSaid: "roll:said",
  /** The "now" box's parts: what this is, across its top; a roll under that; the stage and what is beside it; and what rests. */
  nowHead: "now:head",
  nowRoll: "now:roll",
  nowMain: "now:main",
  nowRest: "now:rest",
  /** In them, its title and the text of what is being resolved, */
  nowText: "now:text",
  /** and what that did. */
  nowDid: "now:did",
  /** The round strip's phases: the track they are joined into, and each of them. */
  phases: "phases",
  phase: (id: RoundPhase) => `phase:${id}`,
  /** An objective's mark in the summary. */
  objective: (id: string) => `objective:${id}`,
  /** The Alarm, in the strip. */
  alarm: "alarm",
  /** The round strip's count of the enemies that will attack. */
  enemies: "enemies",
  /** The round strip's Encounters phase, where encounter cards come from: their deck isn't on screen. */
  encounters: "phase:encounters",
} as const;

/**
 * How long each kind of motion takes, in milliseconds as designed: played at
 * the player's game speed (`scaled`). A beat lasts as long as its longest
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
  /** The dice landing in the "now" box, then filling the bar on to the roll's total. */
  dice: 1100,
  /** The bar filling further, when a card changes a roll already made. */
  fill: 600,
  /** A roll's outcome appearing. */
  outcome: 400,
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
 * before a roll's outcome: it comes as the bar settles it.
 */
export const REST_MS = 180;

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
  next: 110,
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
   * face down. `leaves`: it goes to `to` even while it is still shown elsewhere:
   * a card that was held goes to its pile while the "now" box still tells what
   * it did. `lost`: it left a deck to be neither held nor used, so it shows its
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
      leaves?: true;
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
  /** The dice of a roll landing in the "now" box, then filling its bar: what comes after waits for them. */
  | { kind: "dice" }
  /** The bar filling further, for a roll already made that a card just changed. */
  | { kind: "fill" }
  /** The outcome of a roll appearing, once its bar has settled it. */
  | { kind: "outcome" }
  /** A deck shaken as it's shuffled. */
  | { kind: "shuffle"; pile: string }
  /** A row of pips or a number that was partly held: what was held goes (`spent`), or comes back. */
  | { kind: "tally"; what: string; spent: boolean }
  /** A room's locks changing, once what changed them has been seen. */
  | { kind: "locks"; locks: string }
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
      return anchor.encounters;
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
 * Whether these events changed the total of a roll made before them: a card
 * among what the test has had since its dice landed was played in them.
 */
function changesRoll(events: readonly GameEvent[], after: GameState, test: SkillTest): boolean {
  const rolled = after.log.find((e) => e.type === "rolled" && e.test.id === test.id);
  if (rolled?.type !== "rolled" || events.includes(rolled)) return false;
  return test.boosts
    .slice(rolled.test.boosts.length)
    .some(
      (b) => b.card !== null && events.some((e) => e.type === "cardMoved" && e.card === b.card),
    );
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
  return first?.motions.every((m) => m.kind === "phase") ? first.ms : 0;
}

/** The parts of the "now" box that change together as a new thing comes into it; its buttons aren't among them. */
const NOW_PARTS = [anchor.nowHead, anchor.nowRoll, anchor.nowMain, anchor.nowRest] as const;

/** The beat in which what was held is spent. */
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
 * no event says: that comes first, and the dice land with it. A card held now
 * goes to the "now" box, and to its pile only once it is spent.
 *
 * `phase` is the round's phase the strip showed as happening, and the one it
 * shows now: the light goes there where the log says the round did, so before
 * what the new phase does.
 *
 * The "now" box follows the same order: it says what a card or a room is once
 * that has turned up, and what came of it once all of it has been seen.
 */
export function plan(
  events: readonly GameEvent[],
  after: GameState,
  held: { was: HeldCosts | null; now: HeldCosts | null } = { was: null, now: null },
  phase: { was: RoundPhase | null; now: RoundPhase | null } = { was: null, now: null },
): Plan {
  const beats: Beat[] = [];
  const holds: Hold[] = [];
  let group: string | null = null;
  /** The card motion already planned for a card that moves again. */
  const cards = new Map<Uid, { motion: Extract<Motion, { kind: "card" }>; beat: number }>();
  const defeated = new Map<Uid, boolean>();
  let strike: Extract<Motion, { kind: "strike" }> | null = null;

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
  /** A card changed a roll already made: the bar fills further once the card has landed, then the outcome comes, then what is said of it. */
  const reroll = (test: SkillTest) => {
    if (!changesRoll(events, after, test)) return;
    const fill = add({ kind: "fill" }, "fill");
    hold(anchor.rollSum, fill, "start");
    hold(anchor.rollBar, fill, "start");
    const outcome = add({ kind: "outcome" }, "outcome");
    hold(anchor.outcome, outcome, "start");
    holds.push({ anchor: anchor.rollSaid, beat: outcome, at: "end", blank: true });
  };

  /** The "now" box goes on showing what it did until something new has turned up. */
  const holdNow = (beat: number) => {
    // A card leaving its stage is on its way already: the box is empty until then.
    const blank = spent !== null && spent.cards.length > 0;
    for (const name of NOW_PARTS)
      holds.push({ anchor: name, beat, at: "end", ...(blank && { blank }) });
  };

  const spent = held.was && held.was.since !== held.now?.since ? held.was : null;
  if (spent) {
    for (const card of spent.cards) {
      const zone = zoneOf(after, card);
      const pile = pileOf(zone);
      // Played for good (Cool Head), it goes out of the game; anywhere else, it is shown there.
      if (!pile && zone.kind !== "removed") continue;
      const back = { from: false, to: false };
      hold(
        pile,
        add({ kind: "card", card, from: anchor.stage, to: pile, back, leaves: true }, SPEND),
        "end",
      );
    }
    for (const motion of tallies(spent, true)) add(motion, SPEND);
  }

  /** The objectives settled, each with the beat that shows what settled it. */
  const settled: (Omit<Settled, "at"> & { beat: number })[] = [];
  /** The event with which the round came to the phase it is in now. */
  const turning =
    phase.was && phase.now && phase.was !== phase.now
      ? events.findLast((e) => e.type === "phase" || e.type === "threatStep")
      : undefined;

  /** An Alarm threshold was just reached: what comes into play next is its doing. */
  let threshold = false;
  /** The card just played from the hand, until it is put away. */
  let played: Uid | null = null;
  for (const e of events) {
    if (e === turning && phase.was && phase.now) {
      const wraps = phase.now === "refresh";
      const beat = add({ kind: "phase", from: phase.was, to: phase.now, wraps }, "phase");
      hold(anchor.phases, beat, "start");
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
          const beat = add({ kind: "enter", piece }, "enter");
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
        const stays = held.now?.cards.includes(e.card) ?? false;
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
        };
        // Each encounter is its own, resolved before the next is drawn.
        const each = from.kind === "encounterDeck" ? `:${e.card}` : "";
        const beat = add(motion, `card:${from.kind}>${to.kind}${each}`);
        cards.set(e.card, { motion, beat });
        if (from.kind === "encounterDeck") {
          holds.push({ anchor: anchor.nowText, beat, at: "end", blank: true });
        }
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
        add(strike, `strike:${e.enemy}`);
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
      case "enemyDamaged":
        add({ kind: "hit", piece: anchor.enemy(e.enemy), amount: e.amount }, "hit");
        break;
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
        add({ kind: "dice" }, `dice:${e.test.id}`);
        {
          const outcome = add({ kind: "outcome" }, "outcome");
          hold(anchor.outcome, outcome, "start");
          holds.push({ anchor: anchor.rollSaid, beat: outcome, at: "start", blank: true });
        }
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
  // An attack whose blow waits on a window: the enemy stays at the rogue until it lands.
  const trigger = after.pending?.trigger;
  // A roll changed, and still open to an answer.
  if (trigger?.kind === "afterRoll") reroll(trigger.test);
  if (strike && trigger?.kind === "wouldTakeDamage" && trigger.source === "enemy") {
    strike.held = true;
  }
  if (beats.some((beat) => beat.motions.some((m) => m.kind !== "phase"))) {
    holds.push({ anchor: anchor.nowDid, beat: last(), at: "end", blank: true });
  }
  // Each beat starts as the one before lands, after a rest where there is one.
  beats.forEach((beat, i) => {
    const prev = beats[i - 1];
    if (!prev) return;
    const lunge = prev.motions.every((m) => m.kind === "strike");
    const outcome = beat.motions.every((m) => m.kind === "outcome");
    // Rolling is what spends what was held: the dice land as it goes.
    const together =
      spent !== null && prev === beats[0] && beat.motions.every((m) => m.kind === "dice");
    beat.at = together ? prev.at : prev.at + prev.ms + (lunge || outcome ? 0 : REST_MS);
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
