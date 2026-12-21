import { Game, toReplay } from "@rogues/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { useSettings } from "../ui/settings.ts";
import { PLAYBACK_GUARD_MS, stepCell, stepHolds, stepIsFor, stepKind } from "./steps.ts";
import { showCommand, sincePlayback, useGame } from "./store.ts";

function step(name: string) {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  if (!scene.step) throw new Error(`${name} shows no step`);
  return { state: scene.state, step: scene.step };
}

describe("which steps hold", () => {
  it("holds for what a watching player needs to take in", () => {
    for (const name of [
      "step-enemy-moves",
      "step-enemy-attacks",
      "step-encounter",
      "step-encounter-result",
      "step-alarm-threshold",
    ]) {
      expect(step(name).step.hold, name).toBe(true);
    }
  });

  it("passes on a timer through what tells them nothing new", () => {
    for (const name of ["step-alarm", "step-refresh", "step-nothing"]) {
      const shown = step(name).step;
      expect(shown.hold, name).toBe(false);
      expect(shown.ms, name).toBeGreaterThan(0);
    }
  });

  it("says where a step happened", () => {
    const moved = step("step-enemy-moves");
    expect(stepKind(moved.step.events)).toBe("enemyMoved");
    expect(stepCell(moved.state, moved.step.events)).toBe("B1");
    const quiet = step("step-alarm");
    expect(stepCell(quiet.state, quiet.step.events)).toBeNull();
  });
});

describe("playing the rules' own steps back", () => {
  /** A quiet game with a guard next door, in the store, with both turns still to end. */
  function start(): void {
    const game = new Game({
      seed: 1,
      rogues: ["spider", "lydia"],
      arrange: {
        decks: {
          spider: ["crowbar", "rusty-sword", "shiv", "lockpicks", "hidden-cache", "chokehold"],
          lydia: ["hand-crossbow", "silent-boots", "lockpicks", "shiv", "hidden-cache", "spycraft"],
        },
        pools: { cells: ["barlos-cell", "holding-cells"] },
        encounters: ["heightened-security", "imperial-guard"],
      },
    });
    game.keepHands();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B2" });
    useGame.getState().loadReplay(toReplay(game));
  }
  const choose = (id: string) => {
    const { state } = useGame.getState();
    const option = state.pending?.options.find((o) => o.id === id);
    if (!option) throw new Error(`No option ${id}`);
    useGame.getState().choose(option);
  };
  const kind = () => {
    const shown = useGame.getState().step;
    return shown ? stepKind(shown.events) : null;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    start();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes a timed step sooner at a faster animation speed, and still holds the ones that wait", () => {
    useSettings.getState().setAnimationSpeed(3);
    choose("endTurn");
    choose("endTurn");
    expect(kind()).toBe("phaseEnd");
    // 450 ms as designed: a third of that at three times the speed.
    vi.advanceTimersByTime(140);
    expect(kind()).toBe("phaseEnd");
    vi.advanceTimersByTime(20);
    expect(kind()).toBe("enemyMoved");
    vi.advanceTimersByTime(60_000);
    expect(kind()).toBe("enemyMoved");
    useSettings.getState().setAnimationSpeed(1);
  });

  it("shows each step in turn: passing ones by themselves, the rest when the player moves on", () => {
    choose("endTurn");
    expect(useGame.getState().step).toBeNull();
    choose("endTurn");
    // The game itself has played the whole threat phase and is at the next turn.
    expect(useGame.getState().game.state.round).toBe(2);
    // The screen is at the first step, with nobody asked.
    expect(kind()).toBe("phaseEnd");
    expect(useGame.getState().state.pending).toBeNull();
    expect(useGame.getState().state.round).toBe(1);
    // It passes; the guard's move holds, however long it's left.
    vi.advanceTimersByTime(1000);
    expect(kind()).toBe("enemyMoved");
    vi.advanceTimersByTime(60_000);
    expect(kind()).toBe("enemyMoved");
    expect(useGame.getState().state.enemies[0]?.location).toBe("B1");
    // Each attack holds too, with the health it left.
    useGame.getState().advance();
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().state.rogues[0]?.health).toBe(7);
    expect(useGame.getState().state.rogues[1]?.health).toBe(6);
    useGame.getState().advance();
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().state.rogues[1]?.health).toBe(5);
    // The Alarm passes, the encounters hold, Refresh passes, and the screen has caught up.
    useGame.getState().advance();
    expect(kind()).toBe("alarm");
    vi.advanceTimersByTime(1000);
    expect(kind()).toBe("encounter");
    useGame.getState().advance();
    expect(kind()).toBe("encounter");
    useGame.getState().advance();
    expect(kind()).toBe("refresh");
    vi.advanceTimersByTime(2000);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.round).toBe(2);
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("moves on from a passing step too, so the same control runs through them all", () => {
    choose("endTurn");
    choose("endTurn");
    let pressed = 0;
    while (useGame.getState().step) {
      useGame.getState().advance();
      pressed += 1;
    }
    expect(pressed).toBe(8);
    expect(sincePlayback()).toBeLessThan(PLAYBACK_GUARD_MS);
    // With nothing left to move on from, it does nothing.
    const state = useGame.getState().state;
    useGame.getState().advance();
    expect(useGame.getState().state).toBe(state);
  });

  it("queues what happens meanwhile behind the steps not yet seen", () => {
    choose("endTurn");
    choose("endTurn");
    vi.advanceTimersByTime(1000);
    expect(kind()).toBe("enemyMoved");
    // The game is at Spider's next turn: someone else who holds him draws a card.
    const { game } = useGame.getState();
    const from = game.state.log.length;
    const hand = game.state.rogues[0]?.hand.length ?? 0;
    game.choose("spider", "draw");
    showCommand(game, from);
    // The screen hasn't moved, and nothing it shows has run ahead.
    expect(kind()).toBe("enemyMoved");
    while (useGame.getState().step) useGame.getState().advance();
    expect(useGame.getState().state.rogues[0]?.hand.length).toBe(hand + 1);
    expect(useGame.getState().state.rogues[0]?.actionsLeft).toBe(3);
  });

  it("shows a test resolved before a step as that step's result, not again after it", () => {
    start();
    useGame.getState().debug({ op: "forceDice", values: [6, 5] });
    choose("pickLock:B1");
    choose("roll");
    // On a turn, nothing follows the roll: the result is the game as it stands.
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().lastResult?.result.success).toBe(true);
  });
});

describe("whose step it is", () => {
  it("shows a rogue's new opening hand only to whoever holds that rogue", () => {
    const replaced = [{ type: "handReplaced", rogue: "spider", count: 2 } as const];
    expect(stepIsFor(replaced, ["spider", "lydia"])).toBe(true);
    expect(stepIsFor(replaced, ["lydia"])).toBe(false);
    expect(stepIsFor(replaced, [])).toBe(false);
    expect(stepHolds(replaced)).toBe(true);
  });

  it("shows every other step to everyone, a player watching included", () => {
    expect(stepIsFor([{ type: "roundStarted", round: 2 }], [])).toBe(true);
  });
});
