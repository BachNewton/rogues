/**
 * The game store: the running engine Game, a React-safe snapshot of its state,
 * and the commands that change it. Games are saved to localStorage as their setup
 * plus command list, and restored by replaying them.
 */
import {
  type Command,
  type DebugChange,
  Game,
  type GameSetup,
  type GameState,
  type Option,
} from "@rogues/engine";
import { create } from "zustand";

const SAVE_KEY = "rogues.save.v1";

interface Saved {
  setup: GameSetup;
  commands: Command[];
}

export interface GameStore {
  game: Game;
  /** Deep copy of the engine state after the last change. */
  state: GameState;
  /** Set when a command was refused; cleared by the next change. */
  error: string | null;
  choose(option: Option): void;
  debug(change: DebugChange): void;
  undo(): void;
  newGame(seed?: number): void;
  exportLog(): string;
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

export function freshSetup(seed = randomSeed()): GameSetup {
  return { seed, rogues: ["spider", "lydia"] };
}

function save(game: Game): void {
  try {
    const saved: Saved = { setup: game.setup, commands: game.commands };
    localStorage.setItem(SAVE_KEY, JSON.stringify(saved));
  } catch {
    // Storage full or unavailable: the game still plays, it just won't resume.
  }
}

function load(): Game {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Saved;
      return Game.replay(saved.setup, saved.commands);
    }
  } catch {
    // A save from an older engine may no longer replay: start fresh.
  }
  return new Game(freshSetup());
}

export const useGame = create<GameStore>((set, get) => {
  const commit = (game: Game, error: string | null = null) => {
    save(game);
    set({ game, state: game.snapshot(), error });
  };
  const initial = load();
  save(initial);
  return {
    game: initial,
    state: initial.snapshot(),
    error: null,
    choose(option) {
      const { game } = get();
      try {
        game.choose(option.player, option.id);
        commit(game);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    debug(change) {
      const { game } = get();
      try {
        game.debug(change);
        commit(game);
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
    exportLog() {
      const { game } = get();
      return JSON.stringify({ setup: game.setup, commands: game.commands }, null, 2);
    },
  };
});
