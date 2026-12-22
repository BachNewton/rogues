import { describe, expect, it } from "vitest";
import type { Game } from "./game.ts";
import { enemyKeywords, enemyMove, enemySight, hidingOf } from "./sight.ts";
import { endTurn, newGame, onlyAnswer, pending, roll, stateFingerprint } from "./testing.ts";
import type { RogueId } from "./types.ts";

/** Puts an enemy at a cell, and returns its uid. */
function spawn(game: Game, defId: string, cell: string): number {
  game.debug({ op: "spawnEnemy", defId, cell });
  const uid = game.state.enemies.at(-1)?.uid;
  if (uid === undefined) throw new Error(`no ${defId}`);
  return uid;
}

function place(game: Game, rogue: RogueId, cell: string): void {
  game.debug({ op: "placeRogue", rogue, cell });
}

/** Falo hides from one enemy in his room with Spycraft. */
function hideFrom(game: Game, enemy: number): void {
  const card = game.state.rogues[0]?.hand.find((u) => game.state.cards[u]?.defId === "spycraft");
  game.debug({ op: "forceDice", values: [6, 6] });
  game.choose("falo", `play:${card}`);
  const answer = pending(game).options.find((o) => o.enemy === enemy);
  if (!answer) throw new Error("Spycraft can't pick that enemy");
  game.choose("falo", answer.id);
  roll(game);
  onlyAnswer(game); // where the two locks go
}

const withFalo = () => newGame({ rogues: ["falo", "spider"] });

describe("hidingOf", () => {
  it("says a rogue in plain sight is hidden from nobody", () => {
    const game = newGame();
    spawn(game, "imperial-guard", "B1");
    expect(hidingOf(game.state, "spider")).toEqual({ hidden: false, from: [], all: false });
  });

  it("names the one enemy of two a rogue is hidden from", () => {
    const game = withFalo();
    const guard = spawn(game, "imperial-guard", "B1");
    const official = spawn(game, "imperial-official", "B1");
    hideFrom(game, guard);
    expect(hidingOf(game.state, "falo")).toEqual({ hidden: true, from: [guard], all: false });
    expect(hidingOf(game.state, "spider").from).toEqual([]);
    expect(enemySight(game.state, guard).here).toEqual(["spider"]);
    expect(enemySight(game.state, official).here).toEqual(["falo", "spider"]);
  });

  it("counts a rogue hidden from the only enemy there as hidden from all", () => {
    const game = withFalo();
    const guard = spawn(game, "imperial-guard", "B1");
    hideFrom(game, guard);
    expect(hidingOf(game.state, "falo")).toEqual({ hidden: true, from: [guard], all: true });
  });

  it("lists every enemy there for a rogue who took the Hide action, and none in an empty room", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B1");
    const official = spawn(game, "imperial-official", "B1");
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "hide");
    roll(game);
    expect(hidingOf(game.state, "spider")).toEqual({
      hidden: true,
      from: [guard, official],
      all: true,
    });
    place(game, "spider", "D3");
    expect(hidingOf(game.state, "spider")).toEqual({ hidden: true, from: [], all: true });
  });
});

describe("enemySight", () => {
  it("sees rogues in its room and in connected ones, no further", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B2");
    expect(enemySight(game.state, guard)).toEqual({ here: [], near: ["spider", "lydia"] });
    place(game, "lydia", "B2");
    expect(enemySight(game.state, guard)).toEqual({ here: ["lydia"], near: ["spider"] });
    place(game, "lydia", "D2");
    expect(enemySight(game.state, guard)).toEqual({ here: [], near: ["spider"] });
  });
});

describe("enemyMove", () => {
  it("keeps an enemy where a rogue it sees is, to attack them", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B1");
    expect(enemyMove(game.state, guard)).toEqual({
      moves: false,
      why: "attacks",
      to: null,
      rooms: [],
      rogues: ["spider", "lydia"],
      text: "Stays and attacks Spider and Lydia.",
    });
  });

  it("moves an ordinary enemy into the connected room where it sees a rogue, and no further", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B2");
    expect(enemyMove(game.state, guard)).toMatchObject({
      moves: true,
      why: "enters",
      to: "B1",
      rogues: ["spider", "lydia"],
      text: "Moves to Cell Block A, where it sees Spider and Lydia.",
    });
    const far = spawn(game, "imperial-guard", "C2");
    expect(enemyMove(game.state, far)).toMatchObject({ moves: false, why: "noRogue", to: null });
  });

  it("doesn't say which of two rooms an ordinary enemy picks", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B2");
    place(game, "lydia", "A2");
    const move = enemyMove(game.state, guard);
    expect(move).toMatchObject({ moves: true, to: null, rogues: ["spider", "lydia"] });
    expect([...move.rooms].sort()).toEqual(["A2", "B1"]);
    expect(move.text).toBe(
      "Moves to one of 2 rooms, picked at random, where it sees Spider or Lydia.",
    );
  });

  it("holds a Shadow Servitor still under Alarm 5, moves it from 5, and makes it a Hunter from 10", () => {
    const game = newGame();
    const near = spawn(game, "shadow-servitor", "B2");
    const far = spawn(game, "shadow-servitor", "C2");
    game.debug({ op: "setAlarm", value: 4 });
    expect(enemyMove(game.state, near)).toMatchObject({
      moves: false,
      why: "cantMove",
      to: null,
      text: "Stays. It moves only at Alarm 5 or more, and the Alarm is 4.",
    });
    game.debug({ op: "setAlarm", value: 5 });
    expect(enemyMove(game.state, near)).toMatchObject({ moves: true, why: "enters", to: "B1" });
    expect(enemyMove(game.state, far)).toMatchObject({ moves: false, why: "noRogue" });
    expect(enemyKeywords(game.state, far)).toEqual([]);
    game.debug({ op: "setAlarm", value: 10 });
    expect(enemyMove(game.state, far)).toMatchObject({ moves: true, why: "hunts", to: "B2" });
    expect(enemyKeywords(game.state, far).map((k) => k.name)).toEqual(["Hunter"]);
  });

  it("knows where a Hunter goes when every way there starts through one room", () => {
    const game = newGame();
    const varick = spawn(game, "varick", "E4");
    expect(enemyMove(game.state, varick)).toMatchObject({
      moves: true,
      why: "hunts",
      to: "D4",
      rooms: ["D4"],
      rogues: ["spider", "lydia"],
    });
    // Two rogues equally near, in different rooms: whichever it picks, it goes through C2.
    place(game, "spider", "A2");
    place(game, "lydia", "B1");
    const middle = spawn(game, "varick", "D2");
    expect(enemyMove(game.state, middle)).toMatchObject({ to: "C2", rogues: ["spider", "lydia"] });
  });

  it("doesn't say where a Hunter goes between equally near rogues, or shortest paths", () => {
    const game = newGame();
    const varick = spawn(game, "varick", "B2");
    place(game, "spider", "A2");
    place(game, "lydia", "C2");
    const between = enemyMove(game.state, varick);
    expect(between).toMatchObject({ moves: true, why: "hunts", to: null });
    expect([...between.rooms].sort()).toEqual(["A2", "C2"]);
    expect(between.text).toBe("Moves to one of 2 rooms, picked at random, toward Spider or Lydia.");

    // A second way round from B2 to C1, as long as the one through C2.
    game.state.connections.push(["B1", "C1"]);
    place(game, "spider", "C1");
    place(game, "lydia", "C1");
    const paths = enemyMove(game.state, varick);
    expect(paths.to).toBeNull();
    expect([...paths.rooms].sort()).toEqual(["B1", "C2"]);
  });

  it("gives a Hunter nobody to hunt while every rogue is hidden", () => {
    const game = newGame();
    const varick = spawn(game, "varick", "B2");
    for (const r of game.state.rogues) r.hidden = true;
    expect(enemyMove(game.state, varick)).toMatchObject({ moves: false, why: "noRogue" });
  });

  it("agrees with where enemies then go", () => {
    for (const [defId, from] of [
      ["imperial-guard", "B2"],
      ["imperial-guard", "D2"],
      ["varick", "D4"],
    ] as const) {
      const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
      const uid = spawn(game, defId, from);
      const { to } = enemyMove(game.state, uid);
      endTurn(game);
      endTurn(game);
      expect(game.state.enemies[0]?.location, `${defId} from ${from}`).toBe(to ?? from);
    }
  });
});

describe("the facts about sight", () => {
  it("only read the state: nothing changes, the RNG included", () => {
    const game = newGame();
    place(game, "lydia", "A2");
    for (const cell of ["B1", "B2", "C2"]) {
      for (const defId of ["imperial-guard", "shadow-servitor", "varick"]) spawn(game, defId, cell);
    }
    game.debug({ op: "setAlarm", value: 10 });
    const before = stateFingerprint(game.state);
    const logged = game.state.log.length;
    for (const r of game.state.rogues) hidingOf(game.state, r.id);
    for (const { uid } of game.state.enemies) {
      enemySight(game.state, uid);
      enemyMove(game.state, uid);
      enemyKeywords(game.state, uid);
    }
    expect(stateFingerprint(game.state)).toBe(before);
    expect(game.state.log).toHaveLength(logged);
  });

  it("spells out Varick's keywords", () => {
    const game = newGame();
    const varick = spawn(game, "varick", "E4");
    expect(enemyKeywords(game.state, varick).map((k) => k.name)).toEqual(["Hunter", "Retaliate"]);
  });
});
