import { describe, expect, it } from "vitest";
import { cardStates } from "./cardStates.ts";
import { Game } from "./game.ts";
import { turnState } from "./preview.ts";
import { roundProgress } from "./round.ts";
import { endTurn, newGame, optionIds, pending, rogue } from "./testing.ts";
import type { GameEvent } from "./types.ts";
import { HIDDEN_CARD, viewFor } from "./view.ts";
import { promptNote, stepNote } from "./why.ts";

/** What a rogue's hand holds, by def id. */
function handOf(game: Game, id: string): string[] {
  return rogue(game, id).hand.map((uid) => game.state.cards[uid]?.defId ?? "?");
}

describe("the opening hands", () => {
  it("begin round 1, in place of a Refresh, with every rogue asked at once", () => {
    const game = newGame({ opening: true });
    const prompt = pending(game);
    expect(game.state.round).toBe(1);
    expect(game.state.phase).toBe("openingHands");
    expect(game.state.activeRogue).toBeNull();
    expect(prompt.kind).toBe("mulligan");
    expect(prompt.players).toEqual(["spider", "lydia"]);
    expect(prompt.options.map((o) => [o.player, o.id])).toEqual([
      ["spider", "replace"],
      ["lydia", "replace"],
    ]);
    // Each is answered with any of that rogue's own five cards.
    for (const option of prompt.options)
      expect(option.pick).toEqual(rogue(game, option.player).hand);
    expect(roundProgress(game.state)).toMatchObject({ round: 1, opening: true, refresh: "now" });
    // Nobody's turn has come yet.
    expect(["spider", "lydia"].map((id) => turnState(game.state, id))).toEqual([
      "waiting",
      "waiting",
    ]);
    expect(promptNote(game.state)).toMatch(/^Replacements are drawn before/);
  });

  it("replace the cards named: their replacements are drawn first, then they are shuffled into the deck", () => {
    const game = newGame({ opening: true });
    const spider = rogue(game, "spider");
    const [first, second, third] = spider.hand as [number, number, number];
    const kept = spider.hand.slice(2);
    const top = spider.deck.slice(-2).reverse();
    const from = game.state.log.length;
    game.choose("spider", "replace", [second, first]);

    expect(spider.hand).toHaveLength(5);
    expect(spider.deck).toHaveLength(25);
    // The two off the top of the deck came in, so neither card given up could be its own replacement.
    expect(spider.hand).toEqual([...kept, ...top]);
    expect(spider.hand).toContain(third);
    expect(spider.deck).toContain(first);
    expect(spider.deck).toContain(second);

    const types = game.state.log.slice(from).map((e) => e.type);
    expect(types).toEqual([
      "handReplaced",
      "cardMoved",
      "cardMoved",
      "cardMoved",
      "cardMoved",
      "shuffled",
    ]);
    const moves = game.state.log
      .slice(from)
      .filter((e): e is Extract<GameEvent, { type: "cardMoved" }> => e.type === "cardMoved");
    expect(moves.map((m) => [m.from.kind, m.to.kind])).toEqual([
      ["deck", "hand"],
      ["deck", "hand"],
      ["hand", "deck"],
      ["hand", "deck"],
    ]);
    // Given up in hand order, whatever order the answer named them in.
    expect(moves.slice(2).map((m) => m.card)).toEqual([first, second]);
    expect(game.state.log[from]).toEqual({ type: "handReplaced", rogue: "spider", count: 2 });
  });

  it("make the same game from the same cards, in whatever order they are named", () => {
    const a = newGame({ opening: true });
    const b = newGame({ opening: true });
    const [x, y, z] = rogue(a, "spider").hand as [number, number, number];
    a.choose("spider", "replace", [x, y, z]);
    b.choose("spider", "replace", [z, x, y]);
    expect(rogue(b, "spider").deck).toEqual(rogue(a, "spider").deck);
    expect(rogue(b, "spider").hand).toEqual(rogue(a, "spider").hand);
  });

  it("are kept by an answer that names no cards, which moves and shuffles nothing", () => {
    const game = newGame({ opening: true });
    const before = { hand: [...rogue(game, "lydia").hand], deck: [...rogue(game, "lydia").deck] };
    const from = game.state.log.length;
    game.choose("lydia", "replace");
    expect(rogue(game, "lydia").hand).toEqual(before.hand);
    expect(rogue(game, "lydia").deck).toEqual(before.deck);
    expect(game.state.log.slice(from)).toEqual([
      { type: "handReplaced", rogue: "lydia", count: 0 },
    ]);
  });

  it("are settled once by each rogue, in any order, and then the first turn begins with no draw and no gear", () => {
    const game = newGame({ opening: true });
    game.choose("lydia", "replace", rogue(game, "lydia").hand.slice(0, 5));
    // Lydia has answered: only Spider is still asked.
    expect(pending(game).kind).toBe("mulligan");
    expect(pending(game).players).toEqual(["spider"]);
    expect(optionIds(game, "lydia")).toEqual([]);
    expect(() => game.choose("lydia", "replace")).toThrow(/can't choose/);
    game.choose("spider", "replace");

    expect(pending(game).kind).toBe("action");
    expect(game.state.phase).toBe("turns");
    expect(game.state.activeRogue).toBe("spider");
    for (const id of ["spider", "lydia"]) {
      expect(rogue(game, id).hand).toHaveLength(5);
      expect(rogue(game, id).deck).toHaveLength(25);
      expect(rogue(game, id).gear).toBe(5);
    }
    expect(game.state.log.some((e) => e.type === "phase" && e.phase === "refresh")).toBe(false);
    expect(roundProgress(game.state)).toMatchObject({ opening: true, refresh: "done" });
  });

  it("give way to a Refresh from round 2 on", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    endTurn(game);
    endTurn(game);
    expect(game.state.round).toBe(2);
    expect(pending(game).kind).toBe("action");
    for (const id of ["spider", "lydia"]) {
      expect(rogue(game, id).hand).toHaveLength(6);
      expect(rogue(game, id).gear).toBe(6);
    }
    expect(roundProgress(game.state).opening).toBe(false);
  });

  it("refuse cards the answer can't name, changing nothing", () => {
    const game = newGame({ opening: true });
    const before = game.snapshot();
    const [mine] = rogue(game, "spider").hand as [number];
    const [theirs] = rogue(game, "lydia").hand as [number];
    const inDeck = rogue(game, "spider").deck[0] as number;
    expect(() => game.choose("spider", "replace", [theirs])).toThrow(/those cards/);
    expect(() => game.choose("spider", "replace", [inDeck])).toThrow(/those cards/);
    expect(() => game.choose("spider", "replace", [mine, mine])).toThrow(/those cards/);
    expect(game.snapshot()).toEqual(before);
    expect(game.commands).toHaveLength(0);
    // And an answer to anything else names none.
    game.keepHands();
    expect(() => game.choose("spider", "draw", [mine])).toThrow(/isn't answered with cards/);
  });

  it("are asked again with the hand as it is after a debug change", () => {
    const game = newGame({ opening: true });
    game.debug({ op: "giveCard", rogue: "spider", defId: "smash-in-the-door" });
    const option = pending(game).options.find((o) => o.player === "spider");
    expect(option?.pick).toEqual(rogue(game, "spider").hand);
    expect(option?.pick).toHaveLength(6);
  });

  it("rebuild exactly from the commands, cards included", () => {
    const game = newGame({ opening: true });
    game.choose("spider", "replace", rogue(game, "spider").hand.slice(1, 4));
    game.choose("lydia", "replace", rogue(game, "lydia").hand.slice(0, 2));
    game.choose("spider", "draw");
    const replayed = Game.replay(game.setup, JSON.parse(JSON.stringify(game.commands)));
    expect(replayed.snapshot()).toEqual(game.snapshot());
    expect(handOf(replayed, "spider")).toEqual(handOf(game, "spider"));
  });

  it("hide from a seat which cards another rogue could give up", () => {
    const game = newGame({ opening: true });
    const view = viewFor(game.state, "spider");
    const options = view.pending?.options ?? [];
    expect(options.find((o) => o.player === "spider")?.pick).toEqual(rogue(game, "spider").hand);
    expect(options.find((o) => o.player === "lydia")?.pick).toEqual(Array(5).fill(HIDDEN_CARD));
  });

  it("leave every card in hand with a state and its wording", () => {
    const game = newGame({ opening: true });
    for (const card of cardStates(game.state, "spider")) {
      expect(card.status).not.toBe("ready");
      expect(card.plain).not.toBe("");
    }
  });

  it("log an answer first, and end with the deck shuffled when the hand changed", () => {
    const game = newGame({ opening: true });
    game.record = true;
    game.choose("spider", "replace", rogue(game, "spider").hand.slice(0, 2));
    const events = game.updates.map((u) => u.event);
    expect(events[0]).toEqual({ type: "handReplaced", rogue: "spider", count: 2 });
    const last = game.updates.at(-1);
    expect(last?.event.type).toBe("shuffled");
    expect(last?.state.pending).toBeNull();
    expect(stepNote(last?.state ?? game.state, events)).toBe(
      "The cards given up are somewhere in the deck's 25 cards.",
    );
    // A hand that was kept has nothing more to it, and the first turn follows.
    game.choose("lydia", "replace");
    expect(game.updates.map((u) => u.event)).toEqual([
      { type: "handReplaced", rogue: "lydia", count: 0 },
      { type: "phase", phase: "turns" },
      { type: "turnStarted", rogue: "spider" },
    ]);
  });
});
