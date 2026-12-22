import { describe, expect, it } from "vitest";
import { missionScore } from "./engine/objectives.ts";
import type { Game } from "./game.ts";
import { endTurn, newGame, onlyAnswer, pending, roll } from "./testing.ts";
import type { GameEvent } from "./types.ts";

/** Each objective's standing now, by id. */
function standings(game: Game): Record<string, string> {
  return Object.fromEntries(
    missionScore(game.state).objectives.map((o) => [o.id, o.standing] as const),
  );
}

function progress(game: Game, id: string): string | undefined {
  return missionScore(game.state).objectives.find((o) => o.id === id)?.progress;
}

/** The objectives settled so far, in the order they were. */
function settled(game: Game): string[] {
  return game.state.log.flatMap((e) =>
    e.type === "objectiveSettled" ? [`${e.objective} ${e.standing}`] : [],
  );
}

/** Puts a rogue beside the exit with the way open, and walks them out. */
function leave(game: Game, rogue: string): void {
  game.debug({ op: "placeRogue", rogue, cell: "B4" });
  game.debug({ op: "reveal", cell: "B4" });
  game.debug({ op: "setLocks", cell: "B4", locks: 0 });
  game.debug({ op: "setLocks", cell: "A4", locks: 0 });
  game.choose(rogue, "move:A4");
}

/** Has a rogue defeat an enemy brought to their room, with the Attack action. */
function defeat(game: Game, rogue: string, defId: string): void {
  game.debug({ op: "spawnEnemy", defId, cell: "B1" });
  const enemy = game.state.enemies.find((e) => e.defId === defId);
  if (!enemy) throw new Error(`no ${defId}`);
  while (game.state.enemies.includes(enemy)) {
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose(rogue, `attack:${enemy.uid}`);
    roll(game);
  }
}

function convinceBarlo(game: Game, rogue: string): void {
  game.debug({ op: "placeRogue", rogue, cell: "A1" });
  game.debug({ op: "reveal", cell: "A1" });
  game.debug({ op: "forceDice", values: [6, 6] });
  game.choose(rogue, "location:convince");
  game.choose(rogue, "choice:will");
  roll(game);
}

describe("the objectives as the game stands", () => {
  it("are all open at the start, with their wording, their reward and how far along they are", () => {
    const game = newGame();
    expect(missionScore(game.state)).toMatchObject({ foundXp: 0, xp: 0 });
    expect(Object.values(standings(game))).toEqual(["open", "open", "open", "open", "open"]);
    const [first] = missionScore(game.state).objectives;
    expect(first).toEqual({
      id: "escape",
      name: "Escape",
      text: "At least one rogue gets to the exit.",
      key: true,
      xp: 2,
      card: null,
      standing: "open",
      progress: "0 of 2 rogues escaped.",
    });
    expect(settled(game)).toEqual([]);
  });

  it("secure Escape with the first rogue out, and all escaping with the last", () => {
    const game = newGame();
    leave(game, "spider");
    expect(standings(game)).toMatchObject({ escape: "done", "escape-all": "open" });
    expect(progress(game, "escape-all")).toBe("1 of 2 rogues escaped.");
    expect(missionScore(game.state).xp).toBe(2);
    expect(settled(game)).toEqual(["escape done"]);

    leave(game, "lydia");
    expect(settled(game)).toEqual([
      "escape done",
      "escape-all done",
      "rescue-barlo lost",
      "value-of-life done",
      "value-of-justice lost",
    ]);
  });

  it("lose all escaping when a rogue dies, once the death is logged", () => {
    const game = newGame();
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    expect(standings(game)).toMatchObject({ escape: "open", "escape-all": "lost" });
    const at = game.state.log.findIndex((e) => e.type === "objectiveSettled");
    expect(game.state.log[at - 1]).toEqual({ type: "died", rogue: "spider" });
    expect(settled(game)).toEqual(["escape-all lost"]);
  });

  it("lose Value of Life at the first human killed, and say so once", () => {
    const game = newGame();
    defeat(game, "spider", "imperial-official");
    defeat(game, "spider", "imperial-official");
    expect(standings(game)["value-of-life"]).toBe("lost");
    expect(progress(game, "value-of-life")).toBe("2 human enemies killed.");
    expect(settled(game)).toEqual(["value-of-life lost"]);
    // It follows the enemy leaving the map.
    const at = game.state.log.findIndex((e) => e.type === "objectiveSettled");
    const before: GameEvent[] = game.state.log.slice(at - 2, at);
    expect(before.map((e) => e.type)).toEqual(["enemyDefeated", "cardMoved"]);
  });

  it("keep Value of Life when the enemy defeated isn't human, or is spared", () => {
    const shadow = newGame();
    defeat(shadow, "spider", "shadow-servitor");
    expect(settled(shadow)).toEqual([]);

    const spared = newGame();
    spared.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    spared.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    spared.debug({ op: "forceDice", values: [6, 6] });
    const card = pending(spared).options.find(
      (o) => o.kind === "play" && spared.state.cards[o.card ?? -1]?.defId === "chokehold",
    );
    spared.choose("spider", card?.id ?? "");
    onlyAnswer(spared);
    roll(spared);
    spared.choose("spider", "choice:yes");
    expect(spared.state.enemies).toEqual([]);
    expect(standings(spared)["value-of-life"]).toBe("open");
    expect(settled(spared)).toEqual([]);
  });

  it("follow Varick: out of play, in play with his health, and defeated, a human killed", () => {
    const game = newGame();
    expect(progress(game, "value-of-justice")).toBe("Varick isn't in play yet.");
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    roll(game);
    expect(progress(game, "value-of-justice")).toBe("Varick is in play with 7 of 8 health left.");
    const [varick] = game.state.enemies;
    if (!varick) throw new Error("no Varick");
    varick.damage = 7;
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", `attack:${varick.uid}`);
    roll(game);
    expect(settled(game)).toEqual(["value-of-life lost", "value-of-justice done"]);
  });

  it("follow Barlo: with a rogue, and rescued when they escape", () => {
    const game = newGame();
    convinceBarlo(game, "spider");
    expect(progress(game, "rescue-barlo")).toBe("Barlo is with Spider.");
    expect(settled(game)).toEqual([]);
    leave(game, "spider");
    expect(settled(game)).toEqual(["escape done", "rescue-barlo done"]);
  });

  it("lose Barlo with the rogue he is with", () => {
    const game = newGame();
    convinceBarlo(game, "spider");
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    endTurn(game);
    endTurn(game);
    expect(standings(game)["rescue-barlo"]).toBe("lost");
    expect(progress(game, "rescue-barlo")).toBe("Barlo was with Spider, who died.");
  });

  it("count XP found on the way apart, and as secured", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "E4" });
    game.debug({ op: "reveal", cell: "E4" });
    game.choose("spider", "location:raid");
    expect(missionScore(game.state)).toMatchObject({ foundXp: 1, xp: 1 });
  });

  it("are what the result says, with none left open", () => {
    const game = newGame();
    leave(game, "spider");
    leave(game, "lydia");
    const { escaped, dead, ...score } = game.state.result ?? { escaped: [], dead: [] };
    expect([escaped, dead]).toEqual([["spider", "lydia"], []]);
    expect(score).toEqual(missionScore(game.state));
    expect(Object.values(standings(game))).not.toContain("open");
    expect(game.state.result?.xp).toBe(6);
  });
});
