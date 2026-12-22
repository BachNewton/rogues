/**
 * How the screen moves from what it showed to what it shows next: the motions
 * planned from what was logged in between. Playing them on the page is
 * `view/Motion.tsx`'s.
 */
import type { Game, Uid } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  endTurn,
  newGame,
  pending,
  type TestSetup,
} from "../../../../packages/engine/src/testing.ts";
import { anchor, MOTION_MS, type Motion, type Plan, plan, planMs, REST_MS } from "./motions.ts";

function recorded(setup: TestSetup = {}): Game {
  const game = newGame(setup);
  game.record = true;
  return game;
}

/** Plans what a few commands logged, as the screen would see it from before them. */
function planned(game: Game, act: () => void): Plan {
  const from = game.state.log.length;
  act();
  return plan(game.state.log.slice(from), game.state);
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
    });
    expect(p.holds).toEqual(
      expect.arrayContaining([
        { anchor: anchor.discard("spider"), beat: 0, at: "end" },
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
    expect(kinds(p).flat()).toEqual(["dice", "outcome", "leave"]);
    expect(only(p, "leave")).toEqual([{ kind: "leave", piece: anchor.enemy(enemy), fall: true }]);
    const leaving = kinds(p).findIndex((beat) => beat.includes("leave"));
    expect(p.holds).toContainEqual({ anchor: anchor.enemy(enemy), beat: leaving, at: "start" });
  });

  it("a roll's outcome comes as soon as the roll is on its bar", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    const p = planned(game, () => game.choose("spider", "roll"));
    expect(kinds(p).slice(0, 2)).toEqual([["dice"], ["outcome"]]);
    expect(p.beats[1]?.at).toBe(MOTION_MS.dice);
    expect(p.holds).toContainEqual({ anchor: anchor.outcome, beat: 1, at: "start" });
  });

  it("a card that changes a roll lands, then the bar's filled part grows, then the outcome changes and what it did is told", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "all-according-to-plan" });
    game.debug({ op: "forceDice", values: [2, 2] });
    game.choose("spider", "pickLock:B1");
    game.choose("spider", "roll");
    const uid = inHand(game, "spider", "all-according-to-plan");
    const p = planned(game, () => playCard(game, "spider", uid));
    expect(kinds(p)).toEqual([["card"], ["fill"], ["outcome"]]);
    expect(p.beats[2]?.at).toBe((p.beats[1]?.at ?? 0) + MOTION_MS.fill);
    expect(p.holds).toEqual(
      expect.arrayContaining([
        { anchor: anchor.rollBar, beat: 1, at: "start" },
        { anchor: anchor.outcome, beat: 2, at: "start" },
        { anchor: anchor.rollSaid, beat: 2, at: "end", blank: true },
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
