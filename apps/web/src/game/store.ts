/**
 * The game store: the running engine Game, a React-safe snapshot of its state,
 * and the commands that change it. A local hotseat game is saved to localStorage
 * as its replay (setup plus command list), and restored by replaying it. An
 * online game lives in its room instead: a link (`net/online.ts`) sends every
 * change there and brings in everyone else's.
 */
import {
  type Command,
  type DebugChange,
  Game,
  type GameSetup,
  type GameState,
  type Option,
  type Rebuilt,
  type Replay,
  rebuildGame,
  toReplay,
} from "@rogues/engine";
import { create } from "zustand";
import { type LastResult, resultIn } from "./lastResult.ts";

const SAVE_KEY = "rogues.save.v1";

export interface GameStore {
  game: Game;
  /** Deep copy of the engine state after the last change. */
  state: GameState;
  /** Set when a command was refused; cleared by the next change. */
  error: string | null;
  /**
   * The last test the latest answer resolved, kept until the next answer or
   * until the player dismisses it. Debug changes keep it; undo and a new game
   * clear it.
   */
  lastResult: LastResult | null;
  /** Puts away the last test's result (the panel's Done): the Resolution panel goes, and Recent keeps it. */
  dismissResult(): void;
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

/**
 * The online room a game is played in. Every change is applied here first, so it
 * shows at once, and then handed to the link to send. Nothing is saved locally
 * while a link is set: the room holds the game.
 */
export interface GameLink {
  /** Whether a change can be made now: false while offline or catching up. */
  ready(): boolean;
  /** `command` was just applied to `game`. */
  sent(game: Game, command: Command): void;
  /** The last command of a log of `n` was just undone, leaving `game`. */
  undone(game: Game, n: number): void;
  /** A log of `n` was just replaced by the new `game`. */
  replaced(game: Game, n: number): void;
  /** Leaves the room for good, as `loadReplay` does. */
  leave(): void;
  /** Narrows a fresh snapshot to what this player may do: only their seat's options. */
  view(state: GameState): GameState;
}

let link: GameLink | null = null;

/** The state the UI shows: online, narrowed to the player's seat by the link. */
function snapshot(game: Game): GameState {
  const state = game.snapshot();
  return link ? link.view(state) : state;
}

/** Recomputes the state the UI shows, after something the link narrows it by (the seat) changed. */
export function refreshView(): void {
  useGame.setState((s) => ({ state: snapshot(s.game) }));
}

/** Connects the game to an online room, or back to the local save with null. */
export function setGameLink(next: GameLink | null): void {
  link = next;
}

/** Called just before each answer is sent, while the screen still shows what it answers. */
const beforeChoose = new Set<(option: Option) => void>();

/** Runs `fn` before every answer; returns the function that stops it. */
export function onBeforeChoose(fn: (option: Option) => void): () => void {
  beforeChoose.add(fn);
  return () => beforeChoose.delete(fn);
}

/** Called just before a result is put away, while the panel still shows it. */
const beforeDismiss = new Set<() => void>();

/** Runs `fn` before every result put away; returns the function that stops it. */
export function onBeforeDismiss(fn: () => void): () => void {
  beforeDismiss.add(fn);
  return () => beforeDismiss.delete(fn);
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

/** The local hotseat game from localStorage, or a fresh one. */
export function loadLocal(): Game {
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
    if (!link) save(game);
    set({ game, state: snapshot(game), error: null, lastResult });
  };
  const initial = loadLocal();
  save(initial);
  return {
    game: initial,
    state: initial.snapshot(),
    error: null,
    lastResult: null,
    choose(option) {
      if (link && !link.ready()) return;
      const { game } = get();
      for (const fn of beforeChoose) fn(option);
      const from = game.state.log.length;
      try {
        game.choose(option.player, option.id);
        link?.sent(game, game.commands.at(-1) as Command);
        commit(game, resultIn(game.state.log.slice(from)));
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    debug(change) {
      if (link && !link.ready()) return;
      const { game } = get();
      try {
        game.debug(change);
        link?.sent(game, game.commands.at(-1) as Command);
        commit(game, get().lastResult);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    dismissResult() {
      if (!get().lastResult) return;
      for (const fn of beforeDismiss) fn();
      set({ lastResult: null });
    },
    undo() {
      if (link && !link.ready()) return;
      const { game } = get();
      if (game.commands.length === 0) return;
      const undone = Game.replay(game.setup, game.commands.slice(0, -1));
      link?.undone(undone, game.commands.length);
      commit(undone);
    },
    newGame(seed) {
      if (link && !link.ready()) return;
      const fresh = new Game(freshSetup(seed));
      link?.replaced(fresh, get().game.commands.length);
      commit(fresh);
    },
    loadReplay(replay) {
      link?.leave();
      const { game, applied, divergence } = rebuildGame(replay);
      commit(game);
      return { applied, divergence };
    },
    exportLog() {
      return JSON.stringify(toReplay(get().game), null, 2);
    },
  };
});

/**
 * Shows a game the link brought in from the room. Not saved: the room holds it.
 * `lastResult` is the test the latest command resolved, when it resolved one.
 */
export function showGame(game: Game, lastResult: LastResult | null): void {
  useGame.setState({ game, state: snapshot(game), error: null, lastResult });
}
