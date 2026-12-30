import { Game, toReplay } from "@rogues/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newGame } from "../../../../packages/engine/src/testing.ts";
import { findExample, runExample } from "../dev/examples.ts";
import { leadMs, MOTION_MS, planMs } from "./motions.ts";
import { leads, ownStep, PLAYBACK_GUARD_MS, restsOnTurn, stepCell, stepKind } from "./steps.ts";
import { onSettleMotion, showCommand, sincePlayback, useGame } from "./store.ts";

/** The roll whose result rests in the box, if one does. */
function result() {
  const resolved = useGame.getState().rest?.events.findLast((e) => e.type === "testResolved");
  return resolved?.type === "testResolved" ? resolved : null;
}

function step(name: string) {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  if (!scene.step) throw new Error(`${name} shows no step`);
  return { state: scene.state, step: scene.step };
}

/** What rests in an example, with the game as it stands. */
function resting(name: string) {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  expect(scene.step, name).toBeNull();
  if (!scene.rest) throw new Error(`${name} has nothing resting`);
  return { rest: scene.rest, state: scene.state };
}

describe("what waits, and what passes", () => {
  it("waits for what is new or has to be read", () => {
    for (const name of [
      "step-threat",
      "step-threat-result",
      "step-alarm-threshold",
      "step-death",
    ]) {
      expect(step(name).step, name).toMatchObject({ hold: true, leader: "spider" });
    }
  });

  it("passes on a timer through what the round always does", () => {
    for (const name of [
      "step-enemy-moves",
      "step-enemy-attacks",
      "step-alarm",
      "step-refresh",
      "step-nothing",
      "step-phase-end",
    ]) {
      const shown = step(name).step;
      expect(shown.hold, name).toBe(false);
      expect(shown.ms, name).toBeGreaterThan(0);
    }
  });

  it("rests a reveal as its own kind, whatever it brought in, in the room revealed", () => {
    for (const [name, cell] of [
      ["rest-reveal-locks", "C4"],
      ["rest-reveal-guard", "C2"],
      ["rest-reveal-guards", "E4"],
      ["rest-reveal-varick", "B4"],
    ] as const) {
      const { rest, state } = resting(name);
      expect(stepKind(rest.events), name).toBe("reveal");
      expect(restsOnTurn(state, rest), name).toBe(true);
      expect(stepCell(rest.state, rest.events), name).toBe(cell);
    }
  });

  it("rests a result only on its own rogue's turn; before anything else it passes", () => {
    for (const name of ["success", "result-last-action"]) {
      const { rest, state } = resting(name);
      expect(restsOnTurn(state, rest), name).toBe(true);
    }
    for (const name of ["result-before-choice", "result-before-turn"]) {
      expect(step(name).step, name).toMatchObject({ hold: false, leader: "spider" });
    }
  });

  it("says where a step happened", () => {
    const moved = step("step-enemy-moves");
    expect(stepKind(moved.step.events)).toBe("enemyMoved");
    expect(stepCell(moved.state, moved.step.events)).toBe("B1");
    const quiet = step("step-alarm");
    expect(stepCell(quiet.state, quiet.step.events)).toBeNull();
  });

  it("tells every Alarm threshold of The Warrens, whatever it did", () => {
    for (const [name, last] of [
      ["step-alarm-hideout", "revealResolved"],
      ["step-alarm-more-threats", "threatsEach"],
    ] as const) {
      const { events } = step(name).step;
      expect(events[0]?.type, name).toBe("alarmThreshold");
      expect(events.at(-1)?.type, name).toBe(last);
    }
  });
});

describe("a danger in play taking effect", () => {
  it("is told as a step of its own, in the rogue's room", () => {
    for (const name of ["step-razor-wire", "step-second-move"]) {
      const { step: shown, state } = step(name);
      expect(shown.events[0]?.type, name).toBe("dangerActed");
      expect(stepCell(state, shown.events), name).toBe("F4");
    }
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
          lydia: ["hand-crossbow", "silent-boots", "lockpicks", "shiv", "hidden-cache", "lure"],
        },
        pools: { cells: ["barlos-cell", "holding-cells"] },
        threats: ["heightened-security", "imperial-guard"],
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

  it("shows each step in turn: passing ones by themselves, the rest when their leader moves on", () => {
    choose("endTurn");
    expect(useGame.getState().step).toBeNull();
    choose("endTurn");
    // The game itself has played the whole threat phase and is at the next turn.
    expect(useGame.getState().game.state.round).toBe(2);
    // The screen is at the first step, with nobody asked.
    expect(kind()).toBe("enemyMoved");
    expect(useGame.getState().state.pending).toBeNull();
    expect(useGame.getState().state.round).toBe(1);
    /** Lets the steps pass by themselves until one of another kind, or another of the same, is up. */
    const pass = () => {
      const n = useGame.getState().step?.n;
      while (useGame.getState().step?.n === n) vi.advanceTimersByTime(50);
    };
    expect(useGame.getState().state.enemies[0]?.location).toBe("B1");
    pass();
    // Each attack is a step too, with the health it left.
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().state.rogues[0]?.health).toBe(7);
    expect(useGame.getState().state.rogues[1]?.health).toBe(6);
    pass();
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().state.rogues[1]?.health).toBe(5);
    // The Alarm passes, each threat waits however long it's left, Refresh passes, and the screen has caught up.
    pass();
    expect(kind()).toBe("alarm");
    pass();
    expect(kind()).toBe("threat");
    vi.advanceTimersByTime(600_000);
    expect(useGame.getState().step).toMatchObject({ hold: true, leader: "spider" });
    useGame.getState().advance();
    expect(kind()).toBe("threat");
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
    // A press on a step that passes does nothing at all, to it or to its motion.
    const settled = vi.fn();
    onSettleMotion(settled);
    useGame.getState().acknowledge();
    expect(settled).not.toHaveBeenCalled();
    expect(kind()).toBe("enemyMoved");
    useGame.getState().advance();
    expect(kind()).toBe("enemyAttacked");
    expect(useGame.getState().transition?.n).toBeGreaterThan(moving?.n ?? 0);
    while (kind() !== "threat") useGame.getState().advance();
    const { n } = useGame.getState().step ?? {};
    // On one that waits, a press while its card is still on its way only settles it.
    useGame.getState().acknowledge();
    expect(settled).toHaveBeenCalledTimes(1);
    expect(useGame.getState().step?.n).toBe(n);
    // Then a new press leaves it.
    useGame.getState().acknowledge();
    expect(useGame.getState().step?.n).toBe((n ?? 0) + 1);
    onSettleMotion(() => {});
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

  it("goes at once to a command made meanwhile: whoever made it was past all of this", () => {
    choose("endTurn");
    choose("endTurn");
    vi.advanceTimersByTime(1000);
    expect(kind()).toBe("enemyMoved");
    // Someone else who holds Spider is at his next turn already, and draws a card.
    const { game } = useGame.getState();
    const from = game.state.log.length;
    const hand = game.state.rogues[0]?.hand.length ?? 0;
    game.choose("spider", "draw");
    showCommand(game, from);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.rogues[0]?.hand.length).toBe(hand + 1);
    expect(useGame.getState().state.rogues[0]?.actionsLeft).toBe(3);
  });

  it("shows the dice land, then what they came to resting beside the turn", () => {
    start();
    useGame.getState().debug({ op: "forceDice", values: [6, 5] });
    choose("pickLock:B1");
    choose("roll");
    // The dice land first, whatever is pressed meanwhile.
    expect(kind()).toBe("roll");
    expect(result()).toBeNull();
    expect(useGame.getState().state.pending).toBeNull();
    useGame.getState().acknowledge();
    expect(kind()).toBe("roll");
    useGame.getState().advance();
    // On a turn, nothing follows the roll: the result is the game as it stands.
    expect(useGame.getState().step).toBeNull();
    expect(result()?.result.success).toBe(true);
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
    expect(result()?.result.success).toBe(true);
    answer("draw");
    expect(result()).toBeNull();
  });

  it("is seen before the choice or the next turn that follows it, and passes by itself", () => {
    for (const [name, next] of [
      ["result-before-choice", "choice"],
      ["result-before-turn", "action"],
    ] as const) {
      playLast(name);
      diceLand();
      expect(onScreen(), name).toEqual({ step: "result", hold: false });
      vi.advanceTimersByTime(10_000);
      expect(onScreen(), name).toBe(next);
      expect(result(), name).toBeNull();
    }
  });

  it("waits when the roll killed the tester, and is gone once it's moved on from", () => {
    playLast("step-result-killed");
    vi.advanceTimersByTime(60_000);
    expect(onScreen()).toEqual({ step: "result", hold: true });
    expect(useGame.getState().state.pending).toBeNull();
    useGame.getState().advance();
    expect(onScreen()).toBe("action");
    expect(result()).toBeNull();
  });

  it("comes once the dice have landed, for a window that can still change it too", () => {
    playLast("after-roll");
    expect(useGame.getState().state.pending).toBeNull();
    diceLand();
    expect(onScreen()).toBe("window");
  });

  it("doesn't hold up the end of a turn whose last action was the roll, nor come back after it", () => {
    playLast("result-last-action");
    diceLand();
    expect(onScreen()).toBe("action");
    expect(result()?.result.success).toBe(true);
    answer("endTurn");
    expect(onScreen()).toBe("action");
    expect(useGame.getState().state.activeRogue).toBe("lydia");
    expect(result()).toBeNull();
  });

  it("is how a reveal goes too: it rests, and the mover's turn goes on at once", () => {
    playLast("rest-reveal-guard");
    expect(onScreen()).toBe("action");
    const { rest } = useGame.getState();
    expect(rest && stepKind(rest.events)).toBe("reveal");
    answer("draw");
    expect(useGame.getState().rest).toBeNull();
  });

  it("isn't shown again by the threat it belongs to", () => {
    playLast("step-threat-after-result");
    const kinds = runThrough();
    expect(kinds[0]).toBe("threat");
    expect(kinds).not.toContain("result");
    expect(result()).toBeNull();
  });

  it("stays on the tester's own turn when the round's last roll leaves them nothing to do", () => {
    const game = newGame();
    game.choose("spider", "endTurn");
    for (let n = 0; n < 3; n++) game.choose("lydia", "draw");
    game.debug({ op: "forceDice", values: [6, 5] });
    game.choose("lydia", "pickLock:B1");
    expect(useGame.getState().loadReplay(toReplay(game)).divergence).toBeNull();
    answer("roll");
    vi.advanceTimersByTime(60_000);
    expect(onScreen()).toBe("action");
    const { state, rest } = useGame.getState();
    expect(state.activeRogue).toBe("lydia");
    expect(state.pending?.options.map((o) => o.id)).toEqual(["endTurn"]);
    expect(result()).toMatchObject({
      test: { rogue: "lydia", kind: "pickLock" },
      result: { success: true, total: 14 },
    });
    expect(rest?.events).toContainEqual({ type: "locks", cell: "B1", change: -1 });
    // Ending the turn plays the round on, without the result.
    answer("endTurn");
    const kinds = runThrough();
    expect(kinds[0]).toBe("noMove");
    expect(kinds).not.toContain("result");
  });
});

describe("whose step it is", () => {
  it("knows a rogue's new opening hand as their own, which nobody else is shown", () => {
    expect(ownStep([{ type: "handReplaced", rogue: "spider", count: 2 }])).toBe("spider");
    expect(ownStep([{ type: "roundStarted", round: 2 }])).toBeNull();
  });

  it("is led by whoever holds its rogue: any of several, and no player watching", () => {
    expect(leads({ leader: "spider" }, ["lydia", "spider"])).toBe(true);
    expect(leads({ leader: "spider" }, ["lydia"])).toBe(false);
    expect(leads({ leader: "spider" }, [])).toBe(false);
  });
});
