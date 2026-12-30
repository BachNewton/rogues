import { describe, expect, it } from "vitest";
import type { Game } from "./game.ts";
import { enemyForecast, enemyKeywords, enemySight, enemyVitals } from "./sight.ts";
import { endTurn, inHand, newGame, pending, roll, stateFingerprint } from "./testing.ts";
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

  it("doesn't see a hidden rogue, whichever enemy looks", () => {
    const game = newGame();
    const here = [spawn(game, "imperial-guard", "B1"), spawn(game, "imperial-official", "B1")];
    const near = spawn(game, "imperial-guard", "B2");
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "sneak");
    roll(game);
    for (const enemy of here) {
      expect(enemySight(game.state, enemy)).toEqual({ here: ["lydia"], near: [] });
    }
    expect(enemySight(game.state, near)).toEqual({ here: [], near: ["lydia"] });
  });
});

describe("enemyVitals", () => {
  it("is what is left of its health, which can depend on the number of rogues", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B1");
    const varick = spawn(game, "varick", "B2");
    expect(enemyVitals(game.state, guard)).toMatchObject({ health: 2, maxHealth: 2 });
    expect(enemyVitals(game.state, varick)).toMatchObject({ health: 8, maxHealth: 8 });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", `attack:${guard}`);
    roll(game);
    expect(enemyVitals(game.state, guard)).toMatchObject({ health: 1, maxHealth: 2 });
  });
});

describe("enemyForecast", () => {
  it("keeps an enemy where a rogue it sees is, to attack them", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B1");
    expect(enemyForecast(game.state, guard)).toEqual({
      why: "attacks",
      to: null,
      attacks: ["spider", "lydia"],
      text: "Stays and attacks Spider and Lydia.",
    });
  });

  it("moves an ordinary enemy into the connected room where it sees a rogue, and no further", () => {
    const game = newGame();
    const guard = spawn(game, "imperial-guard", "B2");
    expect(enemyForecast(game.state, guard)).toMatchObject({
      why: "enters",
      to: "B1",
      attacks: ["spider", "lydia"],
      text: "Moves to Cell Block A and attacks Spider and Lydia.",
    });
    const far = spawn(game, "imperial-guard", "C2");
    expect(enemyForecast(game.state, far)).toMatchObject({ why: "noRogue", to: null });
  });

  it("says which of two rooms an ordinary enemy goes to, and whom it attacks there", () => {
    const seen = new Set<string | null>();
    for (let seed = 1; seed <= 20; seed++) {
      const game = newGame({ seed });
      const guard = spawn(game, "imperial-guard", "B2");
      place(game, "lydia", "A2");
      const { to, attacks, text } = enemyForecast(game.state, guard);
      seen.add(to);
      expect(attacks).toEqual([to === "A2" ? "lydia" : "spider"]);
      expect(text).toBe(
        to === "A2"
          ? "Moves to Passage and attacks Lydia."
          : "Moves to Cell Block A and attacks Spider.",
      );
    }
    expect([...seen].sort()).toEqual(["A2", "B1"]);
  });

  it("holds a Shadow Servitor still under Alarm 5, moves it from 5, and makes it a Hunter from 10", () => {
    const game = newGame();
    const near = spawn(game, "shadow-servitor", "B2");
    const far = spawn(game, "shadow-servitor", "C2");
    game.debug({ op: "setAlarm", value: 4 });
    expect(enemyForecast(game.state, near)).toMatchObject({
      why: "cantMove",
      to: null,
      text: "Stays. It moves only at Alarm 5 or more, and the Alarm is 4.",
    });
    game.debug({ op: "setAlarm", value: 5 });
    expect(enemyForecast(game.state, near)).toMatchObject({ why: "enters", to: "B1" });
    expect(enemyForecast(game.state, far)).toMatchObject({ to: null, why: "noRogue" });
    expect(enemyKeywords(game.state, far)).toEqual([]);
    game.debug({ op: "setAlarm", value: 10 });
    expect(enemyForecast(game.state, far)).toMatchObject({ why: "hunts", to: "B2" });
    expect(enemyKeywords(game.state, far).map((k) => k.name)).toEqual(["Hunter"]);
  });

  it("moves a Hunter a step at a time, and has it attack nobody on the way", () => {
    const game = newGame();
    const varick = spawn(game, "varick", "E4");
    expect(enemyForecast(game.state, varick)).toEqual({
      why: "hunts",
      to: "D4",
      attacks: [],
      text: "Moves to Passage, toward Spider and Lydia.",
    });
    const near = spawn(game, "varick", "B2");
    expect(enemyForecast(game.state, near)).toEqual({
      why: "hunts",
      to: "B1",
      attacks: ["spider", "lydia"],
      text: "Moves to Cell Block A and attacks Spider and Lydia.",
    });
  });

  /** Varick in B2, between Spider in A2 and Lydia in C2, with the one of them he goes to and their room. */
  function between(seed: number) {
    const game = newGame({ seed });
    place(game, "spider", "A2");
    place(game, "lydia", "C2");
    const varick = spawn(game, "varick", "B2");
    const { to } = enemyForecast(game.state, varick);
    return { game, varick, to };
  }

  it("follows the nearest rogue as they move, and settles a tie the same way all round", () => {
    const seed = Array.from({ length: 20 }, (_, i) => i + 1).find((s) => between(s).to === "C2");
    if (seed === undefined) throw new Error("no seed where he favours Lydia");
    const { game, varick } = between(seed);
    const forecast = () => {
      const { to, attacks } = enemyForecast(game.state, varick);
      return [to, attacks];
    };
    const { rng } = game.state;
    expect(forecast()).toEqual(["C2", ["lydia"]]);
    // She walks further away.
    place(game, "lydia", "D2");
    expect(forecast()).toEqual(["A2", ["spider"]]);
    // She comes back.
    place(game, "lydia", "C2");
    expect(forecast()).toEqual(["C2", ["lydia"]]);
    // She hides.
    const lydia = game.state.rogues.find((r) => r.id === "lydia");
    if (!lydia) throw new Error("no Lydia");
    lydia.hidden = true;
    expect(forecast()).toEqual(["A2", ["spider"]]);
    expect(game.state.rng).toBe(rng);
  });

  it("goes to either of two rogues, by the seed and by the round", () => {
    const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(new Set(seeds.map((seed) => between(seed).to))).toEqual(new Set(["A2", "C2"]));

    const { game, varick } = between(1);
    const rounds = new Set<string | null>();
    for (let round = 1; round <= 12; round++) {
      expect(game.state.round).toBe(round);
      rounds.add(enemyForecast(game.state, varick).to);
      // The Alarm never gets to where it would end the game.
      game.debug({ op: "setAlarm", value: 0 });
      for (const id of ["spider", "lydia"]) {
        game.debug({ op: "setHealth", rogue: id, value: 8 });
      }
      // Everyone out of reach for the threat phase, and a threat that asks nothing.
      place(game, "spider", "B4");
      place(game, "lydia", "B4");
      endTurn(game);
      endTurn(game);
      while (pending(game).kind !== "action") {
        const [option] = pending(game).options;
        if (!option) throw new Error("nothing to answer with");
        game.choose(option.player, option.id);
      }
      const enemy = game.state.enemies.find((e) => e.uid === varick);
      if (!enemy) throw new Error("no Varick");
      enemy.location = "B2";
      place(game, "spider", "A2");
      place(game, "lydia", "C2");
    }
    expect(rounds).toEqual(new Set(["A2", "C2"]));
  });

  it("settles which of two shortest ways a Hunter takes, too", () => {
    const ways = new Set<string | null>();
    for (let seed = 1; seed <= 20; seed++) {
      const game = newGame({ seed });
      // A second way round from B2 to C1, as long as the one through C2.
      game.state.connections.push(["B1", "C1"]);
      place(game, "spider", "C1");
      place(game, "lydia", "C1");
      ways.add(enemyForecast(game.state, spawn(game, "varick", "B2")).to);
    }
    expect([...ways].sort()).toEqual(["B1", "C2"]);
  });

  it("counts off what an enemy has done as the threat phase plays", () => {
    const game = newGame({ threats: ["heightened-security", "imperial-guard"] });
    const guard = spawn(game, "imperial-guard", "B2");
    game.record = true;
    endTurn(game);
    endTurn(game);
    const at = (type: string) =>
      game.updates
        .filter((u) => u.event.type === type)
        .map((u) => {
          const { to, attacks } = enemyForecast(u.state, guard);
          return [to, attacks];
        });
    expect(at("enemyMoved")).toEqual([[null, ["spider", "lydia"]]]);
    expect(at("enemyAttacked")).toEqual([
      [null, ["lydia"]],
      [null, []],
    ]);
    expect(at("alarm")).toEqual([[null, []]]);
    expect(game.state.round).toBe(2);
    expect(enemyForecast(game.state, guard).attacks).toEqual(["spider", "lydia"]);
  });

  it("leaves out a rogue the attacks before its own would kill", () => {
    const game = newGame({ threats: ["heightened-security", "heightened-security"] });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    place(game, "lydia", "D2");
    const first = spawn(game, "imperial-guard", "B1");
    const stays = spawn(game, "imperial-guard", "B1");
    const enters = spawn(game, "imperial-guard", "B2");
    const late = "The attacks before its own would kill Spider.";
    expect(enemyForecast(game.state, first).attacks).toEqual(["spider"]);
    expect(enemyForecast(game.state, stays)).toEqual({
      why: "attacks",
      to: null,
      attacks: [],
      text: `Stays. ${late}`,
    });
    expect(enemyForecast(game.state, enters)).toEqual({
      why: "enters",
      to: "B1",
      attacks: [],
      text: `Moves to Cell Block A. ${late}`,
    });
    game.record = true;
    endTurn(game);
    endTurn(game);
    // From the blow on, before its damage is dealt, nobody else has him to attack.
    const blow = game.updates.find((u) => u.event.type === "enemyAttacked");
    if (!blow) throw new Error("no attack");
    for (const uid of [first, stays, enters])
      expect(enemyForecast(blow.state, uid).attacks).toEqual([]);
    expect(
      game.state.log.flatMap((e) => (e.type === "enemyAttacked" ? [[e.enemy, e.rogue]] : [])),
    ).toEqual([[first, "spider"]]);
  });

  it("counts an attack that waits on Dodge as landing", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    place(game, "lydia", "D2");
    spawn(game, "imperial-guard", "B1");
    const second = spawn(game, "imperial-guard", "B1");
    endTurn(game);
    endTurn(game);
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(enemyForecast(game.state, second).attacks).toEqual([]);
    game.choose("spider", `play:${inHand(game, "spider", "dodge")}`);
    // Dodged: he is there for the second.
    expect(
      game.state.log.flatMap((e) => (e.type === "enemyAttacked" ? [e.enemy] : [])).at(-1),
    ).toBe(second);
  });

  it("gives a Hunter nobody to hunt while every rogue is hidden", () => {
    const game = newGame();
    const varick = spawn(game, "varick", "B2");
    for (const r of game.state.rogues) r.hidden = true;
    expect(enemyForecast(game.state, varick)).toMatchObject({ to: null, why: "noRogue" });
  });

  it("agrees with where enemies then go and whom they attack, ties included", () => {
    for (let seed = 1; seed <= 6; seed++) {
      for (const [defId, from] of [
        ["imperial-guard", "B2"],
        ["imperial-guard", "D2"],
        ["varick", "B2"],
        ["varick", "D4"],
      ] as const) {
        const game = newGame({
          seed,
          threats: ["heightened-security", "heightened-security"],
        });
        place(game, "spider", "A2");
        const uid = spawn(game, defId, from);
        const { to, attacks } = enemyForecast(game.state, uid);
        const { length } = game.state.log;
        endTurn(game);
        endTurn(game);
        const at = `${defId} from ${from}, seed ${seed}`;
        expect(game.state.enemies[0]?.location, at).toBe(to ?? from);
        expect(
          game.state.log
            .slice(length)
            .flatMap((e) => (e.type === "enemyAttacked" ? [e.rogue] : [])),
          at,
        ).toEqual(attacks);
      }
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
    for (const { uid } of game.state.enemies) {
      enemySight(game.state, uid);
      enemyForecast(game.state, uid);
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
