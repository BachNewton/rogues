/**
 * The game store: the running engine Game, a React-safe snapshot of its state,
 * and the commands that change it. Games are saved to localStorage as their
 * replay (setup plus command list), and restored by replaying them.
 */
import {
  type DebugChange,
  Game,
  type GameEvent,
  type GameSetup,
  type GameState,
  type Option,
  type Rebuilt,
  type Replay,
  rebuildGame,
  type SkillTest,
  type TestResult,
  toReplay,
} from "@rogues/engine";
import { create } from "zustand";

const SAVE_KEY = "rogues.save.v1";

/** A test the last answer resolved, as the engine logged it, and what followed it. */
export interface LastResult {
  test: SkillTest;
  result: TestResult;
  /** The events the same answer logged after the test resolved: its effects. */
  effects: GameEvent[];
}

export interface GameStore {
  game: Game;
  /** Deep copy of the engine state after the last change. */
  state: GameState;
  /** Set when a command was refused; cleared by the next change. */
  error: string | null;
  /**
   * The last test the latest answer resolved, kept until the next answer. Debug
   * changes keep it; undo and a new game clear it.
   */
  lastResult: LastResult | null;
  choose(option: Option): void;
  debug(change: DebugChange): void;
  undo(): void;
  newGame(seed?: number): void;
  /**
   * Replaces the game with one rebuilt from a replay, as far as this engine
   * accepts its commands, and says where it diverged if it did.
   */
  loadReplay(replay: Replay): Pick<Rebuilt, "applied" | "divergence">;
  exportLog(): string;
}

/** Called just before each answer is sent, while the screen still shows what it answers. */
const beforeChoose = new Set<(option: Option) => void>();

/** Runs `fn` before every answer; returns the function that stops it. */
export function onBeforeChoose(fn: (option: Option) => void): () => void {
  beforeChoose.add(fn);
  return () => beforeChoose.delete(fn);
}

/** The last test resolved in the events an answer logged, with the events after it. */
function resultIn(events: GameEvent[]): LastResult | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "testResolved") {
      return { test: e.test, result: e.result, effects: events.slice(i + 1) };
    }
  }
  return null;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

export function freshSetup(seed = randomSeed()): GameSetup {
  return { seed, rogues: ["spider", "lydia"] };
}

function save(game: Game): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(toReplay(game)));
  } catch {
    // Storage full or unavailable: the game still plays, it just won't resume.
  }
}

function load(): Game {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Replay;
      return Game.replay(saved.setup, saved.commands);
    }
  } catch {
    // A save from an older engine may no longer replay: start fresh.
  }
  return new Game(freshSetup());
}

export const useGame = create<GameStore>((set, get) => {
  const commit = (game: Game, lastResult: LastResult | null = null) => {
    save(game);
    set({ game, state: game.snapshot(), error: null, lastResult });
  };
  const initial = load();
  save(initial);
  return {
    game: initial,
    state: initial.snapshot(),
    error: null,
    lastResult: null,
    choose(option) {
      const { game } = get();
      for (const fn of beforeChoose) fn(option);
      const from = game.state.log.length;
      try {
        game.choose(option.player, option.id);
        commit(game, resultIn(game.state.log.slice(from)));
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    debug(change) {
      const { game } = get();
      try {
        game.debug(change);
        commit(game, get().lastResult);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    undo() {
      const { game } = get();
      if (game.commands.length === 0) return;
      commit(Game.replay(game.setup, game.commands.slice(0, -1)));
    },
    newGame(seed) {
      commit(new Game(freshSetup(seed)));
    },
    loadReplay(replay) {
      const { game, applied, divergence } = rebuildGame(replay);
      commit(game);
      return { applied, divergence };
    },
    exportLog() {
      return JSON.stringify(toReplay(get().game), null, 2);
    },
  };
});
