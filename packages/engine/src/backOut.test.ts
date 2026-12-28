import { describe, expect, it } from "vitest";
import { backOut, heldCosts } from "./backOut.ts";
import { deckOf } from "./engine/zones.ts";
import { Game } from "./game.ts";
import {
  endTurn,
  inHand,
  newGame,
  onlyAnswer,
  passWindows,
  pending,
  rogue,
  roll,
} from "./testing.ts";
import type { GameState, Prompt, RogueId, RogueState } from "./types.ts";

/** Plays one card from a rogue's hand onto their table (an item), by def id, and returns its uid. */
function playItem(game: Game, who: RogueId, defId: string): number {
  game.debug({ op: "giveCard", rogue: who, defId });
  const uid = inHand(game, who, defId);
  game.choose(who, `play:${uid}`);
  return uid;
}

/** The card and item costs of `rogue` that differ between two moments, as `heldCosts` words them. */
function costsBetween(before: GameState, now: GameState, who: RogueId) {
  const [was, is] = [before, now].map((state) => {
    const found = state.rogues.find((r) => r.id === who);
    if (!found) throw new Error(`No rogue ${who}`);
    return found;
  }) as [RogueState, RogueState];
  return {
    rogue: who,
    since: before.log.length,
    actions: was.actionsLeft - is.actionsLeft,
    eventActions: was.eventActionsLeft - is.eventActionsLeft,
    gear: was.gear - is.gear,
    items: was.inPlay.flatMap((item) => {
      const after = is.inPlay.find((c) => c.uid === item.uid);
      const uses = (item.usesLeft ?? 0) - (after?.usesLeft ?? 0);
      const exhausts = after?.exhausted !== item.exhausted;
      return uses > 0 || exhausts ? [{ card: item.uid, uses, exhausts }] : [];
    }),
    cards: was.hand.filter((uid) => !is.hand.includes(uid)),
  };
}

/**
 * Checks that the pending prompt can be backed out of by `who`, dropping
 * `commands`, that doing so leaves the game exactly as `before`, and that what
 * it says is held is what comes back. Returns the game backed out to.
 */
function backsOutTo(
  game: Game,
  before: GameState,
  who: RogueId,
  commands: number,
  kind: Prompt["kind"] = "test",
): Game {
  expect(pending(game).kind).toBe(kind);
  expect(backOut(game)).toEqual({ rogue: who, commands });
  const back = Game.replay(game.setup, game.commands.slice(0, -commands));
  expect(back.state).toEqual(before);
  expect(heldCosts(game)).toEqual(costsBetween(before, game.state, who));
  return back;
}

/** Checks that the pending prompt can't be backed out of, and that nothing is held for it. */
function isFinal(game: Game): void {
  expect(backOut(game)).toBeNull();
  expect(heldCosts(game)).toBeNull();
}

describe("backing out of a test", () => {
  it("Attack, with Skillful added: the action, the card and its gear all come back", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "skillful" });
    const guard = game.state.enemies[0]?.uid as number;
    const skillful = inHand(game, "spider", "skillful");
    const gear = rogue(game, "spider").gear;
    const before = game.snapshot();

    game.choose("spider", `attack:${guard}`);
    game.choose("spider", `play:${skillful}`);
    expect(rogue(game, "spider").hand).not.toContain(skillful);

    const back = backsOutTo(game, before, "spider", 2);
    expect(back.state.pending?.kind).toBe("action");
    expect(rogue(back, "spider").actionsLeft).toBe(4);
    expect(rogue(back, "spider").hand).toContain(skillful);
    expect(rogue(back, "spider").gear).toBe(gear);
  });

  it("Pick a lock, with the Good Luck Charm used: the charm is ready again with its use", () => {
    const game = newGame();
    const charm = playItem(game, "spider", "good-luck-charm");
    const before = game.snapshot();

    game.choose("spider", "pickLock:B1");
    game.choose("spider", `ability:${charm}:luck`);

    const back = backsOutTo(game, before, "spider", 2);
    const item = rogue(back, "spider").inPlay.find((c) => c.uid === charm);
    expect(item).toMatchObject({ exhausted: false, usesLeft: 3 });
  });

  it("Falo's own ability: the card discarded for +2 goes back to hand", () => {
    const game = newGame({ rogues: ["falo", "zara"] });
    const shiv = inHand(game, "falo", "shiv");
    const before = game.snapshot();

    game.choose("falo", "pickLock:B1");
    game.choose("falo", "rogueAbility:falo");
    game.choose("falo", `choice:${shiv}`);

    const back = backsOutTo(game, before, "falo", 3);
    expect(rogue(back, "falo").hand).toContain(shiv);
    expect(rogue(back, "falo").discard).not.toContain(shiv);
  });

  it("Sneak", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const before = game.snapshot();
    game.choose("spider", "sneak");
    backsOutTo(game, before, "spider", 1);
  });

  it("an item's ability (Lockpicks), past its question: the use comes back", () => {
    const game = newGame();
    const lockpicks = playItem(game, "spider", "lockpicks");
    game.debug({ op: "setLocks", cell: "B2", locks: 2 }); // a second lock in reach, so it asks where
    const before = game.snapshot();

    game.choose("spider", `ability:${lockpicks}:pick`);
    game.choose("spider", "choice:B1");

    const back = backsOutTo(game, before, "spider", 2);
    expect(rogue(back, "spider").inPlay.find((c) => c.uid === lockpicks)?.usesLeft).toBe(4);
  });

  it("an item with one target (Lockpicks, Shiv), past the question it still asks", () => {
    const lock = newGame();
    const lockpicks = playItem(lock, "spider", "lockpicks");
    const beforeLock = lock.snapshot();
    lock.choose("spider", `ability:${lockpicks}:pick`);
    onlyAnswer(lock);
    const unpicked = rogue(backsOutTo(lock, beforeLock, "spider", 2), "spider");
    expect(unpicked.inPlay.find((c) => c.uid === lockpicks)?.usesLeft).toBe(4);
    expect(unpicked.actionsLeft).toBe(3);

    const attack = newGame();
    const shiv = playItem(attack, "spider", "shiv");
    attack.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const beforeAttack = attack.snapshot();
    attack.choose("spider", `ability:${shiv}:attack`);
    onlyAnswer(attack);
    backsOutTo(attack, beforeAttack, "spider", 2);
  });

  it("an Action card (Chokehold): the card and its cost come back", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    const chokehold = inHand(game, "spider", "chokehold");
    const gear = rogue(game, "spider").gear;
    const before = game.snapshot();

    const from = game.commands.length;
    game.choose("spider", `play:${chokehold}`);
    while (pending(game).kind === "choice") {
      game.choose("spider", pending(game).options[0]?.id as string);
    }

    const back = backsOutTo(game, before, "spider", game.commands.length - from);
    expect(rogue(back, "spider").hand).toContain(chokehold);
    expect(rogue(back, "spider").gear).toBe(gear);
  });

  it("an Action card on the second rogue's turn (They Went That Way)", () => {
    const game = newGame();
    endTurn(game);
    passWindows(game);
    expect(game.state.activeRogue).toBe("lydia");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "they-went-that-way" });
    const trick = inHand(game, "lydia", "they-went-that-way");
    const before = game.snapshot();

    const from = game.commands.length;
    game.choose("lydia", `play:${trick}`);
    while (pending(game).kind === "choice") {
      game.choose("lydia", pending(game).options[0]?.id as string);
    }

    backsOutTo(game, before, "lydia", game.commands.length - from);
  });

  it("a location's action (Barlo's Cell), past its question", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    game.debug({ op: "reveal", cell: "A1" });
    const before = game.snapshot();

    game.choose("spider", "location:convince");
    game.choose("spider", "choice:will");

    backsOutTo(game, before, "spider", 2);
  });

  it("a location's action limited once a game (Holding Cells): it can be used again", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
    game.debug({ op: "reveal", cell: "C1" });
    const before = game.snapshot();

    game.choose("spider", "location:take");

    const back = backsOutTo(game, before, "spider", 1, "choice");
    expect(rogue(back, "spider").usedThisGame).toEqual([]);
    expect(back.state.pending?.options.map((o) => o.id)).toContain("location:take");
  });

  it("an item's Sneak (Stolen Uniform): the action and the use come back", () => {
    const game = newGame();
    const uniform = playItem(game, "spider", "stolen-uniform");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const before = game.snapshot();

    game.choose("spider", `ability:${uniform}:sneak`);
    expect(heldCosts(game)).toMatchObject({
      actions: 1,
      items: [{ card: uniform, uses: 1, exhausts: false }],
    });

    backsOutTo(game, before, "spider", 1);
  });

  it("Silent Boots after a move: they are ready again, and the move stands", () => {
    const game = newGame();
    const boots = playItem(game, "spider", "silent-boots");
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    game.debug({ op: "reveal", cell: "A1" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    game.choose("spider", "move:A1");
    const before = game.snapshot();

    game.choose("spider", `ability:${boots}:sneak`);
    expect(heldCosts(game)).toMatchObject({
      actions: 0,
      items: [{ card: boots, uses: 0, exhausts: true }],
    });

    const back = backsOutTo(game, before, "spider", 1);
    expect(rogue(back, "spider").location).toBe("A1");
    expect(rogue(back, "spider").actionsLeft).toBe(2);
    expect(back.state.pending?.options.map((o) => o.id)).toContain(`ability:${boots}:sneak`);
  });

  it("leaves a game that goes on as any other: another action can be chosen", () => {
    const game = newGame();
    const before = game.snapshot();
    game.choose("spider", "pickLock:B1");
    const back = backsOutTo(game, before, "spider", 1);
    back.choose("spider", "draw");
    expect(rogue(back, "spider").actionsLeft).toBe(3);
  });
});

describe("backing out of a choice that comes before the action", () => {
  it("which room (Lockpicks): the action and the use come back", () => {
    const game = newGame();
    const lockpicks = playItem(game, "spider", "lockpicks");
    const before = game.snapshot();
    game.choose("spider", `ability:${lockpicks}:pick`);
    expect(pending(game).message).toBe("Pick a lock where?");
    expect(heldCosts(game)).toMatchObject({
      actions: 1,
      gear: 0,
      items: [{ card: lockpicks, uses: 1, exhausts: false }],
      cards: [],
    });
    backsOutTo(game, before, "spider", 1, "choice");
  });

  it("which enemy (Chokehold): the action, the gear and the card come back", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    const chokehold = inHand(game, "spider", "chokehold");
    const before = game.snapshot();
    game.choose("spider", `play:${chokehold}`);
    expect(pending(game).message).toBe("Attack which enemy?");
    // Spider's first event each round costs 1 less.
    expect(heldCosts(game)).toMatchObject({ actions: 1, gear: 1, items: [], cards: [chokehold] });
    backsOutTo(game, before, "spider", 1, "choice");
  });

  it("which stat (Barlo's Cell)", () => {
    const game = newGame();
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A1" });
    game.debug({ op: "reveal", cell: "A1" });
    const before = game.snapshot();
    game.choose("spider", "location:convince");
    expect(pending(game).message).toBe("Convince Barlo with…");
    backsOutTo(game, before, "spider", 1, "choice");
  });

  it("whose pile, then which cards (Cool Head): one press, from either", () => {
    const game = newGame();
    game.debug({ op: "giveCard", rogue: "spider", defId: "cool-head" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "shiv" });
    game.choose("spider", `scrap:${inHand(game, "spider", "shiv")}`);
    const coolHead = inHand(game, "spider", "cool-head");
    const before = game.snapshot();
    game.choose("spider", `play:${coolHead}`);
    expect(pending(game).message).toBe("Whose discard pile?");
    backsOutTo(game, before, "spider", 1, "choice");
    game.choose("spider", "choice:spider");
    expect(pending(game).options[0]?.pick).toHaveLength(1);
    expect(heldCosts(game)?.cards).toEqual([coolHead]);
    const back = backsOutTo(game, before, "spider", 2, "choice");
    expect(rogue(back, "spider").removed).toEqual([]);
  });

  it("where to move (Quick), and who draws (Plans within Plans): neither has happened yet", () => {
    const quick = newGame();
    quick.debug({ op: "giveCard", rogue: "spider", defId: "quick" });
    quick.debug({ op: "setLocks", cell: "B1", locks: 0 });
    const beforeQuick = quick.snapshot();
    quick.choose("spider", `play:${inHand(quick, "spider", "quick")}`);
    backsOutTo(quick, beforeQuick, "spider", 1, "choice");

    const plans = newGame();
    plans.debug({ op: "giveCard", rogue: "spider", defId: "plans-within-plans" });
    const beforePlans = plans.snapshot();
    plans.choose("spider", `play:${inHand(plans, "spider", "plans-within-plans")}`);
    backsOutTo(plans, beforePlans, "spider", 1, "choice");
  });

  it("which gear pays (Barlo): his gear and his exhausting come back, with no action spent", () => {
    const game = newGame();
    const barlo = playItem(game, "spider", "barlo");
    const before = game.snapshot();
    game.choose("spider", `ability:${barlo}:pick`);
    expect(heldCosts(game)).toMatchObject({
      actions: 0,
      gear: 1,
      items: [{ card: barlo, uses: 0, exhausts: true }],
    });
    backsOutTo(game, before, "spider", 1, "choice");
  });

  it("which card to discard for a boost (Falo): back to the turn, past the test", () => {
    const game = newGame({ rogues: ["falo", "zara"] });
    const before = game.snapshot();
    game.choose("falo", "pickLock:B1");
    game.choose("falo", "rogueAbility:falo");
    backsOutTo(game, before, "falo", 2, "choice");
  });
});

describe("no backing out of", () => {
  it("a card put into play, a scrap, a draw or a move: each is final at once", () => {
    const item = newGame();
    playItem(item, "spider", "shiv");
    isFinal(item);

    const scrap = newGame();
    scrap.choose("spider", `scrap:${rogue(scrap, "spider").hand[0]}`);
    isFinal(scrap);

    const draw = newGame();
    draw.choose("spider", "draw");
    isFinal(draw);

    const move = newGame();
    move.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    move.debug({ op: "setLocks", cell: "A1", locks: 0 });
    move.debug({ op: "reveal", cell: "A1" });
    move.choose("spider", "move:A1");
    isFinal(move);
  });

  it("Holding Cells, once the gear or an item is taken", () => {
    for (const kind of ["gear", "item"]) {
      const game = newGame();
      game.debug({ op: "placeRogue", rogue: "spider", cell: "C1" });
      game.choose("spider", "location:take");
      const answer = pending(game).options.find((o) => (o.value === "gear") === (kind === "gear"));
      game.choose("spider", answer?.id ?? "");
      expect(pending(game).kind).toBe("action");
      isFinal(game);
    }
  });

  it("a choice after a roll (Chokehold's, whether to spare the enemy)", () => {
    const game = newGame();
    game.debug({ op: "setGear", rogue: "spider", value: 5 });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "spider", defId: "chokehold" });
    game.debug({ op: "forceDice", values: [6, 6] });
    game.choose("spider", `play:${inHand(game, "spider", "chokehold")}`);
    onlyAnswer(game);
    roll(game);
    passWindows(game);
    expect(pending(game).message).toMatch(/^Spare Imperial Guard/);
    isFinal(game);
  });

  it("Lure, once it is answered: the room is held, whether or not an enemy came", () => {
    for (const lures of [true, false]) {
      const game = newGame();
      game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
      game.debug({ op: "giveCard", rogue: "spider", defId: "lure" });
      const before = game.snapshot();
      game.choose("spider", `play:${inHand(game, "spider", "lure")}`);
      backsOutTo(game, before, "spider", 1, "choice");
      const guard = game.state.enemies[0]?.uid;
      game.choose("spider", lures ? `choice:${guard}` : "choice:none");
      isFinal(game);
    }
  });

  it("a test another rogue has answered since it was chosen", () => {
    const game = newGame();
    game.choose("spider", "pickLock:B1");
    // No card lets a partner answer before the roll yet, so the mark is written as one would be.
    const last = game.marks.at(-1) as (typeof game.marks)[number];
    game.marks.push({
      log: game.state.log.length,
      rng: last.rng,
      prompt: "test",
      option: { id: "play:0", player: "lydia", kind: "play", label: "Play" },
    });
    isFinal(game);
  });

  it("a test after its roll", () => {
    const game = newGame();
    game.debug({ op: "forceDice", values: [6, 5] });
    game.choose("spider", "pickLock:B1");
    roll(game);
    isFinal(game);
  });

  it("the turn prompt itself, with no test waiting", () => {
    isFinal(newGame());
  });

  it("a test set off by entering a room (Trapped Hallway)", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "setLocks", cell: "B2", locks: 0 });
    game.debug({ op: "reveal", cell: "B2" });
    game.choose("spider", "move:B2");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Trapped Hallway" } });
    isFinal(game);
  });

  it("an encounter card's test", () => {
    const game = newGame({ encounters: ["raise-the-alarm", "raise-the-alarm"] });
    endTurn(game);
    endTurn(game);
    // Raise the Alarm's test waits for its roll in the threat phase.
    expect(game.state.phase).toBe("threat");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Raise the Alarm" } });
    isFinal(game);
  });

  it("Sprained Ankle's test at the end of the turn", () => {
    const game = newGame();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Sprained Ankle" } });
    isFinal(game);
  });

  it("a test with a debug change since it was chosen", () => {
    const game = newGame();
    game.choose("spider", "pickLock:B1");
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    isFinal(game);
  });

  it("a test after something hidden came out, or a random draw, since it was chosen", () => {
    const shuffled = newGame();
    shuffled.choose("spider", "pickLock:B1");
    shuffled.state.log.push({ type: "shuffled", zone: deckOf("spider") });
    isFinal(shuffled);

    const drawn = newGame();
    drawn.choose("spider", "pickLock:B1");
    const top = rogue(drawn, "spider").deck.at(-1) as number;
    drawn.state.log.push({
      type: "cardMoved",
      card: top,
      from: deckOf("spider"),
      to: { kind: "hand", rogue: "spider" },
    });
    isFinal(drawn);

    const random = newGame();
    random.choose("spider", "pickLock:B1");
    random.state.rng += 1;
    isFinal(random);
  });
});
