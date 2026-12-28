/**
 * How the screen moves from what it showed to what it shows next: the motions
 * planned from what was logged in between. Playing them on the page is
 * `view/Motion.tsx`'s.
 */
import {
  type Game,
  type GameEvent,
  heldCosts,
  type Option,
  type Uid,
  type Zone,
} from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  endTurn,
  newGame,
  onlyAnswer,
  passWindows,
  pending,
  type TestSetup,
} from "../../../../packages/engine/src/testing.ts";
import { cardsInBox } from "./held.ts";
import {
  APART_MS,
  anchor,
  CARD_FIRST_MS,
  DECK_MS,
  HELD_UP_MS,
  leadMs,
  MOTION_MS,
  type Motion,
  type Plan,
  PUT_DOWN_MS,
  plan,
  planBack,
  planMs,
  REST_MS,
  SETTLED_MS,
  settledMs,
  settledTimes,
} from "./motions.ts";
import { rollTimes } from "./rollPlay.ts";
import { kindOf, playback, type StepShown, stepShown } from "./steps.ts";

function recorded(setup: TestSetup = {}): Game {
  const game = newGame(setup);
  game.record = true;
  return game;
}

/** Plans what a few commands logged, as the screen would see it from before them. */
function planned(game: Game, act: () => void): Plan {
  const from = game.state.log.length;
  const shown = () => ({ state: game.state, held: heldCosts(game), step: null });
  const was = shown();
  const inBox = cardsInBox(was);
  act();
  const now = shown();
  return plan(game.state.log.slice(from), game.state, { was: was.held, now: now.held }, undefined, {
    was: inBox,
    now: cardsInBox(now),
  });
}

/** Each beat as the kinds of its motions. */
const kinds = (p: Plan) => p.beats.map((b) => b.motions.map((m) => m.kind));
const only = <K extends Motion["kind"]>(p: Plan, kind: K) =>
  p.beats
    .flatMap((b) => b.motions)
    .filter((m): m is Extract<Motion, { kind: K }> => m.kind === kind);

/** The uid of a card in a rogue's hand, by its id. */
function inHand(game: Game, rogue: string, defId: string): Uid {
  const hand = game.state.rogues.find((r) => r.id === rogue)?.hand ?? [];
  const uid = hand.find((u) => game.state.cards[u]?.defId === defId);
  if (uid === undefined) throw new Error(`No ${defId} in ${rogue}'s hand`);
  return uid;
}

/** Plays a card from hand by its option, whatever its id. */
function playCard(game: Game, rogue: string, uid: Uid, kind = "play"): void {
  const option = pending(game).options.find((o) => o.card === uid && o.kind === kind);
  if (!option) throw new Error(`No ${kind} for card ${uid}`);
  game.choose(rogue, option.id);
}

describe("a card", () => {
  it("drawn comes from the deck face down and lands face up in the hand; the deck's count drops as it leaves", () => {
    const game = recorded();
    const p = planned(game, () => game.choose("spider", "draw"));
    expect(kinds(p)).toEqual([["card"]]);
    const [card] = only(p, "card");
    expect(card).toMatchObject({
      from: anchor.deck("spider"),
      to: anchor.hand("spider"),
      back: { from: true, to: false },
    });
    expect(p.holds).toContainEqual({ anchor: anchor.deck("spider"), beat: 0, at: "start" });
  });

  it("played goes to the discard pile, whose count and the gear it gave change as it lands", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "hidden-cache" });
    const uid = inHand(game, "spider", "hidden-cache");
    const p = planned(game, () => playCard(game, "spider", uid));
    const [card] = only(p, "card");
    expect(card).toMatchObject({
      card: uid,
      from: anchor.hand("spider"),
      to: anchor.discard("spider"),
      played: true,
    });
    // It is held up for everyone to read first, and only then goes to the pile.
    const after = HELD_UP_MS + PUT_DOWN_MS;
    expect(p.holds).toEqual(
      expect.arrayContaining([
        { anchor: anchor.discard("spider"), beat: 0, at: "end", after },
        { anchor: anchor.gear("spider"), beat: 0, at: "end" },
      ]),
    );
  });

  it("put into play goes to the cards in play", () => {
    const game = recorded();
    game.debug({ op: "setGear", rogue: "spider", value: 10 });
    const uid = inHand(game, "spider", "crowbar");
    const p = planned(game, () => playCard(game, "spider", uid));
    expect(only(p, "card")).toMatchObject([{ card: uid, to: anchor.inPlay("spider") }]);
  });

  it("scrapped goes to the discard pile, and its gear comes as it lands", () => {
    const game = recorded();
    const uid = inHand(game, "spider", "shiv");
    const p = planned(game, () => playCard(game, "spider", uid, "scrap"));
    expect(only(p, "card")).toMatchObject([{ card: uid, to: anchor.discard("spider") }]);
    expect(p.holds).toContainEqual({ anchor: anchor.gear("spider"), beat: 0, at: "end" });
  });

  it("replacing an opening hand comes in the rules' order: the new cards, the old to the deck, the shuffle", () => {
    const game = recorded({ opening: true });
    const given = game.state.rogues[0]?.hand.slice(0, 2) ?? [];
    const p = planned(game, () => game.choose("spider", "replace", given));
    expect(kinds(p).map((beat) => [beat[0], beat.length])).toEqual([
      ["card", 2],
      ["card", 2],
      ["shuffle", 1],
    ]);
    expect(only(p, "card").map((m) => m.to)).toEqual([
      anchor.hand("spider"),
      anchor.hand("spider"),
      anchor.deck("spider"),
      anchor.deck("spider"),
    ]);
    expect(only(p, "card").slice(2)).toMatchObject([
      { back: { to: true } },
      { back: { to: true } },
    ]);
  });
});

describe("cards leaving a deck", () => {
  it("to the discard pile, go one after another, face up, and each pile's count follows them", () => {
    const game = recorded({ encounters: ["crack-under-pressure", "heightened-security"] });
    endTurn(game);
    endTurn(game);
    game.debug({ op: "forceDice", values: [1, 2] });
    const deck = game.state.rogues[0]?.deck.slice(-3).reverse() ?? [];
    const from = game.state.log.length;
    game.choose("spider", "roll");
    // As far as the card's own step goes: Refresh draws from the deck after it.
    const events = game.state.log.slice(from);
    const own = events.slice(
      0,
      events.findIndex((e) => e.type === "encounterResolved"),
    );
    const p = plan(own, game.state);
    const lost = only(p, "card").filter((m) => m.lost);
    expect(lost).toEqual(
      deck.map((card, i) => ({
        kind: "card",
        card,
        from: anchor.deck("spider"),
        to: anchor.discard("spider"),
        back: { from: true, to: false },
        lost: true,
        ...(i > 0 && { after: i * APART_MS }),
      })),
    );
    const beat = p.beats.findIndex((b) => b.motions.includes(lost[0] as Motion));
    expect(p.beats[beat]?.ms).toBe(2 * APART_MS + MOTION_MS.lost);
    expect(p.holds).toEqual(
      expect.arrayContaining([
        { anchor: anchor.deck("spider"), beat, at: "start", after: 2 * APART_MS },
        { anchor: anchor.discard("spider"), beat, at: "end" },
      ]),
    );
  });

  // Every zone there is: a new one fails to compile here until it is listed.
  const ZONES: Record<Zone["kind"], Zone> = {
    deck: { kind: "deck", rogue: "lydia" },
    hand: { kind: "hand", rogue: "spider" },
    discard: { kind: "discard", rogue: "spider" },
    inPlay: { kind: "inPlay", rogue: "spider" },
    encounterDeck: { kind: "encounterDeck" },
    encounterDiscard: { kind: "encounterDiscard" },
    resolving: { kind: "resolving" },
    setAside: { kind: "setAside" },
    enemies: { kind: "enemies", cell: "B1" },
    attached: { kind: "attached", cell: "B1" },
    removed: { kind: "removed", rogue: "spider" },
  };
  const moving = (from: Zone, to: Zone) => {
    const game = newGame();
    const card = game.state.rogues[0]?.deck.at(-1) ?? -1;
    const event: GameEvent = { type: "cardMoved", card, from, to };
    return { card, motions: plan([event], game.state).beats.flatMap((b) => b.motions) };
  };
  const shows = (m: Motion, card: Uid) =>
    (m.kind === "card" && m.card === card) ||
    (m.kind === "enter" && [anchor.enemy(card), anchor.attachment(card)].includes(m.piece));

  it("are seen to move, wherever they go", () => {
    for (const from of [{ kind: "deck", rogue: "spider" }, ZONES.encounterDeck] as const) {
      for (const to of Object.values(ZONES)) {
        if (from.kind === to.kind && from.kind === "encounterDeck") continue;
        const { card, motions } = moving(from, to);
        const where = `${from.kind} to ${to.kind}`;
        // An enemy is seen as its card before it comes in as its token.
        const seen = from.kind === "encounterDeck" && to.kind === "enemies" ? 2 : 1;
        expect(motions.filter((m) => shows(m, card)).length, where).toBe(seen);
        const [motion] = motions;
        // It comes out of its deck, face down.
        if (motion?.kind === "card") {
          expect(motion.from, where).toBe(
            from.kind === "deck" ? anchor.deck("spider") : anchor.encounterDeck,
          );
          expect(motion.back.from, where).toBe(true);
        }
      }
    }
  });

  it("and cards entering a rogue's deck are too", () => {
    for (const from of Object.values(ZONES)) {
      // An enemy leaving the map is told by its token.
      if (from.kind === "enemies") continue;
      const { card, motions } = moving(from, { kind: "deck", rogue: "spider" });
      expect(motions.filter((m) => shows(m, card)).length, from.kind).toBe(1);
    }
  });
});

describe("what an action being built up to costs", () => {
  /** Chokehold in Spider's hand, with a guard to use it on: an action, its gear and the card. */
  function chokehold(): { game: Game; uid: Uid } {
    const game = recorded();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    return { game, uid: inHand(game, "spider", "chokehold") };
  }
  const answer = (game: Game) => {
    const [first] = pending(game).options;
    if (!first) throw new Error("No answer");
    game.choose("spider", first.id);
  };

  it("is held as it is chosen: the card goes to the box and not to its pile, and the gear is marked at once", () => {
    const { game, uid } = chokehold();
    const p = planned(game, () => playCard(game, "spider", uid));
    expect(p.beats.flatMap((b) => b.motions)).toMatchObject([
      { kind: "card", card: uid, from: anchor.hand("spider"), to: anchor.stage },
    ]);
    // Nothing of the game waits for it to land, only what the box says.
    expect(p.holds).toEqual([{ anchor: anchor.nowDid, beat: 0, at: "end", blank: true }]);
  });

  it("stays held while it asks more: answering which enemy spends nothing", () => {
    const { game, uid } = chokehold();
    playCard(game, "spider", uid);
    const p = planned(game, () => answer(game));
    expect(pending(game).kind).toBe("test");
    expect(p.beats).toEqual([]);
  });

  it("is spent as the dice land: the action and the gear go, and the card stays with its roll", () => {
    const { game, uid } = chokehold();
    playCard(game, "spider", uid);
    answer(game);
    const p = planned(game, () => game.choose("spider", "roll"));
    const [spend, dice] = p.beats;
    expect(spend?.motions).toEqual([
      { kind: "tally", what: anchor.actions("spider"), spent: true },
      { kind: "tally", what: anchor.gear("spider"), spent: true },
    ]);
    expect(dice).toMatchObject({ motions: [{ kind: "dice" }], at: spend?.at });
  });

  it("goes out of sight when it is a card spent for good, and the cards it shuffles back follow it", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    game.debug({ op: "discardCard", rogue: "spider", defId: "crowbar" });
    const uid = inHand(game, "spider", "cool-head");
    playCard(game, "spider", uid);
    // Whose pile, if it asks, then the card.
    if (!pending(game).options.some((o) => o.pick)) answer(game);
    const option = pending(game).options.find((o) => o.pick);
    if (!option) throw new Error("Nothing to shuffle back");
    const p = planned(game, () => game.choose("spider", option.id, option.pick?.slice(0, 1)));
    expect(only(p, "card")).toMatchObject([
      { card: uid, from: anchor.stage, to: null },
      { from: anchor.discard("spider"), to: anchor.deck("spider"), back: { to: true } },
    ]);
  });

  it("comes back when it is backed out of: the card to the hand, the rest where it shows", () => {
    const { game, uid } = chokehold();
    playCard(game, "spider", uid);
    const held = heldCosts(game);
    if (!held) throw new Error("Nothing held");
    const { beats, holds } = planBack(held);
    expect(holds).toEqual([]);
    expect(beats).toMatchObject([
      {
        motions: [
          { kind: "card", card: uid, from: anchor.stage, to: anchor.hand("spider") },
          { kind: "tally", what: anchor.actions("spider"), spent: false },
          { kind: "tally", what: anchor.gear("spider"), spent: false },
        ],
      },
    ]);
  });
});

describe("a card played, in the box and then in its pile", () => {
  type Trip = { at: string; card: string; from: string | null; to: string | null };

  /**
   * Every trip of a card between the box and a pile, over what the screen
   * shows one thing after another: each step of a command (by its kind), and
   * then the game as it stands ("now").
   */
  function trips(game: Game, act: () => void): Trip[] {
    const from = game.state.log.length;
    let was = { state: game.snapshot(), held: heldCosts(game), step: null as StepShown | null };
    act();
    const { steps } = playback(game, from);
    const screens = [
      ...steps.map((s, i) => ({ state: s.state, held: null, step: stepShown(i, s) })),
      { state: game.snapshot(), held: heldCosts(game), step: null },
    ];
    return screens.flatMap((now) => {
      const p = plan(
        now.state.log.slice(was.state.log.length),
        now.state,
        { was: was.held, now: now.held },
        undefined,
        { was: cardsInBox(was), now: cardsInBox(now) },
      );
      was = now;
      return only(p, "card")
        .filter((m) => m.from === anchor.stage || m.to === anchor.stage)
        .map((m) => ({
          at: now.step ? kindOf(now.step) : "now",
          card: game.state.cards[m.card]?.defId ?? "",
          from: m.from,
          to: m.to,
        }));
    });
  }

  const choose = (game: Game, find: (o: Option) => boolean) => {
    const option = pending(game).options.find(find);
    if (!option) throw new Error("No such answer");
    game.choose(option.player, option.id);
  };
  const roll = (game: Game) => choose(game, (o) => o.kind === "roll");

  /** Spider's Chokehold on a guard, waiting for its roll. */
  function choking(dice: number[]): Game {
    const game = recorded();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.debug({ op: "forceDice", values: dice });
    playCard(game, "spider", inHand(game, "spider", "chokehold"));
    choose(game, (o) => o.enemy !== undefined);
    return game;
  }
  const toPile = (at: string, card: string, rogue = "spider"): Trip => ({
    at,
    card,
    from: anchor.stage,
    to: anchor.discard(rogue),
  });

  it("goes once the last thing it asks is answered: Chokehold after the guard is spared or not", () => {
    const game = choking([6, 6]);
    expect(trips(game, () => roll(game))).toEqual([]);
    expect(pending(game).kind).toBe("choice");
    expect(trips(game, () => choose(game, () => true))).toEqual([toPile("now", "chokehold")]);
  });

  it("goes as the result comes to rest when it asks nothing more: Chokehold that misses", () => {
    const game = choking([1, 1]);
    expect(trips(game, () => roll(game))).toEqual([toPile("now", "chokehold")]);
  });

  it("goes when the roll is done with, for a boost: before the card that asks on", () => {
    const game = choking([6, 6]);
    const skillful = inHand(game, "spider", "skillful");
    expect(trips(game, () => playCard(game, "spider", skillful))).toEqual([
      { at: "now", card: "skillful", from: anchor.hand("spider"), to: anchor.stage },
    ]);
    expect(trips(game, () => roll(game))).toEqual([toPile("now", "skillful")]);
    expect(trips(game, () => choose(game, () => true))).toEqual([toPile("now", "chokehold")]);
  });

  it("goes when its effect ends: Blood Lance, through what it does and its dice", () => {
    const game = recorded({ rogues: ["whisper", "lydia"] });
    game.debug({ op: "setGear", rogue: "whisper", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "forceDice", values: [1, 2] });
    playCard(game, "whisper", inHand(game, "whisper", "blood-lance"));
    choose(game, (o) => o.enemy !== undefined);
    expect(playback(game, 0).steps).toEqual([]);
    expect(trips(game, () => roll(game))).toEqual([toPile("now", "blood-lance", "whisper")]);
  });

  it("comes out of its pile for a roll that falls due later, and goes back: Transmutation", () => {
    const game = recorded({ rogues: ["grav", "spider"] });
    game.debug({ op: "forceDice", values: [1, 2] });
    playCard(game, "grav", inHand(game, "grav", "transmutation"));
    expect(cardsInBox({ state: game.state, held: heldCosts(game), step: null })).toEqual([]);
    expect(trips(game, () => endTurn(game))).toEqual([
      { at: "now", card: "transmutation", from: anchor.discard("grav"), to: anchor.stage },
    ]);
    expect(trips(game, () => roll(game))).toEqual([toPile("now", "transmutation", "grav")]);
  });

  it("goes as it moves its rogue, whatever the room then asks: Quick into a room that rolls", () => {
    // Trapped Hallway is at B2.
    const game = recorded();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    playCard(game, "spider", inHand(game, "spider", "quick"));
    const quick = trips(game, () => choose(game, (o) => o.cell === "B2"));
    expect(pending(game).trigger?.kind).toBe("beforeTest");
    expect(quick.map(({ card, to }) => ({ card, to }))).toEqual([
      { card: "quick", to: anchor.discard("spider") },
    ]);
  });

  it("holds nothing up as it goes from a roll: what the roll did starts with it", () => {
    const game = choking([3, 5]);
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    const from = game.state.log.length;
    roll(game);
    const { state } = game;
    const rolled = game.state.log.findIndex((e, i) => i >= from && e.type === "rolled");
    const uid = state.log.flatMap((e) => (e.type === "played" ? [e.card] : [])).at(-1) ?? -1;
    const p = plan(state.log.slice(rolled + 1), state, { was: null, now: null }, undefined, {
      was: [uid],
      now: [],
    });
    expect(kinds(p)[0]).toEqual(["card"]);
    expect(p.beats[1]?.at).toBe(0);
  });
});

describe("pieces on the map", () => {
  it("a rogue moving into a room that turns over walks in, the room turns, then what its On Reveal brought arrives", () => {
    // Patrol Route, which brings in an Imperial Guard, lies face down at C2.
    const passages = ["trapped-hallway", "empty-hall", "patrol-route", "sudden-portcullis"];
    const game = recorded({ pools: { passages: [...passages, ...passages] } });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "reveal", cell: "B2" });
    game.choose("spider", "move:B2");
    const p = planned(game, () => game.choose("spider", "move:C2"));
    expect(kinds(p)).toEqual([["carry"], ["turn"], ["enter"]]);
    const guard = game.state.enemies.find((e) => e.location === "C2");
    if (!guard) throw new Error("No guard came in");
    // The room keeps its back until it turns; the guard isn't there until it arrives.
    expect(p.holds).toEqual(
      expect.arrayContaining([
        { anchor: anchor.room("C2"), beat: 1, at: "start" },
        { anchor: anchor.enemy(guard.uid), beat: 2, at: "start" },
      ]),
    );
  });

  it("the box says what a room is once it has turned, and what it did once that has been seen", () => {
    const passages = ["trapped-hallway", "empty-hall", "patrol-route", "sudden-portcullis"];
    const game = recorded({ pools: { passages: [...passages, ...passages] } });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "reveal", cell: "B2" });
    game.choose("spider", "move:B2");
    const p = planned(game, () => game.choose("spider", "move:C2"));
    expect(kinds(p)).toEqual([["carry"], ["turn"], ["enter"]]);
    for (const part of [anchor.now, anchor.nowCard]) {
      expect(p.holds).toContainEqual({ anchor: part, beat: 1, at: "end" });
    }
    expect(p.holds).toContainEqual({ anchor: anchor.nowDid, beat: 2, at: "end", blank: true });
  });

  it("an encounter's card comes from the deck to its place by the box, is read, and only then does what it did", () => {
    const game = recorded({ encounters: ["imperial-guard", "heightened-security"] });
    endTurn(game);
    const from = game.state.log.length;
    endTurn(game);
    // The first encounter alone, as its own step shows it.
    const drawn = game.updates.findIndex((u) => u.event.type === "encounterDrawn");
    const done = game.updates.findIndex((u) => u.event.type === "encounterResolved");
    const last = game.updates[done];
    if (!last) throw new Error("No encounter resolved");
    expect(game.state.log.indexOf(last.event)).toBeGreaterThan(from);
    const events = game.updates.slice(drawn, done + 1).map((u) => u.event);
    const p = plan(events, last.state);
    expect(kinds(p)).toEqual([["card"], ["enter"]]);
    const [card] = only(p, "card");
    expect(card).toMatchObject({
      from: anchor.encounterDeck,
      to: anchor.stage,
      back: { from: true, to: false },
    });
    // Once it lies face up, it is seen by itself before the guard comes in.
    expect(p.beats[0]?.ms).toBe(MOTION_MS.pull);
    expect(p.beats[1]?.at).toBe(MOTION_MS.pull + REST_MS + CARD_FIRST_MS.brought);
    expect(p.holds).toContainEqual({ anchor: anchor.nowDid, beat: 1, at: "end", blank: true });
  });

  it("an enemy defeated stays until the dice have landed, then falls", () => {
    const game = recorded();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "forceDice", values: [6, 6, 6, 6] });
    const enemy = game.state.enemies[0]?.uid ?? -1;
    const attack = () => {
      const option = pending(game).options.find((o) => o.kind === "attack");
      if (!option) throw new Error("No attack offered");
      game.choose("spider", option.id);
    };
    // Its first wound, then the blow that defeats it.
    attack();
    game.choose("spider", "roll");
    attack();
    const p = planned(game, () => game.choose("spider", "roll"));
    // The action goes as the dice land.
    expect(kinds(p).flat()).toEqual(["tally", "dice", "outcome", "leave"]);
    expect(only(p, "leave")).toEqual([{ kind: "leave", piece: anchor.enemy(enemy), fall: true }]);
    const leaving = kinds(p).findIndex((beat) => beat.includes("leave"));
    expect(p.holds).toContainEqual({ anchor: anchor.enemy(enemy), beat: leaving, at: "start" });
  });

  it("a roll's outcome comes once each thing added has gone onto the dice, one at a time", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    const p = planned(game, () => game.choose("spider", "roll"));
    // What the action held goes with the dice, and holds up neither them nor the outcome.
    expect(kinds(p).slice(0, 3)).toEqual([["tally"], ["dice"], ["outcome"]]);
    expect(only(p, "dice")).toEqual([{ kind: "dice", bonuses: 1 }]);
    expect(p.beats.slice(0, 3).map((beat) => beat.at)).toEqual([0, 0, rollTimes(1).outcome]);
  });

  it("a card that changes a roll lands, then goes onto the total, then the outcome changes and what it did is told", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "all-according-to-plan" });
    game.debug({ op: "forceDice", values: [2, 2] });
    game.choose("spider", "pickLock:B1");
    game.choose("spider", "roll");
    const uid = inHand(game, "spider", "all-according-to-plan");
    const p = planned(game, () => playCard(game, "spider", uid));
    expect(kinds(p)).toEqual([["card"], ["fill"], ["outcome"], ["locks"]]);
    // The room keeps its locks until the roll that removed them has come out, then shows them change.
    expect(p.holds).toContainEqual({ anchor: anchor.locks("B1"), beat: 3, at: "start" });
    expect(p.beats[2]?.at).toBe((p.beats[1]?.at ?? 0) + MOTION_MS.fill);
    expect(p.holds).toEqual(
      expect.arrayContaining([
        // The roll as it was, until the card is on it.
        { anchor: anchor.now, beat: 1, at: "start" },
        { anchor: anchor.nowDid, beat: 3, at: "end", blank: true },
      ]),
    );
  });

  it("a roll nobody changes has no motion of its own once it has landed", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "all-according-to-plan" });
    game.debug({ op: "forceDice", values: [2, 2] });
    game.choose("spider", "pickLock:B1");
    game.choose("spider", "roll");
    expect(planned(game, () => game.choose("spider", "pass:spider")).beats).toEqual([]);
  });

  it("an enemy's attack lunges at the rogue, and the health changes when the blow lands", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const enemy = game.state.enemies[0]?.uid ?? -1;
    endTurn(game);
    const p = planned(game, () => endTurn(game));
    const strike = only(p, "strike")[0];
    expect(strike).toEqual({
      kind: "strike",
      piece: anchor.enemy(enemy),
      target: anchor.rogue("spider"),
      held: false,
    });
    const hit = kinds(p).findIndex((beat) => beat.includes("hit"));
    expect(kinds(p)[hit - 1]).toEqual(["strike"]);
    expect(p.holds).toContainEqual({ anchor: anchor.health("spider"), beat: hit, at: "start" });
  });

  it("an attack whose blow waits on a window keeps the enemy at the rogue", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    const p = planned(game, () => game.choose("lydia", "endTurn"));
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(only(p, "strike").at(-1)).toMatchObject({ target: anchor.rogue("lydia"), held: true });
    // When it lands, it lands as a blow.
    const after = planned(game, () => game.choose("lydia", "pass:lydia"));
    expect(kinds(after)[0]).toEqual(["hit"]);
  });
});

describe("a blow with a swing or a shot before it", () => {
  /** What the screen shows once the dice of an attack with a weapon have landed. */
  function struck(weapon: string): { p: Plan; piece: string } {
    const game = recorded({ dice: [6, 6] });
    game.debug({ op: "setGear", rogue: "spider", value: 10 });
    game.debug({ op: "giveCard", rogue: "spider", defId: weapon });
    playCard(game, "spider", inHand(game, "spider", weapon));
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.choose("spider", `ability:${game.state.rogues[0]?.inPlay[0]?.uid}:attack`);
    if (pending(game).kind === "choice") onlyAnswer(game);
    passWindows(game);
    const rolled = game.state.log.findLastIndex((e) => e.type === "rolled");
    return {
      p: plan(game.state.log.slice(rolled + 1), game.state),
      piece: anchor.enemy(game.state.enemies[0]?.uid ?? game.state.defeated[0] ?? -1),
    };
  }

  it.each([
    ["hand-crossbow", "hit", 726],
    ["rusty-sword", "leave", 160],
  ])("leaves time for it, the enemy as it was until then: %s", (weapon, kind, lead) => {
    const { p, piece } = struck(weapon);
    expect(kinds(p)[0]).toEqual([kind]);
    expect(p.beats[0]?.at).toBe(lead);
    expect(p.holds).toContainEqual({ anchor: piece, beat: 0, at: "start" });
  });

  it("is waited for only then: the Shiv's lands at once", () => {
    expect(struck("shiv").p.beats[0]?.at).toBe(0);
  });
});

describe("the round's phases", () => {
  const events = (...list: GameEvent[]) => list;
  const { state } = newGame();
  const none = { was: null, now: null };

  it("the light goes to the next phase before what that phase does, and nothing else waits longer for it", () => {
    const p = plan(
      events(
        { type: "phase", phase: "threat" },
        { type: "threatStep", step: "move" },
        { type: "enemyMoved", enemy: 1, from: "A1", to: "B1" },
      ),
      state,
      none,
      { was: "turns", now: "move" },
    );
    expect(kinds(p)).toEqual([["phase"], ["carry"]]);
    expect(only(p, "phase")).toEqual([{ kind: "phase", from: "turns", to: "move", wraps: false }]);
    expect(leadMs(p)).toBe(MOTION_MS.phase);
    expect(p.beats[1]?.at).toBe(MOTION_MS.phase + REST_MS);
  });

  it("the Alarm rises as the light reaches it", () => {
    const p = plan(
      events({ type: "threatStep", step: "alarm" }, { type: "alarm", level: 3 }),
      state,
      none,
      { was: "attack", now: "alarm" },
    );
    expect(p.holds).toContainEqual({ anchor: anchor.alarm, beat: 0, at: "end" });
  });

  it("a new round begins at the start again", () => {
    const p = plan(events({ type: "phase", phase: "refresh" }), state, none, {
      was: "encounters",
      now: "refresh",
    });
    expect(only(p, "phase")).toMatchObject([{ wraps: true }]);
  });

  it("stays where it is while the phase goes on, and what comes first keeps the old phase lit", () => {
    const turn = events({ type: "turnStarted", rogue: "lydia" });
    expect(plan(turn, state, none, { was: "turns", now: "turns" }).beats).toEqual([]);
    const p = plan(
      events(
        { type: "enemyMoved", enemy: 1, from: "A1", to: "B1" },
        { type: "phase", phase: "threat" },
      ),
      state,
      none,
      { was: "turns", now: "move" },
    );
    expect(kinds(p)).toEqual([["carry"], ["phase"]]);
    expect(leadMs(p)).toBe(0);
    expect(p.holds).toContainEqual({ anchor: anchor.phases, beat: 1, at: "start" });
  });
});

describe("the encounter deck", () => {
  const none = { was: null, now: null };
  /** What a round's encounters log, a step at a time: Heightened Security for each rogue. */
  function encounters() {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    endTurn(game);
    endTurn(game);
    const at = game.updates.flatMap((u, i) => (u.event.type === "encounterResolved" ? [i] : []));
    const slice = (from: number, to: number) => {
      const last = game.updates[to];
      if (!last) throw new Error("No encounter resolved");
      return { events: game.updates.slice(from, to + 1).map((u) => u.event), state: last.state };
    };
    const [first = -1, second = -1] = at;
    const began = game.updates.findIndex(
      (u) => u.event.type === "threatStep" && u.event.step === "encounters",
    );
    return { first: slice(began, first), second: slice(first + 1, second) };
  }

  it("comes on as the round reaches Encounters, and the first card is pulled from it once it is there", () => {
    const { first } = encounters();
    const p = plan(first.events, first.state, none, { was: "alarm", now: "encounters" });
    expect(only(p, "deck")).toEqual([{ kind: "deck", on: true }]);
    expect(kinds(p)[0]).toEqual(["phase", "deck"]);
    expect(only(p, "card")[0]).toMatchObject({ from: anchor.encounterDeck, to: anchor.stage });
    expect(p.beats[1]?.at).toBe(leadMs(p) + REST_MS);
  });

  it("stays between two draws, and comes out from behind the last card before the next is pulled", () => {
    const { second } = encounters();
    const p = plan(second.events, second.state, none, { was: "encounters", now: "encounters" });
    expect(only(p, "deck")).toEqual([]);
    expect(only(p, "card")[0]).toMatchObject({ from: anchor.encounterDeck, after: DECK_MS.out });
  });

  it("goes as the round moves on", () => {
    const { state } = newGame();
    const refresh: GameEvent[] = [{ type: "phase", phase: "refresh" }];
    const p = plan(refresh, state, none, { was: "encounters", now: "refresh" });
    expect(only(p, "deck")).toEqual([{ kind: "deck", on: false }]);
  });
});

describe("an objective settled", () => {
  /** Spider kills an Imperial Official, a human enemy. */
  function humanKilled(): Plan {
    const game = recorded();
    game.debug({ op: "spawnEnemy", defId: "imperial-official", cell: "B1" });
    game.debug({ op: "forceDice", values: [6, 6] });
    const attack = pending(game).options.find((o) => o.kind === "attack");
    if (!attack) throw new Error("No attack");
    game.choose("spider", attack.id);
    return planned(game, () => game.choose("spider", "roll"));
  }

  it("shows its card once what settled it has been seen, and nothing waits for the card", () => {
    const p = humanKilled();
    const fall = p.beats.find((b) => b.motions.some((m) => m.kind === "leave"));
    if (!fall) throw new Error("The enemy doesn't fall");
    expect(p.settled).toEqual([
      { objective: "value-of-life", standing: "lost", at: fall.at + fall.ms },
    ]);
    expect(planMs(p)).toBe(Math.max(...p.beats.map((b) => b.at + b.ms)));
  });

  it("is in no plan when nothing was settled", () => {
    const game = recorded();
    expect(planned(game, () => game.choose("spider", "draw")).settled).toBeUndefined();
  });

  it("leaves its card still long enough to read, and longer for each more beside it", () => {
    for (const standing of ["done", "lost"] as const) {
      const [one, four] = [settledTimes(standing, 1), settledTimes(standing, 4)];
      expect(one.act - SETTLED_MS.out).toBe(SETTLED_MS.read);
      expect(four.act - one.act).toBe(3 * SETTLED_MS.readMore);
      expect([one.act, one.done, one.tossed, one.gone]).toEqual(
        [one.act, one.done, one.tossed, one.gone].toSorted((a, b) => a - b),
      );
    }
  });

  it("is over once the last of the cards is gone", () => {
    const [done, lost] = [{ standing: "done" }, { standing: "lost" }] as const;
    expect(settledMs([done])).toBe(settledTimes("done", 1).gone);
    expect(settledMs([done, lost, done])).toBe(settledTimes("done", 3).gone + 2 * SETTLED_MS.next);
    expect(settledMs([])).toBe(0);
  });
});

describe("a plan", () => {
  it("puts motions of one kind side by side in a beat, and rests between beats but after a lunge", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    endTurn(game);
    const p = planned(game, () => endTurn(game));
    // Refresh: every rogue draws at once.
    const draws = p.beats.find((b) => b.motions.filter((m) => m.kind === "card").length === 2);
    expect(draws?.ms).toBe(MOTION_MS.card);
    p.beats.forEach((beat, i) => {
      const prev = p.beats[i - 1];
      const lunge = prev?.motions.every((m) => m.kind === "strike") ?? false;
      expect(beat.at).toBe(prev ? prev.at + prev.ms + (lunge ? 0 : REST_MS) : 0);
    });
    const last = p.beats.at(-1);
    expect(planMs(p)).toBe((last?.at ?? 0) + (last?.ms ?? 0));
    expect(planMs(null)).toBe(0);
  });

  it("has nothing to move for what nobody sees move", () => {
    const game = recorded();
    expect(planned(game, () => game.choose("spider", "hold"))).toEqual({ beats: [], holds: [] });
  });
});
