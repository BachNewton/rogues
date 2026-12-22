import { Game, toReplay } from "@rogues/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { useSettings } from "../ui/settings.ts";
import { leadMs, MOTION_MS, planMs } from "./motions.ts";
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

  it("takes a reveal as its own kind, whatever it brought in, in the room revealed", () => {
    for (const [name, cell] of [
      ["step-reveal-locks", "C4"],
      ["step-reveal-guard", "C2"],
      ["step-reveal-guards", "E4"],
      ["step-reveal-varick", "B4"],
    ] as const) {
      const shown = step(name);
      expect(stepKind(shown.step.events), name).toBe("reveal");
      expect(shown.step.hold, name).toBe(true);
      expect(stepCell(shown.state, shown.step.events), name).toBe(cell);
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
    useSettings.getState().setGameSpeed(1);
  });

  it("passes a timed step sooner at a faster game speed, and still holds the ones that wait", () => {
    useSettings.getState().setGameSpeed(3);
    choose("endTurn");
    choose("endTurn");
    expect(kind()).toBe("enemyMoved");
    vi.advanceTimersByTime(60_000);
    expect(kind()).toBe("enemyMoved");
    while (useGame.getState().step?.hold) useGame.getState().advance();
    expect(kind()).toBe("alarm");
    // 1800 ms as designed: a third of that at three times the speed.
    vi.advanceTimersByTime(599);
    expect(kind()).toBe("alarm");
    vi.advanceTimersByTime(1);
    expect(kind()).toBe("encounter");
  });

  it("shows each step in turn: passing ones by themselves, the rest when the player moves on", () => {
    choose("endTurn");
    expect(useGame.getState().step).toBeNull();
    choose("endTurn");
    // The game itself has played the whole threat phase and is at the next turn.
    expect(useGame.getState().game.state.round).toBe(2);
    // The screen is at the first step, with nobody asked.
    expect(kind()).toBe("enemyMoved");
    expect(useGame.getState().state.pending).toBeNull();
    expect(useGame.getState().state.round).toBe(1);
    // The guard's move holds, however long it's left.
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
    vi.advanceTimersByTime(1900);
    expect(kind()).toBe("encounter");
    useGame.getState().advance();
    expect(kind()).toBe("encounter");
    useGame.getState().advance();
    expect(kind()).toBe("refresh");
    vi.advanceTimersByTime(3000);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.round).toBe(2);
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("plays each change with its motion, and moves on from a step only once it has been seen", () => {
    // A game shown afresh cuts to it: nothing to move.
    expect(useGame.getState().transition).toBeNull();
    choose("endTurn");
    choose("endTurn");
    expect(kind()).toBe("enemyMoved");
    const moving = useGame.getState().transition;
    expect(moving?.plan.beats.flatMap((b) => b.motions.map((m) => m.kind))).toEqual([
      "phase",
      "carry",
    ]);
    // A press while the guard is still being carried only settles it.
    useGame.getState().acknowledge(false);
    expect(kind()).toBe("enemyMoved");
    useGame.getState().acknowledge(false);
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().transition?.n).toBeGreaterThan(moving?.n ?? 0);
    // Once the blow has landed, a held key doesn't leave the step: only a new press does.
    vi.advanceTimersByTime(planMs(useGame.getState().transition?.plan ?? null));
    useGame.getState().acknowledge(true);
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().state.rogues[1]?.health).toBe(6);
    useGame.getState().acknowledge(false);
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().state.rogues[1]?.health).toBe(5);
  });

  it("stays on a passing step for its motion, then its own time, which runs as the round goes to its phase", () => {
    choose("endTurn");
    choose("endTurn");
    // Through to the Refresh, whose draws travel before it passes.
    while (kind() !== "refresh") {
      if (useGame.getState().step?.hold) useGame.getState().advance();
      else vi.advanceTimersByTime(1);
    }
    const plan = useGame.getState().transition?.plan ?? null;
    expect(leadMs(plan)).toBe(MOTION_MS.phase);
    const motion = planMs(plan) - leadMs(plan);
    expect(motion).toBeGreaterThan(0);
    vi.advanceTimersByTime(1600 + motion - 1);
    expect(kind()).toBe("refresh");
    vi.advanceTimersByTime(1);
    expect(useGame.getState().step).toBeNull();
  });

  it("moves on from a passing step too, so the same control runs through them all", () => {
    choose("endTurn");
    choose("endTurn");
    let pressed = 0;
    while (useGame.getState().step) {
      useGame.getState().advance();
      pressed += 1;
    }
    expect(pressed).toBe(7);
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
    // The dice land first; a press meanwhile brings them down and goes on.
    expect(kind()).toBe("roll");
    expect(useGame.getState().lastResult).toBeNull();
    expect(useGame.getState().state.pending).toBeNull();
    useGame.getState().acknowledge(false);
    // On a turn, nothing follows the roll: the result is the game as it stands.
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().lastResult?.result.success).toBe(true);
  });
});

describe("a test's result, in the store", () => {
  /** Puts an example's game in the store as it stood before its last command, then makes that command. */
  function playLast(name: string): void {
    const example = findExample("Now", name);
    if (!example) throw new Error(`No example ${name}`);
    const { game } = runExample(example);
    const { setup, commands } = toReplay(game);
    useGame.getState().loadReplay({ setup, commands: commands.slice(0, -1) });
    const last = commands.at(-1);
    if (last?.type !== "choose") throw new Error("not an answer");
    answer(last.option);
  }
  function answer(id: string): void {
    const option = useGame.getState().state.pending?.options.find((o) => o.id === id);
    if (!option) throw new Error(`No option ${id}`);
    useGame.getState().choose(option);
  }
  /** What is on screen: a step's kind and whether it holds, or the prompt. */
  const onScreen = () => {
    const { step, state } = useGame.getState();
    return step ? { step: stepKind(step.events), hold: step.hold } : state.pending?.kind;
  };
  /** The dice land and their step passes by itself. */
  const diceLand = () => {
    expect(onScreen()).toEqual({ step: "roll", hold: false });
    const motion = planMs(useGame.getState().transition?.plan ?? null);
    vi.advanceTimersByTime(motion - 1);
    expect(onScreen()).toEqual({ step: "roll", hold: false });
    vi.advanceTimersByTime(1);
  };
  /** Moves on through every step waiting, and says what they were. */
  const runThrough = () => {
    const kinds: string[] = [];
    for (let { step } = useGame.getState(); step; { step } = useGame.getState()) {
      kinds.push(stepKind(step.events));
      useGame.getState().advance();
    }
    return kinds;
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stays with the turn, holding nothing up, when the tester's turn goes on", () => {
    playLast("success");
    diceLand();
    expect(onScreen()).toBe("action");
    expect(useGame.getState().lastResult?.result.success).toBe(true);
    answer("draw");
    expect(useGame.getState().lastResult).toBeNull();
  });

  it("holds before the choice, the next turn or the next rogue that follows it, and shows once", () => {
    for (const [name, next] of [
      ["step-result-before-choice", "choice"],
      ["step-result-killed", "action"],
      ["step-result-injury", "action"],
    ] as const) {
      playLast(name);
      vi.advanceTimersByTime(60_000);
      expect(onScreen(), name).toEqual({ step: "result", hold: true });
      expect(useGame.getState().state.pending, name).toBeNull();
      useGame.getState().advance();
      expect(onScreen(), name).toBe(next);
      expect(useGame.getState().lastResult, name).toBeNull();
    }
  });

  it("comes once the dice have landed, for a window that can still change it too", () => {
    playLast("after-roll");
    expect(useGame.getState().state.pending).toBeNull();
    diceLand();
    expect(onScreen()).toBe("window");
  });

  it("is put away only once the motion that leads to it has been seen", () => {
    playLast("after-roll");
    diceLand();
    const card = useGame.getState().state.pending?.options.find((o) => o.kind === "play");
    if (!card) throw new Error("No card to answer with");
    useGame.getState().choose(card);
    expect(useGame.getState().lastResult?.result.success).toBe(true);
    useGame.getState().dismissResult();
    expect(useGame.getState().lastResult?.result.success).toBe(true);
    useGame.getState().dismissResult();
    expect(useGame.getState().lastResult).toBeNull();
  });

  it("doesn't hold up the end of a turn whose last action was the roll, nor come back after it", () => {
    playLast("result-last-action");
    diceLand();
    expect(onScreen()).toBe("action");
    expect(useGame.getState().lastResult?.result.success).toBe(true);
    answer("endTurn");
    expect(onScreen()).toBe("action");
    expect(useGame.getState().state.activeRogue).toBe("lydia");
    expect(useGame.getState().lastResult).toBeNull();
  });

  it("isn't how a reveal goes: that holds until it's moved on from, on the mover's own turn", () => {
    playLast("step-reveal-guard");
    vi.advanceTimersByTime(60_000);
    expect(onScreen()).toEqual({ step: "reveal", hold: true });
    // Nothing else can be done meanwhile.
    expect(useGame.getState().state.pending).toBeNull();
    useGame.getState().advance();
    expect(onScreen()).toBe("action");
  });

  it("isn't shown again by the encounter it belongs to", () => {
    playLast("step-encounter-after-result");
    const kinds = runThrough();
    expect(kinds[0]).toBe("encounter");
    expect(kinds).not.toContain("result");
    expect(useGame.getState().lastResult).toBeNull();
  });

  it("stays on the tester's own turn when the round's last roll leaves them nothing to do", () => {
    // From a playtest: Falo's second Lockpicks roll spends his last action.
    const commands: [string, string, number[]?][] = [
      ["falo", "replace", [55, 42, 30, 34]],
      ["zara", "replace", []],
      ["zara", "location:scrounge"],
      ["zara", "pickLock:B1"],
      ["zara", "roll"],
      ["falo", "pass:falo"],
      ["zara", "pickLock:B1"],
      ["zara", "roll"],
      ["falo", "pass:falo"],
      ["zara", "pickLock:B1"],
      ["zara", "roll"],
      ["zara", "endTurn"],
      ["falo", "location:scrounge"],
      ["falo", "play:52"],
      ["falo", "ability:52:pick"],
      ["falo", "choice:B1"],
      ["falo", "roll"],
      ["falo", "ability:52:pick"],
      ["falo", "choice:B1"],
      ["falo", "roll"],
      ["falo", "endTurn"],
      ["falo", "roll"],
      ["zara", "location:scrounge"],
      ["zara", "hide"],
      ["zara", "roll"],
      ["zara", "play:15"],
      ["zara", "play:6"],
      ["zara", "endTurn"],
      ["falo", "play:35"],
      ["falo", "choice:64"],
      ["falo", "roll"],
      ["falo", "choice:B1"],
      ["falo", "location:scrounge"],
      ["falo", "move:B2"],
      ["falo", "play:38"],
      ["falo", "ability:38:hide"],
      ["falo", "roll"],
      ["falo", "endTurn"],
      ["zara", "play:0"],
      ["zara", "choice:B2"],
      ["zara", "move:B2"],
      ["zara", "move:C2"],
      ["zara", "roll"],
      ["zara", "ability:6:pick"],
      ["zara", "choice:C1"],
      ["zara", "roll"],
      ["zara", "endTurn"],
      ["falo", "move:C2"],
      ["falo", "rogueAbility:falo"],
      ["falo", "choice:45"],
      ["falo", "roll"],
      ["falo", "ability:52:pick"],
      ["falo", "choice:C1"],
      ["falo", "roll"],
      ["falo", "ability:52:pick"],
      ["falo", "choice:D2"],
      ["falo", "roll"],
    ];
    const replay = {
      setup: { seed: 919992434, rogues: ["zara", "falo"] },
      commands: commands.slice(0, -1).map(([player, option, cards]) => ({
        type: "choose" as const,
        player,
        option,
        ...(cards ? { cards } : {}),
      })),
    };
    expect(useGame.getState().loadReplay(replay).divergence).toBeNull();
    answer("roll");
    vi.advanceTimersByTime(60_000);
    expect(onScreen()).toBe("action");
    const { state, lastResult } = useGame.getState();
    expect(state.activeRogue).toBe("falo");
    expect(state.pending?.options.map((o) => o.id)).toEqual(["endTurn"]);
    expect(lastResult).toMatchObject({
      test: { rogue: "falo", label: "Lockpicks" },
      result: { success: true, total: 14 },
    });
    expect(lastResult?.effects).toContainEqual({ type: "locks", cell: "D2", change: -1 });
    // Ending the turn plays the round on, without the result.
    answer("endTurn");
    const kinds = runThrough();
    expect(kinds[0]).toBe("noMove");
    expect(kinds).not.toContain("result");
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
