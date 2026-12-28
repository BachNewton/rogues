import { describe, expect, it } from "vitest";
import { getLocationDef, getScenario, locationText } from "./content/registry.ts";
import type { Game } from "./game.ts";
import { roundOutlook, roundProgress } from "./round.ts";
import { enemyForecast } from "./sight.ts";
import { endTurn, inHand, newGame, pending } from "./testing.ts";
import type { GameEvent } from "./types.ts";
import { enemyNote, promptNote, stepNote, turnLeft, wouldSettle } from "./why.ts";

describe("roundProgress", () => {
  it("has Refresh done and the rest to come during the turns", () => {
    const game = newGame();
    expect(roundProgress(game.state)).toMatchObject({
      round: 1,
      refresh: "done",
      phaseEnd: "next",
      threat: "next",
    });
    expect(roundProgress(game.state).threatSteps.map((s) => s.status)).toEqual([
      "next",
      "next",
      "next",
      "next",
    ]);
  });

  it("names the threat phase's step while an encounter waits", () => {
    // Heightened Security asks nothing, so a second-round test needs a window: an enemy's attack.
    const game = newGame({ encounters: ["imperial-guard", "imperial-guard"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    // The guard attacks; Lydia can dodge, so a window opens in the attack step.
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    const attack = roundProgress(game.state);
    expect(attack.threat).toBe("now");
    expect(attack.phaseEnd).toBe("done");
    expect(attack.threatSteps.map((s) => `${s.label}:${s.status}`)).toEqual([
      "Move:done",
      "Attack:now",
      "Alarm:next",
      "Encounters:next",
    ]);
  });

  it("starts the next round's steps afresh", () => {
    const game = newGame();
    endTurn(game);
    endTurn(game);
    // Whatever the encounters ask, the first answer will do.
    while (game.state.round === 1) {
      const prompt = pending(game);
      const option = prompt.options.find((o) => o.kind !== "play" && o.kind !== "ability");
      if (!option) throw new Error("nothing to answer with");
      game.choose(option.player, option.id);
    }
    expect(game.state.round).toBe(2);
    expect(roundProgress(game.state)).toMatchObject({ refresh: "done", threat: "next" });
    expect(game.state.log.filter((e) => e.type === "threatStep").map((e) => e.step)).toEqual([
      "move",
      "attack",
      "alarm",
      "encounters",
    ]);
  });
});

describe("promptNote", () => {
  it("says what a lock pick's success does, with the room's locks", () => {
    const game = newGame();
    expect(promptNote(game.state)).toBeNull();
    game.choose("spider", "pickLock:B1");
    expect(promptNote(game.state)).toBe("A success removes a lock from Cell Block A, which has 4.");
  });

  it("warns of an enemy in the acting rogue's room, and says what an attack does", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(promptNote(game.state)).toBe(
      "Imperial Guard is here. It attacks in the threat phase unless Spider is hidden or gone by then.",
    );
    const attack = pending(game).options.find((o) => o.kind === "attack");
    if (!attack) throw new Error("no attack");
    game.choose("spider", attack.id);
    expect(promptNote(game.state)).toMatch(
      /^A success deals 1 damage to Imperial Guard, which has \d health left\.$/,
    );
  });

  it("says what incoming damage would leave", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    endTurn(game);
    endTurn(game);
    const trigger = pending(game).trigger;
    expect(trigger?.kind).toBe("wouldTakeDamage");
    expect(promptNote(game.state)).toMatch(/^It would leave \w+ with \d of \d health\.$/);
  });
});

describe("wouldSettle", () => {
  /** What a success of the test waiting would settle. */
  const settles = (game: Game) => {
    const { trigger } = pending(game);
    if (trigger?.kind !== "beforeTest") throw new Error("No test waiting");
    return wouldSettle(game.state, trigger.test);
  };

  it("says when a lock pick would open the room, counting what is added to it", () => {
    const pick = (locks: number, ...boosts: string[]) => {
      const game = newGame();
      game.debug({ op: "setLocks", cell: "B1", locks });
      for (const defId of boosts) game.debug({ op: "giveCard", rogue: "spider", defId });
      game.debug({ op: "setGear", rogue: "spider", value: 10 });
      game.choose("spider", "pickLock:B1");
      for (const defId of boosts) game.choose("spider", `play:${inHand(game, "spider", defId)}`);
      return settles(game);
    };
    expect(pick(1)).toBe("Opens");
    expect(pick(2)).toBeNull();
    // Finesse picks one more.
    expect(pick(2, "finesse")).toBe("Opens");
  });

  it("says when an attack would kill, by the health the enemy has left", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const attack = `attack:${game.state.enemies[0]?.uid}`;
    game.choose("spider", attack);
    expect(settles(game)).toBeNull();
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", "roll");
    game.choose("spider", attack);
    expect(settles(game)).toBe("Kills it");
  });
});

describe("turnLeft", () => {
  /** A game at the end of Spider's four actions, with these cards added to his hand first. */
  function spent(...defIds: string[]) {
    const game = newGame();
    for (const defId of defIds) game.debug({ op: "giveCard", rogue: "spider", defId });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    for (let i = 0; i < 4; i++) game.choose("spider", "draw");
    return game;
  }

  it("says at the start of a turn that it can be held, and who holding passes it to", () => {
    const game = newGame();
    expect(turnLeft(game.state, "spider")).toEqual({
      title: "4 actions left",
      detail: "Spider can act now, or hold and pass the turn to Lydia.",
      onlyEndTurn: false,
    });
    game.choose("spider", "endTurn");
    // The last rogue left to act has nobody to pass it to.
    expect(turnLeft(game.state, "lydia")).toMatchObject({ title: "4 actions left", detail: null });
  });

  it("counts the actions left", () => {
    const game = newGame();
    game.choose("spider", "draw");
    expect(turnLeft(game.state, "spider")).toEqual({
      title: "3 actions left",
      detail: null,
      onlyEndTurn: false,
    });
    for (let i = 0; i < 2; i++) game.choose("spider", "draw");
    expect(turnLeft(game.state, "spider").title).toBe("1 action left");
  });

  it("says when ending the turn is all that's left, whoever is looking", () => {
    const { state } = spent();
    const nothing = {
      title: "Nothing left to do",
      detail: "All that's left is for Spider to end the turn.",
      onlyEndTurn: true,
    };
    expect(turnLeft(state, "spider")).toEqual(nothing);
    // A partner's screen has none of Spider's options.
    const partner = { ...state, pending: state.pending && { ...state.pending, options: [] } };
    expect(turnLeft(partner, "spider")).toEqual(nothing);
  });

  it("says when something free can still be done", () => {
    const game = spent("quick");
    expect(pending(game).options.map((o) => o.kind)).toEqual(["play", "endTurn"]);
    expect(turnLeft(game.state, "spider")).toEqual({
      title: "No actions left",
      detail: "Spider can still do what costs no action.",
      onlyEndTurn: false,
    });
  });

  it("leaves out the warning about an enemy once nothing can be done about it", () => {
    const quick = spent("quick");
    quick.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(promptNote(quick.state)).toMatch(/^Imperial Guard is here/);
    const nothing = spent();
    nothing.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(promptNote(nothing.state)).toBeNull();
  });
});

describe("enemyNote", () => {
  it("says what an enemy does in the threat phase, and nothing for another card", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" });
    const guard = game.state.enemies[0];
    if (!guard) throw new Error("no guard");
    expect(enemyNote(game.state, guard.uid)).toBe(
      "In the threat phase it attacks every rogue in its room who isn't hidden, for 1 damage each.",
    );
    expect(enemyNote(game.state, game.state.rogues[0]?.hand[0] ?? -1)).toBeNull();
  });
});

describe("stepNote", () => {
  /**
   * Its line for what the last command did from one event, the `nth` of its
   * type (from 0), to the first of another after it.
   */
  function note(
    game: Game,
    [first, last]: [GameEvent["type"], GameEvent["type"]],
    nth = 0,
  ): string | null {
    const { updates } = game;
    const start = updates.flatMap((u, i) => (u.event.type === first ? [i] : []))[nth];
    if (start === undefined) throw new Error(`No ${first} ${nth}`);
    const end = updates.findIndex((u, i) => i >= start && u.event.type === last);
    const update = updates[end];
    if (!update) throw new Error(`No ${last} after ${first} ${nth}`);
    return stepNote(
      update.state,
      updates.slice(start, end + 1).map((u) => u.event),
    );
  }

  it("says why each thing the threat phase does matters, as the game stood just after it", () => {
    const game = newGame({ encounters: ["heightened-security", "imperial-guard"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    game.record = true;
    endTurn(game);
    endTurn(game);
    // Nothing was asked all the way into round 2: one command played the whole threat phase.
    expect(game.state.round).toBe(2);
    expect(note(game, ["enemyMoved", "enemyMoved"])).toBe(
      "In the threat phase it attacks every rogue in its room who isn't hidden, for 1 damage each.",
    );
    expect(note(game, ["enemyAttacked", "damage"])).toBe("Spider has 7 of 8 health left.");
    expect(note(game, ["encounterDrawn", "encounterResolved"])).toBe(
      "Cell Block A now has 6 locks to pick.",
    );
    expect(note(game, ["encounterDrawn", "encounterResolved"], 1)).toBe(
      "It attacks Spider and Lydia in the threat phase unless each is hidden or gone by then.",
    );
  });

  it("says when the Alarm next escalates, and never what any threshold will do", () => {
    const { alarmThresholds } = getScenario("jailbreak");
    for (let from = 0; from < 20; from++) {
      const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
      for (const { level } of alarmThresholds) {
        if (level <= from) game.state.alarmThresholdsReached.push(level);
      }
      game.debug({ op: "setAlarm", value: from });
      const { text, short } = roundOutlook(game.state).alarm;
      expect([text, short]).toEqual([`It rises to ${from + 1}.`, `Rises to ${from + 1}`]);
      game.record = true;
      endTurn(game);
      endTurn(game);
      const next = alarmThresholds.find((t) => t.level > from);
      // The rise that reaches one says nothing: what it did is told next.
      const said = next?.level === from + 1 ? null : `Next escalation at ${next?.level}`;
      expect(note(game, ["alarm", "alarm"]), `from ${from}`).toBe(said);
    }
  });
});

describe("locationText", () => {
  it("is a room's On Reveal and its rules, without what a tabletop player sets up", () => {
    const text = (id: string) => locationText(getLocationDef(id));
    expect(text("sudden-portcullis")).toBe("On Reveal: Place 1P locks on this location.");
    expect(text("barracks")).toMatch(
      /^On Reveal: Two Imperial Guards appear here\. As an action: /,
    );
    expect(text("cell-block-a")).toMatch(/^As an action, draw a card/);
    expect(text("cell-block-gate")).toMatch(/^When you end your turn here/);
    expect(text("prison-cell")).toBe("");
  });
});

describe("roundOutlook", () => {
  const shorts = (game: Game) => {
    const { phaseEnd, move, attack, alarm, encounters } = roundOutlook(game.state);
    return [phaseEnd, move, attack, alarm, encounters].map((o) => o.short);
  };

  it("says a threat phase with no enemies does nothing but raise the Alarm and deal cards", () => {
    const game = newGame();
    expect(shorts(game)).toEqual([
      "Nothing to resolve",
      "No enemies",
      "No enemies",
      "Rises to 1",
      "2 cards",
    ]);
  });

  it("names a card that acts at the end of the player phase, while a rogue is in its room", () => {
    const game = newGame({ encounters: ["grasping-shadows", "heightened-security"] });
    endTurn(game);
    endTurn(game);
    expect(roundOutlook(game.state).phaseEnd).toMatchObject({
      count: 1,
      short: "Grasping Shadows",
    });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "A1" });
    expect(roundOutlook(game.state).phaseEnd).toMatchObject({ count: 0, short: "No one there" });
  });

  it("counts an enemy that will move in on a rogue as one that will then attack", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    expect(shorts(game).slice(1, 3)).toEqual(["1 will move", "1 will attack"]);
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(shorts(game).slice(1, 3)).toEqual(["1 will move", "2 will attack"]);
  });

  it("says why nothing moves or attacks", () => {
    const far = newGame();
    far.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" });
    expect(shorts(far).slice(1, 3)).toEqual(["No one in reach", "No one beside them"]);
    const near = newGame();
    near.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(shorts(near).slice(1, 3)).toEqual(["All stay to attack", "1 will attack"]);
  });

  it("leaves an enemy a card keeps in its room out of those that move, as its own card says", () => {
    const game = newGame({ rogues: ["lydia", "spider"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "lure" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "placeRogue", rogue: "spider", cell: "B2" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.choose("lydia", `play:${inHand(game, "lydia", "lure")}`);
    const none = pending(game).options.find((o) => o.id === "choice:none");
    if (none) game.choose("lydia", none.id);
    // Lydia gone from the room, the guard would go to Spider next door if it could.
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "D3" });
    const guard = game.state.enemies[0];
    if (!guard) throw new Error("no guard");
    expect(enemyForecast(game.state, guard.uid)).toMatchObject({ to: null, why: "kept" });
    expect(shorts(game).slice(1, 3)).toEqual(["None can move", "No one beside them"]);
    expect(roundOutlook(game.state).move.text).toBe(
      "Lure keeps every enemy where it is until the round ends.",
    );
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A2" });
    game.debug({ op: "placeRogue", rogue: "lydia", cell: "A2" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "C2" });
    // Of the three, one has a rogue with it, one is kept, and one goes to Spider.
    expect(shorts(game).slice(1, 3)).toEqual(["1 will move", "2 will attack"]);
  });

  it("leaves an enemy a hidden Grav keeps in or out of their room out of those that move", () => {
    const game = newGame({ rogues: ["grav", "spider"] });
    game.debug({ op: "setGear", rogue: "grav", value: 9 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    game.debug({ op: "giveCard", rogue: "grav", defId: "invisibility" });
    expect(shorts(game).slice(1, 3)).toEqual(["1 will move", "1 will attack"]);
    game.choose("grav", `play:${inHand(game, "grav", "invisibility")}`);
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("grav", "roll");
    expect(shorts(game).slice(1, 3)).toEqual(["None can move", "No one beside them"]);
    expect(roundOutlook(game.state).move.text).toBe(
      "Grav keeps every enemy where it is while hidden.",
    );
  });

  it("counts only what a step being played has left, and never changes the game", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    game.record = true;
    endTurn(game);
    endTurn(game);
    const at = (type: GameEvent["type"]) =>
      game.updates.filter((u) => u.event.type === type).map((u) => u.state);
    const before = JSON.stringify(at("enemyMoved"));
    expect(at("enemyMoved").map((s) => roundOutlook(s).move.count)).toEqual([1, 0]);
    expect(at("enemyMoved").map((s) => roundOutlook(s).attack.count)).toEqual([2, 2]);
    expect(at("enemyAttacked").at(-1)).toBeDefined();
    expect(JSON.stringify(at("enemyMoved"))).toBe(before);
  });
});
