import { describe, expect, it } from "vitest";
import { resolvedTestTerms, resolvedTestTotals, successChance, testStatus } from "./preview.ts";
import { endTurn, inHand, newGame, onlyAnswer, pending, roll } from "./testing.ts";

describe("successChance", () => {
  it("counts double 1s as failure and double 6s as success", () => {
    expect(successChance(100, 2)).toBeCloseTo(35 / 36);
    expect(successChance(-100, 30)).toBeCloseTo(1 / 36);
  });

  it("matches 2d6 odds in between", () => {
    // 2d6 >= 7: 21 of 36 outcomes.
    expect(successChance(0, 7)).toBeCloseTo(21 / 36);
  });
});

describe("testStatus", () => {
  it("adds up a lock pick's stat and each boost by its card, with the odds", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "good-luck-charm" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    const charm = inHand(game, "spider", "good-luck-charm");
    game.choose("spider", `play:${charm}`);
    game.choose("spider", "pickLock:B1");
    const test = () => {
      const trigger = pending(game).trigger;
      if (trigger?.kind !== "beforeTest") throw new Error("no test waiting");
      return trigger.test;
    };
    expect(test()).toMatchObject({ cell: "B1", enemy: null, boosts: [] });
    expect(testStatus(game.state, test())).toMatchObject({
      target: 8,
      terms: [{ kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" }],
      modifier: 2,
      total: 2,
      result: null,
    });
    game.choose("spider", `ability:${charm}:luck`);
    const skillful = inHand(game, "spider", "skillful");
    game.choose("spider", `play:${skillful}`);
    const status = testStatus(game.state, test());
    expect(status.terms).toEqual([
      { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" },
      { kind: "boost", label: "Good Luck Charm", value: 1, card: charm },
      { kind: "boost", label: "Skillful", value: 3, card: skillful },
    ]);
    expect(status.modifier).toBe(6);
    expect(status.chance).toBeCloseTo(successChance(6, 8));
  });

  it("names the card whose own attempt carries a bonus", () => {
    const game = newGame();
    const lockpicks = inHand(game, "spider", "lockpicks");
    game.choose("spider", `play:${lockpicks}`);
    game.choose("spider", `ability:${lockpicks}:pick`);
    onlyAnswer(game);
    const trigger = pending(game).trigger;
    if (trigger?.kind !== "beforeTest") throw new Error("no test waiting");
    expect(trigger.test.boosts).toEqual([
      { card: lockpicks, label: "Lockpicks", amount: 2, bonusDamage: 0, extraLocks: 0 },
    ]);
    expect(testStatus(game.state, trigger.test).terms[1]).toMatchObject({
      kind: "boost",
      card: lockpicks,
      value: 2,
    });
  });

  it("gives the outcome once rolled", () => {
    const game = newGame();
    game.debug({ op: "forceDice", values: [3, 3] }); // 6 + Dex 2 = 8 vs 8
    game.choose("spider", "pickLock:B1");
    roll(game);
    const resolved = game.state.log.findLast((e) => e.type === "testResolved");
    if (resolved?.type !== "testResolved") throw new Error("no test resolved");
    const status = testStatus(game.state, resolved.test);
    expect(status).toMatchObject({ total: 8, chance: 1, result: { success: true, total: 8 } });
  });
});

describe("choices", () => {
  it("name the rogue, cell or enemy each answer picks", () => {
    const game = newGame();
    game.debug({ op: "setHealth", rogue: "lydia", value: 4 });
    game.debug({ op: "setHealth", rogue: "spider", value: 4 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "first-aid" });
    game.choose("spider", `play:${inHand(game, "spider", "first-aid")}`);
    expect(pending(game).message).toBe("Treat whom?");
    expect(pending(game).options.map((o) => o.rogue)).toEqual(["spider", "lydia"]);
  });
});

describe("what is being resolved", () => {
  it("gives a basic action's test no source, and a card's test its card", () => {
    const game = newGame();
    game.choose("spider", "pickLock:B1");
    expect(game.state.effects).toEqual([]);
    const basic = pending(game).trigger;
    expect(basic?.kind === "beforeTest" && basic.test.source).toBeNull();
    roll(game);

    const lockpicks = inHand(game, "spider", "lockpicks");
    game.choose("spider", `play:${lockpicks}`);
    game.choose("spider", `ability:${lockpicks}:pick`);
    onlyAnswer(game);
    const source = { kind: "card", card: lockpicks };
    expect(game.state.effects).toEqual([source]);
    const trigger = pending(game).trigger;
    expect(trigger?.kind === "beforeTest" && trigger.test.source).toEqual(source);
    roll(game);
    expect(game.state.effects).toEqual([]);
  });

  it("puts a card's choice and a rogue's ability on the stack while they ask", () => {
    const game = newGame();
    game.debug({ op: "setHealth", rogue: "spider", value: 5 });
    game.debug({ op: "setHealth", rogue: "lydia", value: 3 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "first-aid" });
    const firstAid = inHand(game, "spider", "first-aid");
    game.choose("spider", `play:${firstAid}`);
    expect(pending(game).kind).toBe("choice");
    expect(game.state.effects).toEqual([{ kind: "card", card: firstAid }]);

    const falo = newGame({ rogues: ["falo", "zara"] });
    falo.choose("falo", "pickLock:B1");
    falo.choose("falo", "rogueAbility:falo");
    expect(pending(falo).kind).toBe("choice");
    expect(falo.state.effects).toEqual([{ kind: "rogue", rogue: "falo" }]);
  });
});

describe("resolvedTestTerms", () => {
  it("tells a resolved test's sum again from its log event, whatever the state has become", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "good-luck-charm" });
    const charm = inHand(game, "spider", "good-luck-charm");
    game.choose("spider", `play:${charm}`);
    game.choose("spider", "pickLock:B1");
    game.choose("spider", `ability:${charm}:luck`);
    game.debug({ op: "forceDice", values: [3, 4] });
    roll(game);
    const resolved = game.state.log.findLast((e) => e.type === "testResolved");
    if (resolved?.type !== "testResolved") throw new Error("no test resolved");
    const expected = [
      { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" },
      { kind: "boost", label: "Good Luck Charm", value: 1, card: charm },
    ];
    expect(resolved.result.total).toBe(10);
    expect(resolvedTestTerms(game.state, resolved.test, resolved.result)).toEqual(expected);
    // A round's bonus that comes later belongs to later tests, not to this one.
    game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    game.choose("spider", `play:${inHand(game, "spider", "masterstroke")}`);
    expect(game.state.roundTestBonuses).toHaveLength(1);
    expect(resolvedTestTerms(game.state, resolved.test, resolved.result)).toEqual(expected);
  });

  it("names each card that gave the round a bonus, once the round is over too", () => {
    const game = newGame({ threats: ["heightened-security", "heightened-security"] });
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    const cards = [1, 2].map(() => {
      game.debug({ op: "giveCard", rogue: "spider", defId: "masterstroke" });
      const card = inHand(game, "spider", "masterstroke");
      game.choose("spider", `play:${card}`);
      return card;
    });
    game.debug({ op: "forceDice", values: [3, 4] });
    game.choose("spider", "pickLock:B1");
    const expected = [
      { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" },
      ...cards.map((card) => ({ kind: "standing", label: "Masterstroke", value: 2, card })),
    ];
    const { trigger } = pending(game);
    if (trigger?.kind !== "beforeTest") throw new Error("no test waiting");
    expect(testStatus(game.state, trigger.test).terms).toEqual(expected);
    roll(game);
    endTurn(game);
    endTurn(game);
    expect(game.state.roundTestBonuses).toEqual([]);
    const resolved = game.state.log.find((e) => e.type === "testResolved");
    if (resolved?.type !== "testResolved") throw new Error("no test resolved");
    expect(resolved.result.total).toBe(13);
    expect(resolvedTestTerms(game.state, resolved.test, resolved.result)).toEqual(expected);
  });

  it("says which card adds a second stat", () => {
    const game = newGame();
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    const crowbar = inHand(game, "spider", "crowbar");
    game.choose("spider", `play:${crowbar}`);
    game.choose("spider", `ability:${crowbar}:pick`);
    onlyAnswer(game);
    const { trigger } = pending(game);
    if (trigger?.kind !== "beforeTest") throw new Error("no test waiting");
    expect(testStatus(game.state, trigger.test).terms).toEqual([
      { kind: "stat", label: "Dexterity", value: 2, stat: "dexterity" },
      { kind: "stat", label: "Might", value: 3, stat: "might", lentBy: "Crowbar", card: crowbar },
    ]);
  });

  it("marks what was added once the dice were down, while it can change and after", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "all-according-to-plan" });
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "forceDice", values: [2, 2] });
    game.choose("spider", "pickLock:B1");
    roll(game);
    game.choose("spider", `play:${inHand(game, "spider", "all-according-to-plan")}`);
    const resolved = game.state.log.findLast((e) => e.type === "testResolved");
    if (resolved?.type !== "testResolved") throw new Error("no test resolved");
    for (const terms of [
      resolvedTestTerms(game.state, resolved.test, resolved.result),
      testStatus(game.state, resolved.test).terms,
    ]) {
      expect(terms.map((t) => [t.label, t.afterRoll ?? false])).toEqual([
        ["Dexterity", false],
        ["All According to Plan", true],
      ]);
    }
  });
});

describe("a test's running total", () => {
  /** Spider's lock pick, with a Masterstroke this round and a card played once the dice were down. */
  const rescued = () => {
    const game = newGame();
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    for (const defId of ["masterstroke", "all-according-to-plan"]) {
      game.debug({ op: "giveCard", rogue: "spider", defId });
    }
    game.choose("spider", `play:${inHand(game, "spider", "masterstroke")}`);
    game.debug({ op: "forceDice", values: [1, 2] });
    game.choose("spider", "pickLock:B1");
    return game;
  };

  it("is after the dice and after each term, in the order they are told", () => {
    const game = rescued();
    const before = pending(game).trigger;
    if (before?.kind !== "beforeTest") throw new Error("no test waiting");
    expect(testStatus(game.state, before.test)).toMatchObject({ totals: [0, 2, 4], total: 4 });
    roll(game);
    const after = pending(game).trigger;
    if (after?.kind !== "afterRoll") throw new Error("nothing to answer the roll");
    expect(testStatus(game.state, after.test)).toMatchObject({ totals: [3, 5, 7], total: 7 });
    game.choose("spider", `play:${inHand(game, "spider", "all-according-to-plan")}`);
    const resolved = game.state.log.findLast((e) => e.type === "testResolved");
    if (resolved?.type !== "testResolved") throw new Error("no test resolved");
    const { test, result } = resolved;
    // The round's bonus was on the total before the card that came after the dice.
    expect(resolvedTestTerms(game.state, test, result).map((t) => t.label)).toEqual([
      "Dexterity",
      "Masterstroke",
      "All According to Plan",
    ]);
    expect(resolvedTestTotals(game.state, test, result)).toEqual([3, 5, 7, 9]);
    expect(testStatus(game.state, test).totals).toEqual([3, 5, 7, 9]);
    expect(result.total).toBe(9);
  });
});
