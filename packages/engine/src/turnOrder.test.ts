/** The order the rogues act in: the turn goes round the seats, and each may hold it until someone takes it. */
import { describe, expect, it } from "vitest";
import { backOut } from "./backOut.ts";
import { Game } from "./game.ts";
import { nextRogue, turnState } from "./preview.ts";
import { endTurn, inHand, newGame, optionIds, pending, rogue } from "./testing.ts";
import type { GameEvent, RogueId } from "./types.ts";

const [A, B, C] = ["falo", "zara", "spider"] as const;
const three = () => newGame({ rogues: [A, B, C] });

/** Whose turn it is, and whether it can be held. */
const turn = (game: Game) => [game.state.activeRogue, optionIds(game).includes("hold")];
const standing = (game: Game) => game.state.rogues.map((r) => turnState(game.state, r.id));
const hold = (game: Game) => game.choose(game.state.activeRogue as RogueId, "hold");

/** The turns' own events since the last round began. */
function turnEvents(game: Game): string[] {
  const from = game.state.log.findLastIndex((e) => e.type === "roundStarted");
  return game.state.log
    .slice(from)
    .filter(
      (e): e is Extract<GameEvent, { type: "turnStarted" | "turnHeld" | "turnTaken" }> =>
        e.type === "turnStarted" || e.type === "turnHeld" || e.type === "turnTaken",
    )
    .map((e) => `${e.type} ${e.rogue}`);
}

describe("holding a turn", () => {
  it("lets three rogues act in the order C, B, A", () => {
    const game = three();
    expect(turn(game)).toEqual([A, true]);
    hold(game);
    expect(turn(game)).toEqual([B, true]);
    hold(game);
    expect(turn(game)).toEqual([C, true]);
    expect(standing(game)).toEqual(["held", "held", "offered"]);
    game.choose(C, "draw");
    expect(standing(game)).toEqual(["held", "held", "acting"]);
    endTurn(game);

    expect(turn(game)).toEqual([A, true]);
    hold(game);
    // Only A is left after B, so B may still hold.
    expect(turn(game)).toEqual([B, true]);
    expect(standing(game)).toEqual(["held", "offered", "done"]);
    game.choose(B, "draw");
    endTurn(game);

    // The last rogue left has nobody to pass the turn to: it is theirs at once.
    expect(turn(game)).toEqual([A, false]);
    expect(standing(game)).toEqual(["acting", "done", "done"]);
    expect(turnEvents(game)).toEqual([
      `turnStarted ${A}`,
      `turnHeld ${A}`,
      `turnStarted ${B}`,
      `turnHeld ${B}`,
      `turnStarted ${C}`,
      `turnTaken ${C}`,
      `turnStarted ${A}`,
      `turnHeld ${A}`,
      `turnStarted ${B}`,
      `turnTaken ${B}`,
      `turnStarted ${A}`,
    ]);
    endTurn(game);
    expect(game.state.phase).not.toBe("turns");
    expect(turnEvents(game)).toHaveLength(11);
  });

  it("can go round and round, and each rogue still has a whole turn", () => {
    const game = three();
    for (let i = 0; i < 30; i++) {
      expect(turn(game)).toEqual([[A, B, C][i % 3], true]);
      hold(game);
    }
    expect(rogue(game, A).actionsLeft).toBe(4);
    for (const id of [A, B, C]) {
      expect(game.state.activeRogue).toBe(id);
      endTurn(game);
    }
    expect(game.state.phase).not.toBe("turns");
  });

  it("is over with the first thing the rogue does: an action, or a play that costs none", () => {
    const acted = three();
    acted.choose(A, "draw");
    expect(turn(acted)).toEqual([A, false]);

    const free = newGame();
    free.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    free.debug({ op: "setGear", rogue: "spider", value: 9 });
    free.debug({ op: "setLocks", cell: "B1", locks: 0 });
    // A debug change is nothing the rogue did.
    expect(turn(free)).toEqual(["spider", true]);
    free.choose("spider", `play:${inHand(free, "spider", "quick")}`);
    free.choose("spider", "choice:B2");
    // Whatever B2 asks on entering, it is still his turn.
    while (pending(free).kind !== "action") {
      const [option] = pending(free).options;
      if (!option) throw new Error("Nothing to answer with");
      free.choose(option.player, option.id);
    }
    expect(rogue(free, "spider").actionsLeft).toBe(4);
    expect(turn(free)).toEqual(["spider", false]);
  });

  it("isn't what ending the turn at once does: that takes it", () => {
    const game = three();
    game.choose(A, "endTurn");
    expect(standing(game)).toEqual(["done", "offered", "waiting"]);
  });

  it("is offered again after backing out of the test that took the turn", () => {
    const game = newGame();
    game.choose("spider", "pickLock:B1");
    const out = backOut(game);
    if (!out) throw new Error("Can't back out");
    const back = Game.replay(game.setup, game.commands.slice(0, -out.commands));
    expect(turn(back)).toEqual(["spider", true]);
  });

  it("isn't offered to a rogue playing alone", () => {
    expect(turn(newGame({ rogues: ["spider"] }))).toEqual(["spider", false]);
  });

  it("runs no end-of-turn injury test, which waits for the turn that is taken", () => {
    const game = newGame();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    const tests = () => game.state.log.filter((e) => e.type === "testStarted").length;
    hold(game);
    expect(game.state.activeRogue).toBe("lydia");
    expect(tests()).toBe(0);
    game.choose("lydia", "endTurn");
    game.choose("spider", "endTurn");
    expect(tests()).toBe(1);
    expect(pending(game).trigger).toMatchObject({ test: { label: "Sprained Ankle" } });
  });

  it("starts afresh each round, from the first seat", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    hold(game);
    endTurn(game);
    endTurn(game);
    while (pending(game).kind !== "action") {
      const [option] = pending(game).options;
      if (!option) throw new Error("Nothing to answer with");
      game.choose(option.player, option.id);
    }
    expect(game.state.round).toBe(2);
    expect(standing(game)).toEqual(["offered", "waiting"]);
  });
});

describe("a rogue out of the game", () => {
  it("is skipped once they have escaped", () => {
    const game = three();
    game.debug({ op: "placeRogue", rogue: B, cell: "B4" });
    game.debug({ op: "reveal", cell: "B4" });
    game.debug({ op: "setLocks", cell: "B4", locks: 0 });
    game.debug({ op: "setLocks", cell: "A4", locks: 0 });
    hold(game);
    game.choose(B, "move:A4");
    expect(rogue(game, B).status).toBe("escaped");
    expect(turn(game)).toEqual([C, true]);
    expect(nextRogue(game.state)).toBe(A);
    hold(game);
    expect(turn(game)).toEqual([A, true]);
    expect(nextRogue(game.state)).toBe(C);
    endTurn(game);
    expect(turn(game)).toEqual([C, false]);
  });

  it("is skipped once they have died, and the only one left can't hold", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "setHealth", rogue: "lydia", value: 1 });
    hold(game);
    // Varick strikes back at a failed attack.
    game.debug({ op: "forceDice", values: [1, 2] });
    game.choose("lydia", `attack:${game.state.enemies[0]?.uid}`);
    game.choose("lydia", "roll");
    expect(rogue(game, "lydia").status).toBe("dead");
    expect(standing(game)).toEqual(["acting", "out"]);
    expect(turn(game)).toEqual(["spider", false]);
  });
});

describe("nextRogue", () => {
  it("is who the turn goes to, whether it is held or finished", () => {
    const game = three();
    expect(nextRogue(game.state)).toBe(B);
    hold(game);
    expect(nextRogue(game.state)).toBe(C);
    endTurn(game);
    // C is next in seat order, then back round to A, who held.
    expect(nextRogue(game.state)).toBe(A);
    endTurn(game);
    expect(nextRogue(game.state)).toBeNull();
  });

  it("is nobody outside the turns", () => {
    expect(nextRogue(newGame({ opening: true }).state)).toBeNull();
  });
});
