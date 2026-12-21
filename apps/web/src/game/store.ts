/**
 * The game store: the running engine Game, a React-safe snapshot of its state,
 * and the commands that change it. A game lives in its room: a link
 * (`net/online.ts`) sends every change there and brings in everyone else's.
 * Nothing is saved on the device. A game with no room (a bug report loaded in
 * dev, a test) is detached: its changes go nowhere, and its viewer plays every
 * rogue.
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
  type RogueId,
  rebuildGame,
  toReplay,
} from "@rogues/engine";
import { create } from "zustand";
import { type LastResult, resultIn } from "./lastResult.ts";

export interface GameStore {
  game: Game;
  /**
   * Deep copy of the engine state after the last change, offering only what
   * this player may do: the options of the rogues they hold (`seats`).
   */
  state: GameState;
  /** The rogues this player acts for: the seats they hold in the room; every rogue of a detached game. */
  seats: readonly RogueId[];
  /** Where the game on screen came from: a room, a replay loaded with no room, or none yet (the title screen). */
  source: "none" | "room" | "replay";
  /** Set when a command was refused; cleared by the next change. */
  error: string | null;
  /**
   * The last test the latest answer resolved, kept until the next answer or
   * until the player dismisses it. Debug changes keep it; undo and a new game
   * clear it.
   */
  lastResult: LastResult | null;
  /** Puts away the last test's result: the Resolution panel goes, and Recent keeps it. */
  dismissResult(): void;
  choose(option: Option): void;
  debug(change: DebugChange): void;
  undo(): void;
  newGame(seed?: number): void;
  /**
   * Leaves any room and shows a game rebuilt from a replay, as far as this
   * engine accepts its commands, detached. Says where it diverged if it did.
   */
  loadReplay(replay: Replay): Pick<Rebuilt, "applied" | "divergence">;
  exportLog(): string;
}

/**
 * Where a game's changes go. Every change is applied here first, so it shows
 * at once, and then handed to the link.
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
  /** The rogues of `state` this player acts for. */
  seats(state: GameState): readonly RogueId[];
}

/** No room: changes go nowhere, and the viewer plays every rogue. */
const DETACHED: GameLink = {
  ready: () => true,
  sent() {},
  undone() {},
  replaced() {},
  leave() {},
  seats: (state) => state.rogues.map((r) => r.id),
};

let link: GameLink = DETACHED;

/** The state the UI shows, and the seats it is narrowed to: a player is offered only their own rogues' options. */
function snapshot(game: Game): Pick<GameStore, "state" | "seats"> {
  const state = game.snapshot();
  const seats = link.seats(state);
  if (state.pending) {
    state.pending.options = state.pending.options.filter((o) => seats.includes(o.player));
  }
  return { state, seats };
}

/** Recomputes the state the UI shows, after the seats this player holds changed. */
export function refreshView(): void {
  useGame.setState((s) => snapshot(s.game));
}

/** Plays in a room from now on, through its link; null leaves it, for the title screen. */
export function setGameLink(next: GameLink | null): void {
  link = next ?? DETACHED;
  useGame.setState((s) => ({ ...snapshot(s.game), source: next ? "room" : "none" }));
}

/** Called just before each answer is sent, while the screen still shows what it answers. */
const beforeChoose = new Set<(option: Option) => void>();

/** Runs `fn` before every answer; returns the function that stops it. */
export function onBeforeChoose(fn: (option: Option) => void): () => void {
  beforeChoose.add(fn);
  return () => beforeChoose.delete(fn);
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

export function freshSetup(seed = randomSeed()): GameSetup {
  return { seed, rogues: ["spider", "lydia"] };
}

export const useGame = create<GameStore>((set, get) => {
  const commit = (game: Game, lastResult: LastResult | null = null) => {
    set({ game, ...snapshot(game), error: null, lastResult });
  };
  // Stands in until a room's game arrives; the title screen shows none of it.
  const initial = new Game(freshSetup());
  return {
    game: initial,
    ...snapshot(initial),
    source: "none",
    error: null,
    lastResult: null,
    choose(option) {
      if (!link.ready()) return;
      const { game } = get();
      for (const fn of beforeChoose) fn(option);
      const from = game.state.log.length;
      try {
        game.choose(option.player, option.id);
        link.sent(game, game.commands.at(-1) as Command);
        commit(game, resultIn(game.state.log.slice(from)));
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    debug(change) {
      if (!link.ready()) return;
      const { game } = get();
      try {
        game.debug(change);
        link.sent(game, game.commands.at(-1) as Command);
        commit(game, get().lastResult);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    dismissResult() {
      if (get().lastResult) set({ lastResult: null });
    },
    undo() {
      if (!link.ready()) return;
      const { game } = get();
      if (game.commands.length === 0) return;
      const undone = Game.replay(game.setup, game.commands.slice(0, -1));
      link.undone(undone, game.commands.length);
      commit(undone);
    },
    newGame(seed) {
      if (!link.ready()) return;
      const fresh = new Game(freshSetup(seed));
      link.replaced(fresh, get().game.commands.length);
      commit(fresh);
    },
    loadReplay(replay) {
      link.leave();
      link = DETACHED;
      const { game, applied, divergence } = rebuildGame(replay);
      commit(game);
      set({ source: "replay" });
      return { applied, divergence };
    },
    exportLog() {
      return JSON.stringify(toReplay(get().game), null, 2);
    },
  };
});

/**
 * Shows a game the link brought in from the room. `lastResult` is the test the
 * latest command resolved, when it resolved one.
 */
export function showGame(game: Game, lastResult: LastResult | null): void {
  useGame.setState({ game, ...snapshot(game), error: null, lastResult });
}
