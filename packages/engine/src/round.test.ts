import { describe, expect, it } from "vitest";
import { getLocationDef, locationText } from "./content/registry.ts";
import { Game } from "./game.ts";
import { roundProgress, threatSummary } from "./round.ts";
import {
  answer,
  endTurn,
  inHand,
  newGame,
  onlyAnswer,
  pending,
  randomOption,
  randomSource,
  type TestSetup,
} from "./testing.ts";
import type { Prompt } from "./types.ts";
import { enemyNote, promptNote, stepNote, turnLeft } from "./why.ts";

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

describe("threatSummary", () => {
  it("counts the enemies, and those standing with a rogue they see", () => {
    const game = newGame();
    expect(threatSummary(game.state)).toBe("No enemies");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "D3" });
    expect(threatSummary(game.state)).toBe("1 enemy");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(threatSummary(game.state)).toBe("2 enemies, 1 will attack");
  });
});

describe("promptNote", () => {
  it("says what a lock pick's success does, with the room's locks", () => {
    const game = newGame();
    expect(promptNote(game.state)).toBeNull();
    game.choose("spider", "pickLock:B1");
    expect(promptNote(game.state)).toBe("A success removes a lock from Cell Block A, which has 4.");
  });

  it("says how a roll stands while it can still be changed", () => {
    const game = newGame({ dice: [2, 3] });
    game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.choose("spider", "pickLock:B1");
    game.choose("spider", "roll");
    if (pending(game).trigger?.kind === "afterRoll") {
      expect(promptNote(game.state)).toBe("The roll is 1 short of 8.");
    }
  });

  it("warns of an enemy in the acting rogue's room, and says what an attack does", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    expect(promptNote(game.state)).toBe(
      "Imperial Guard is here, and attacks in the threat phase unless Spider is hidden or gone by then.",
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

describe("turnLeft", () => {
  /** A game at the end of Spider's four actions, with these cards added to his hand first. */
  function spent(...defIds: string[]) {
    const game = newGame();
    for (const defId of defIds) game.debug({ op: "giveCard", rogue: "spider", defId });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    for (let i = 0; i < 4; i++) game.choose("spider", "draw");
    return game;
  }

  it("counts the actions left", () => {
    const game = newGame();
    expect(turnLeft(game.state, "spider")).toEqual({
      title: "4 actions left",
      detail: null,
      onlyEndTurn: false,
    });
    for (let i = 0; i < 3; i++) game.choose("spider", "draw");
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

describe("beats", () => {
  /** Each step the last command played: the state at its beat, and what it logged. */
  function steps(game: ReturnType<typeof newGame>) {
    return game.beats.map(({ state, from }) => {
      const events = state.log.slice(from);
      return { state, events, types: events.map((e) => e.type) };
    });
  }

  it("are not kept unless the driver is asked to record them", () => {
    const game = newGame();
    endTurn(game);
    endTurn(game);
    expect(game.beats).toEqual([]);
  });

  it("keep the game as it stood at each step the rules played on their own", () => {
    const game = newGame({ encounters: ["heightened-security", "imperial-guard"] });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    game.record = true;
    endTurn(game);
    endTurn(game);
    // No prompt all the way into round 2: one command played the whole threat phase.
    expect(game.state.round).toBe(2);
    const played = steps(game);
    expect(played.every((s) => s.state.pending === null)).toBe(true);
    const kinds = played.map((s) =>
      s.types.includes("enemyMoved")
        ? "move"
        : s.types.includes("enemyAttacked")
          ? "attack"
          : s.types.includes("alarm")
            ? "alarm"
            : s.types.includes("encounterDrawn")
              ? "encounter"
              : s.types.includes("roundStarted")
                ? "refresh"
                : s.types.join("+"),
    );
    expect(kinds).toEqual([
      "phase",
      "move",
      "attack",
      "attack",
      "alarm",
      "encounter",
      "encounter",
      "refresh",
    ]);
    // The guard had moved in by its beat, and each rogue's health is as the attack left it.
    const move = played[1];
    expect(move?.state.enemies[0]?.location).toBe("B1");
    expect(stepNote(move?.state ?? game.state, move?.events ?? [])).toBe(
      "In the threat phase it attacks every rogue in its room who isn't hidden, for 1 damage each.",
    );
    const attack = played[2];
    expect(attack?.state.rogues[0]?.health).toBe(7);
    expect(attack?.state.rogues[1]?.health).toBe(6);
    expect(stepNote(attack?.state ?? game.state, attack?.events ?? [])).toBe(
      "Spider has 7 of 8 health left.",
    );
    expect(played[3]?.state.rogues[1]?.health).toBe(5);
    // Heightened Security asked nothing: its beat has the locks it added.
    const security = played[5];
    expect(stepNote(security?.state ?? game.state, security?.events ?? [])).toBe(
      "Cell Block A now has 6 locks to pick.",
    );
    const guard = played[6];
    expect(stepNote(guard?.state ?? game.state, guard?.events ?? [])).toBe(
      "It attacks Spider and Lydia in the threat phase, unless each is hidden or gone by then.",
    );
  });

  it("change nothing: a recorded game and an unrecorded one are the same game", () => {
    const play = (record: boolean) => {
      const game = newGame({ encounters: ["heightened-security", "imperial-guard"] });
      game.record = record;
      endTurn(game);
      endTurn(game);
      return JSON.stringify(game.state);
    };
    expect(play(true)).toBe(play(false));
  });

  it("mark a step with nothing in it, so the round can be shown passing through it", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.record = true;
    endTurn(game);
    endTurn(game);
    const played = steps(game);
    expect(played[1]?.types).toEqual(["phase", "threatStep"]);
    expect(played[2]?.types).toEqual(["threatStep"]);
    expect(stepNote(played[3]?.state ?? game.state, played[3]?.events ?? [])).toBe(
      "At Alarm 10: Put Varick into play in the Front Office.",
    );
  });
});

describe("a step that asked something on the way", () => {
  it("still says all it did: an attack that waited on a response has the attack in it", () => {
    const game = newGame({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.record = true;
    endTurn(game);
    game.choose("lydia", "endTurn");
    // Spider's attack is a step already; Lydia's waits on her Dodge.
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    game.choose("lydia", "pass:lydia");
    const [attack] = game.beats;
    const types = attack?.state.log.slice(attack.from).map((e) => e.type);
    expect(types).toEqual(["enemyAttacked", "damage"]);
  });
});

describe("a test's result", () => {
  /** A recorded game. */
  function recorded(setup: TestSetup = {}) {
    const game = newGame(setup);
    game.record = true;
    return game;
  }
  type Recorded = ReturnType<typeof recorded>;
  /** Rolls these dice for the test waiting. */
  function rollDice(game: Recorded, a: number, b: number) {
    game.debug({ op: "forceDice", values: [a, b] });
    const [player] = pending(game).players;
    if (!player) throw new Error("nobody to roll");
    game.choose(player, "roll");
  }
  /** What each step of the last command logged. */
  const told = (game: Recorded) =>
    game.beats.map(({ state, from }) => state.log.slice(from).map((e) => e.type));
  const resolved = (steps: string[][]) =>
    steps.filter((types) => types.includes("testResolved")).length;
  it("has no beat when the tester's own turn goes on", () => {
    const game = recorded();
    game.choose("spider", "pickLock:B1");
    rollDice(game, 6, 5);
    expect(pending(game)).toMatchObject({ kind: "action", players: ["spider"] });
    expect(game.beats).toEqual([]);
    // Ending the turn afterwards doesn't bring it back.
    game.choose("spider", "endTurn");
    expect(game.beats).toEqual([]);
  });

  it("has no beat when the roll spent the last action: the turn waits for its rogue to end it", () => {
    const game = recorded();
    for (let i = 0; i < 3; i++) game.choose("spider", "draw");
    game.choose("spider", "pickLock:B1");
    rollDice(game, 6, 5);
    expect(pending(game).options.map((o) => o.id)).toEqual(["endTurn"]);
    expect(game.beats).toEqual([]);
    game.choose("spider", "endTurn");
    expect(pending(game).players).toEqual(["lydia"]);
    expect(game.beats).toEqual([]);
  });

  it("comes before the steps that follow the last turn of the round", () => {
    const game = recorded({ encounters: ["heightened-security", "heightened-security"] });
    game.debug({ op: "giveInjury", rogue: "lydia", defId: "sprained-ankle" });
    endTurn(game);
    endTurn(game);
    rollDice(game, 1, 2);
    const steps = told(game);
    expect(steps[0]).toContain("testResolved");
    expect(steps[1]).toEqual(["phase"]);
    expect(resolved(steps)).toBe(1);
  });

  it("is a beat when the roll got the tester killed, the end of the game included", () => {
    const game = recorded({ rogues: ["spider"] });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.debug({ op: "setHealth", rogue: "spider", value: 1 });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(game.over).toBe(true);
    expect(told(game)).toHaveLength(1);
    expect(told(game)[0]).toEqual(expect.arrayContaining(["testResolved", "damage", "died"]));
    expect(game.beats[0]?.state.result).toBeNull();
  });

  it("is a beat before a choice the same card asks, which answering doesn't repeat", () => {
    const game = recorded({ rogues: ["falo", "spider"] });
    game.debug({ op: "setGear", rogue: "falo", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    // A second locked room next door, so there is a choice to make.
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    game.choose("falo", `play:${inHand(game, "falo", "spycraft")}`);
    onlyAnswer(game);
    rollDice(game, 6, 6);
    expect(pending(game).message).toBe("Remove two locks where?");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "hidden"]]);
    game.choose("falo", "choice:B1");
    expect(pending(game).kind).toBe("action");
    expect(game.beats).toEqual([]);
  });

  it("is a beat before Holding Cells' choice", () => {
    const game = recorded();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
    game.choose("spider", "location:deal");
    rollDice(game, 6, 6);
    expect(pending(game).message).toBe("Your end of the deal");
    expect(resolved(told(game))).toBe(1);
  });

  it("is a beat before the damage window an attack back opens", () => {
    const game = recorded();
    game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    game.choose("spider", `attack:${game.state.enemies[0]?.uid}`);
    rollDice(game, 1, 2);
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "enemyAttacked"]]);
    game.choose("spider", "pass:spider");
    expect(game.beats).toEqual([]);
  });

  it("is a beat before the window after a move", () => {
    const game = recorded({ rogues: ["lydia", "spider"] });
    game.debug({ op: "setGear", rogue: "lydia", value: 5 });
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.choose("lydia", `play:${inHand(game, "lydia", "silent-boots")}`);
    game.choose("lydia", "move:B2");
    rollDice(game, 1, 2);
    expect(pending(game).trigger?.kind).toBe("afterMove");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "alarm"]]);
    // The Boots' own test is followed by Lydia's turn: no beat.
    const boots = pending(game).options.find((o) => o.kind === "ability");
    game.choose("lydia", boots?.id ?? "");
    rollDice(game, 6, 6);
    expect(pending(game).kind).toBe("action");
    expect(game.beats).toEqual([]);
  });

  it("splits an encounter that asks something after its test, whether or not anyone was recording", () => {
    const play = (record: boolean) => {
      const game = newGame({ encounters: ["hail-of-arrows", "heightened-security"] });
      game.debug({ op: "giveCard", rogue: "spider", defId: "dodge" });
      game.debug({ op: "setGear", rogue: "spider", value: 5 });
      game.record = record;
      endTurn(game);
      game.choose("lydia", "endTurn");
      rollDice(game, 1, 2);
      return game;
    };
    const game = play(true);
    expect(pending(game).trigger?.kind).toBe("wouldTakeDamage");
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved"]]);
    game.choose("spider", "pass:spider");
    // What came of it is the encounter's own step, without the test again.
    expect(told(game)[0]).toEqual(["damage", "cardMoved", "encounterResolved"]);
    expect(resolved(told(game))).toBe(0);
    // A game rebuilt at the window, with nobody recording until then, says the same.
    const rebuilt = play(false);
    rebuilt.record = true;
    rebuilt.choose("spider", "pass:spider");
    expect(told(rebuilt)).toEqual(told(game));
  });

  it("is told once in every game: in one step, or on the tester's own turn", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const game = new Game({ seed, rogues: ["spider", "lydia", "zara", "falo"] });
      game.record = true;
      const random = randomSource(seed);
      for (let n = 0; n < 400 && game.state.pending; n++) {
        const before = game.state.log.length;
        let end = before;
        answer(game, randomOption(game.state.pending, random), random);
        for (const { state, from } of game.beats) {
          // Steps never overlap, so nothing in the log is told twice.
          if (end !== before) expect(from).toBeGreaterThanOrEqual(end);
          end = state.log.length;
        }
        const last = game.state.log.slice(before).find((e) => e.type === "testResolved");
        if (last?.type !== "testResolved") continue;
        const showing = told(game).filter((types) => types.includes("testResolved")).length;
        const next: Prompt | null = game.state.pending;
        const ownTurn = next?.kind === "action" && next.players[0] === last.test.rogue;
        if (showing === 0) expect(ownTurn).toBe(true);
        else expect(showing).toBe(1);
      }
    }
  });

  it("is a beat after Sprained Ankle's test, at the end of the turn", () => {
    const game = recorded();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    expect(pending(game).message).toContain("Sprained Ankle");
    rollDice(game, 6, 5);
    expect(pending(game).players).toEqual(["lydia"]);
    expect(told(game)).toEqual([["testStarted", "rolled", "testResolved", "cardMoved"]]);
    expect(game.beats[0]?.state.activeRogue).toBe("spider");
  });
});

describe("a room's On Reveal", () => {
  /** Spider about to walk from one room, face up, into the next, with every step recorded. */
  function beside(from: string, to: string, setup: TestSetup = {}) {
    const game = newGame(setup);
    game.debug({ op: "placeRogue", rogue: "spider", cell: from });
    game.debug({ op: "reveal", cell: from });
    game.debug({ op: "setLocks", cell: from, locks: 0 });
    game.debug({ op: "setLocks", cell: to, locks: 0 });
    game.record = true;
    return game;
  }
  type Recorded = ReturnType<typeof beside>;
  const told = (game: Recorded) =>
    game.beats.map(({ state, from }) => state.log.slice(from).map((e) => e.type));
  const note = (game: Recorded) => {
    const [beat] = game.beats;
    return beat ? stepNote(beat.state, beat.state.log.slice(beat.from)) : null;
  };

  it("is a beat when it did something, from the move on, though the mover's turn goes on", () => {
    const portcullis = beside("D4", "C4");
    portcullis.choose("spider", "move:C4");
    expect(told(portcullis)).toEqual([["moved", "revealed", "locks"]]);
    expect(portcullis.beats[0]?.state.pending).toBeNull();
    expect(pending(portcullis)).toMatchObject({ kind: "action", players: ["spider"] });
    expect(note(portcullis)).toBe("Sudden Portcullis now has 2 locks to pick.");

    const patrol = beside("D2", "C2");
    patrol.choose("spider", "move:C2");
    expect(told(patrol)).toEqual([["moved", "revealed", "cardMoved"]]);
    expect(note(patrol)).toMatch(/^It attacks Spider in the threat phase/);

    const barracks = beside("D4", "E4");
    barracks.choose("spider", "move:E4");
    expect(told(barracks)).toEqual([["moved", "revealed", "cardMoved", "cardMoved", "shuffled"]]);
    expect(note(barracks)).toMatch(/^They attack Spider in the threat phase/);
  });

  it("is a beat when it moved an enemy in: Barracks, and Front Office with Varick elsewhere", () => {
    const barracks = beside("D4", "E4");
    barracks.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    barracks.choose("spider", "move:E4");
    expect(told(barracks)).toEqual([["moved", "revealed", "enemyMoved"]]);
    expect(note(barracks)).toMatch(/^It attacks Spider/);

    const office = beside("C4", "B4");
    office.debug({ op: "spawnEnemy", defId: "varick", cell: "A1" });
    office.choose("spider", "move:B4");
    expect(told(office)).toEqual([["moved", "revealed", "enemyMoved"]]);
  });

  it("is a beat in the Front Office with the Alarm low, and none with it high", () => {
    const low = beside("C4", "B4");
    low.choose("spider", "move:B4");
    expect(told(low)).toEqual([["moved", "revealed", "cardMoved"]]);

    const high = beside("C4", "B4");
    high.debug({ op: "setAlarm", value: 10 });
    high.choose("spider", "move:B4");
    expect(high.state.enemies).toEqual([]);
    expect(high.beats).toEqual([]);
  });

  it("is no beat in a room without one, nor in a room already face up", () => {
    const hall = beside("B2", "A2");
    hall.choose("spider", "move:A2");
    expect(hall.beats).toEqual([]);

    const trapped = beside("B1", "B2");
    trapped.choose("spider", "move:B2");
    expect(pending(trapped).kind).toBe("test");
    expect(trapped.beats).toEqual([]);

    const again = beside("D2", "C2");
    again.debug({ op: "reveal", cell: "C2" });
    again.choose("spider", "move:C2");
    expect(again.beats).toEqual([]);
  });

  it("comes before the window after the move", () => {
    const game = beside("D2", "C2");
    game.debug({ op: "giveCard", rogue: "spider", defId: "silent-boots" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.choose("spider", `play:${inHand(game, "spider", "silent-boots")}`);
    game.choose("spider", "move:C2");
    expect(pending(game).trigger?.kind).toBe("afterMove");
    expect(told(game)).toEqual([["moved", "revealed", "cardMoved"]]);
  });

  it("is a beat for a move made by a card, and by an answer after a test already told", () => {
    const quick = beside("D2", "C2");
    quick.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    quick.debug({ op: "setGear", rogue: "spider", value: 9 });
    quick.choose("spider", `play:${inHand(quick, "spider", "quick")}`);
    quick.choose("spider", "choice:C2");
    expect(told(quick)).toEqual([["moved", "revealed", "cardMoved"]]);

    // Lydia removes the last lock and moves in: the roll's result, then the reveal.
    const lydia = beside("D2", "C2", { rogues: ["lydia", "spider"] });
    lydia.debug({ op: "placeRogue", rogue: "lydia", cell: "D2" });
    lydia.debug({ op: "setLocks", cell: "C2", locks: 1 });
    lydia.debug({ op: "forceDice", values: [6, 5] });
    lydia.choose("lydia", "pickLock:C2");
    lydia.choose("lydia", "roll");
    expect(told(lydia)).toEqual([["testStarted", "rolled", "testResolved", "locks"]]);
    lydia.choose("lydia", "choice:yes");
    expect(told(lydia)).toEqual([["moved", "revealed", "cardMoved"]]);
  });
});

describe("locationText", () => {
  it("is a room's On Reveal and its rules, without what a tabletop player sets up", () => {
    const text = (id: string) => locationText(getLocationDef(id));
    expect(text("sudden-portcullis")).toBe("On Reveal: Place 1P locks on this location.");
    expect(text("barracks")).toMatch(/^On Reveal: Move all Imperial Guards .* As an action: /);
    expect(text("cell-block-a")).toMatch(/^As an action, draw a card/);
    expect(text("cell-block-gate")).toBe("");
  });
});
