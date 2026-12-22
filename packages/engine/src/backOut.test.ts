import { describe, expect, it } from "vitest";
import { backOut } from "./backOut.ts";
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
import type { GameState, RogueId } from "./types.ts";

/** Plays one card from a rogue's hand onto their table (an item), by def id, and returns its uid. */
function playItem(game: Game, who: RogueId, defId: string): number {
  game.debug({ op: "giveCard", rogue: who, defId });
  const uid = inHand(game, who, defId);
  game.choose(who, `play:${uid}`);
  return uid;
}

/**
 * Checks that the pending test can be backed out of by `who`, dropping
 * `commands`, and that doing so leaves the game exactly as `before`. Returns
 * the game backed out to.
 */
function backsOutTo(game: Game, before: GameState, who: RogueId, commands: number): Game {
  expect(pending(game).kind).toBe("test");
  expect(backOut(game)).toEqual({ rogue: who, commands });
  const back = Game.replay(game.setup, game.commands.slice(0, -commands));
  expect(back.state).toEqual(before);
  return back;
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

  it("Hide", () => {
    const game = newGame();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const before = game.snapshot();
    game.choose("spider", "hide");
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

  it("an Action card on the second rogue's turn (Spycraft)", () => {
    const game = newGame();
    endTurn(game);
    passWindows(game);
    expect(game.state.activeRogue).toBe("lydia");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    game.debug({ op: "giveCard", rogue: "lydia", defId: "spycraft" });
    const spycraft = inHand(game, "lydia", "spycraft");
    const before = game.snapshot();

    const from = game.commands.length;
    game.choose("lydia", `play:${spycraft}`);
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

    game.choose("spider", "location:deal");

    const back = backsOutTo(game, before, "spider", 1);
    expect(rogue(back, "spider").usedThisGame).toEqual([]);
    expect(back.state.pending?.options.map((o) => o.id)).toContain("location:deal");
  });

  it("a free test on the rogue's turn (Stolen Uniform): exhausted and its use spent, then refunded", () => {
    const game = newGame();
    const uniform = playItem(game, "spider", "stolen-uniform");
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const before = game.snapshot();

    game.choose("spider", `ability:${uniform}:hide`);

    const back = backsOutTo(game, before, "spider", 1);
    expect(rogue(back, "spider").inPlay.find((c) => c.uid === uniform)).toMatchObject({
      exhausted: false,
    });
  });

  it("Silent Boots after a move: back to the window after the move, which stands", () => {
    const game = newGame();
    const boots = playItem(game, "spider", "silent-boots");
    game.debug({ op: "placeRogue", rogue: "spider", cell: "A2" });
    game.debug({ op: "setLocks", cell: "A1", locks: 0 });
    game.debug({ op: "reveal", cell: "A1" });
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "A1" });
    game.choose("spider", "move:A1");
    expect(pending(game)).toMatchObject({ kind: "window", trigger: { kind: "afterMove" } });
    const before = game.snapshot();

    game.choose("spider", `ability:${boots}:hide`);

    const back = backsOutTo(game, before, "spider", 1);
    expect(rogue(back, "spider").location).toBe("A1");
    expect(rogue(back, "spider").actionsLeft).toBe(2);
    expect(back.state.pending?.options.map((o) => o.id)).toContain(`ability:${boots}:hide`);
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

describe("no backing out of", () => {
  it("a test after its roll", () => {
    const game = newGame();
    game.debug({ op: "forceDice", values: [6, 5] });
    game.choose("spider", "pickLock:B1");
    roll(game);
    expect(backOut(game)).toBeNull();
  });

  it("the turn prompt itself, with no test waiting", () => {
    expect(backOut(newGame())).toBeNull();
  });

  it("a test set off by entering a room (Trapped Hallway)", () => {
    const game = newGame();
    game.debug({ op: "setLocks", cell: "B1", locks: 0 });
    game.debug({ op: "setLocks", cell: "B2", locks: 0 });
    game.debug({ op: "reveal", cell: "B2" });
    game.choose("spider", "move:B2");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Trapped Hallway" } });
    expect(backOut(game)).toBeNull();
  });

  it("an encounter card's test", () => {
    const game = newGame({ encounters: ["raise-the-alarm", "raise-the-alarm"] });
    endTurn(game);
    endTurn(game);
    // Raise the Alarm's test waits for its roll in the threat phase.
    expect(game.state.phase).toBe("threat");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Raise the Alarm" } });
    expect(backOut(game)).toBeNull();
  });

  it("Sprained Ankle's test at the end of the turn", () => {
    const game = newGame();
    game.debug({ op: "giveInjury", rogue: "spider", defId: "sprained-ankle" });
    game.choose("spider", "endTurn");
    expect(pending(game).trigger).toMatchObject({ test: { label: "Sprained Ankle" } });
    expect(backOut(game)).toBeNull();
  });

  it("a test with a debug change since it was chosen", () => {
    const game = newGame();
    game.choose("spider", "pickLock:B1");
    game.debug({ op: "setGear", rogue: "spider", value: 9 });
    expect(backOut(game)).toBeNull();
  });

  it("a test after something hidden came out, or a random draw, since it was chosen", () => {
    const shuffled = newGame();
    shuffled.choose("spider", "pickLock:B1");
    shuffled.state.log.push({ type: "shuffled", zone: deckOf("spider") });
    expect(backOut(shuffled)).toBeNull();

    const drawn = newGame();
    drawn.choose("spider", "pickLock:B1");
    const top = rogue(drawn, "spider").deck.at(-1) as number;
    drawn.state.log.push({
      type: "cardMoved",
      card: top,
      from: deckOf("spider"),
      to: { kind: "hand", rogue: "spider" },
    });
    expect(backOut(drawn)).toBeNull();

    const random = newGame();
    random.choose("spider", "pickLock:B1");
    random.state.rng += 1;
    expect(backOut(random)).toBeNull();
  });
});
