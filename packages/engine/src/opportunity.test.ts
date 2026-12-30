import { describe, expect, it } from "vitest";
import type { Game } from "./game.ts";
import { provokedBy } from "./provoked.ts";
import {
  inHand,
  newGame,
  optionIds,
  passWindows,
  pending,
  rogue,
  type TestSetup,
} from "./testing.ts";
import type { GameEvent, RogueId } from "./types.ts";

/** Spider first to act in an open Cell Block A (B1), with these enemies in it. Next door (B2) is a face-down Trapped Hallway. */
function guarded(enemies: string[], setup: TestSetup = {}): Game {
  const game = newGame(setup);
  game.debug({ op: "setLocks", cell: "B1", locks: 0 });
  for (const defId of enemies) game.debug({ op: "spawnEnemy", defId, cell: "B1" });
  return game;
}

/** What a command logged. */
function logged(game: Game, act: () => void): GameEvent[] {
  const from = game.state.log.length;
  act();
  return game.state.log.slice(from);
}

const types = (events: GameEvent[]) => events.map((e) => e.type);

function provoked(game: Game, id: string) {
  const option = pending(game).options.find((o) => o.id === id);
  if (!option) throw new Error(`No ${id} offered`);
  return provokedBy(game.state, option);
}

const setHealth = (game: Game, id: RogueId, value: number) =>
  game.debug({ op: "setHealth", rogue: id, value });

const next = (game: Game) => game.state.locations.find((l) => l.cell === "B2");

describe("opportunity attacks", () => {
  it("each enemy in the room attacks a rogue who moves out, before they have moved", () => {
    const game = guarded(["imperial-guard", "shadow-servitor"]);
    const events = logged(game, () => game.choose("spider", "move:B2"));
    expect(types(events).filter((t) => t !== "actionsSpent" && t !== "turnTaken")).toEqual([
      "enemyAttacked",
      "damage",
      "enemyAttacked",
      "damage",
      "moved",
      "revealed",
      "revealResolved",
      "testStarted",
    ]);
    // The Servitor, which can't move below Alarm 5, attacks all the same.
    expect(rogue(game, "spider")).toMatchObject({ location: "B2", health: 5 });
    // Nobody else in the room is attacked.
    expect(rogue(game, "lydia").health).toBe(6);
    expect(events.filter((e) => e.type === "enemyAttacked").every((e) => e.leaving)).toBe(true);
  });

  it("a rogue they kill never moved: the room next door stays face down", () => {
    const game = guarded(["imperial-guard", "imperial-official"]);
    setHealth(game, "spider", 1);
    game.choose("spider", "move:B2");
    expect(rogue(game, "spider")).toMatchObject({ status: "dead", movedThisTurn: false });
    expect(next(game)?.revealed).toBe(false);
    expect(types(game.state.log)).not.toContain("moved");
    // The official, next in line, has nobody left to attack.
    expect(game.state.alarm).toBe(0);
    expect(game.state.activeRogue).toBe("lydia");
  });

  it("a rogue they kill at the door of the Escape room hasn't escaped", () => {
    const at = (health: number) => {
      const game = guarded([]);
      for (const cell of ["A4", "B4"]) game.debug({ op: "setLocks", cell, locks: 0 });
      game.debug({ op: "placeRogue", rogue: "spider", cell: "B4" });
      game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B4" });
      setHealth(game, "spider", health);
      game.choose("spider", "move:A4");
      return rogue(game, "spider").status;
    };
    expect(at(1)).toBe("dead");
    expect(at(2)).toBe("escaped");
  });

  it("raises the Alarm when an Imperial Official attacks", () => {
    const game = guarded(["imperial-official", "imperial-official"]);
    game.choose("spider", "move:B2");
    expect(game.state.alarm).toBe(2);
    expect(rogue(game, "spider").health).toBe(8);
  });

  it("can be answered with Dodge, one attack at a time, and the move goes on", () => {
    const game = guarded(["imperial-guard", "imperial-guard"]);
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.choose("spider", "move:B2");
    expect(pending(game)).toMatchObject({ kind: "window", players: ["spider"] });
    expect(rogue(game, "spider").location).toBe("B1");
    game.choose("spider", `play:${inHand(game, "spider", "dodge")}`);
    expect(rogue(game, "spider")).toMatchObject({ location: "B2", health: 7 });
  });

  it("isn't drawn by a hidden rogue, who stays hidden", () => {
    const game = guarded(["imperial-guard"]);
    rogue(game, "spider").hidden = true;
    game.choose("spider", "move:B2");
    expect(rogue(game, "spider")).toMatchObject({ location: "B2", health: 8, hidden: true });
  });

  it("isn't drawn by Quick, whose text says so", () => {
    const game = guarded(["imperial-guard"]);
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    const card = inHand(game, "spider", "quick");
    game.choose("spider", `play:${card}`);
    const to = pending(game).options.find((o) => o.cell === "B2");
    game.choose("spider", to?.id ?? "");
    expect(rogue(game, "spider")).toMatchObject({ location: "B2", health: 8 });
  });

  it("is drawn by the move Lydia's ability gives", () => {
    const game = guarded([], { rogues: ["lydia", "spider"] });
    rogue(game, "lydia").freeMove = true;
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.choose("lydia", "move:B2");
    expect(rogue(game, "lydia")).toMatchObject({ location: "B2", health: 5, actionsLeft: 4 });
  });
});

describe("being hidden", () => {
  it("lasts through several moves, and ends on entering Empty Hall", () => {
    const game = guarded([]);
    rogue(game, "spider").hidden = true;
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "move:B2");
    passWindows(game);
    expect(rogue(game, "spider").hidden).toBe(true);
    const events = logged(game, () => game.choose("spider", "move:A2"));
    expect(rogue(game, "spider")).toMatchObject({ location: "A2", hidden: false });
    // It ends as the room turns over, as part of what the reveal shows.
    expect(types(events).slice(-4)).toEqual(["moved", "revealed", "unhidden", "revealResolved"]);
  });
});

describe("what a move provokes", () => {
  it("is who attacks, and what it comes to", () => {
    const game = guarded(["imperial-guard", "imperial-official"]);
    const [guard, official] = game.state.enemies.map((e) => e.uid);
    expect(provoked(game, "move:B2")).toEqual({
      enemies: [guard, official],
      dangers: [],
      damage: 1,
      alarm: 1,
      kills: false,
      text: "Imperial Guard and Imperial Official attack Spider on the way out, for 1 damage. The Alarm rises by 1.",
    });
  });

  it("stops at the blow that kills", () => {
    const game = guarded(["imperial-guard", "imperial-guard", "imperial-official"]);
    setHealth(game, "spider", 2);
    expect(provoked(game, "move:B2")).toMatchObject({
      damage: 2,
      alarm: 0,
      kills: true,
      text: "2 Imperial Guards attack Spider on the way out, for 2 damage. It would kill Spider.",
    });
  });

  it("is nothing for a hidden rogue, an empty room, or anything but a move", () => {
    expect(provoked(guarded([]), "move:B2")).toBeNull();
    const game = guarded(["imperial-guard"]);
    game.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    for (const id of optionIds(game)) expect(provoked(game, id) !== null).toBe(id === "move:B2");
    rogue(game, "spider").hidden = true;
    expect(provoked(game, "move:B2")).toBeNull();
  });

  it("is what then happens", () => {
    const game = guarded(["imperial-guard", "shadow-servitor", "imperial-official"]);
    const said = provoked(game, "move:B2");
    const events = logged(game, () => game.choose("spider", "move:B2"));
    const attacks = events.flatMap((e) => (e.type === "enemyAttacked" ? [e.enemy] : []));
    expect(attacks).toEqual(said?.enemies);
    expect(8 - rogue(game, "spider").health).toBe(said?.damage);
    expect(game.state.alarm).toBe(said?.alarm);
  });
});
