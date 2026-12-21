/**
 * The game store: the running engine Game, a React-safe snapshot of its state,
 * and the commands that change it. A game lives in its room: a link
 * (`net/online.ts`) sends every change there and brings in everyone else's.
 * Nothing is saved on the device. A game with no room (a bug report loaded in
 * dev, a test) is detached: its changes go nowhere, and its viewer plays every
 * rogue.
 */
import {
  allRogueDefs,
  type BackOut,
  backOut,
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
  /** Whether this player can back out of the test waiting for its roll (`backOut`). */
  canBackOut: boolean;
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
  /** Puts away the last test's result (the panel's Done): the Resolution panel goes, and the log keeps it. */
  dismissResult(): void;
  choose(option: Option): void;
  debug(change: DebugChange): void;
  undo(): void;
  /**
   * Backs out of the test waiting for its roll, when the engine allows it and
   * the test is this player's: drops the choice that started it and everything
   * since, as an undo drops one command.
   */
  backOut(): void;
  /** Starts over in the same room with the same rogues, in the same seats. */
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
  /** A log of `n` was just cut back to `game`'s commands: by an undo, or backing out of a test. */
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

/** How this player can back out of the pending test: only one whose rogue they hold; null when they can't. */
export function backOutFor(game: Game, seats: readonly RogueId[]): BackOut | null {
  const out = backOut(game);
  return out && seats.includes(out.rogue) ? out : null;
}

/** The state the UI shows, and the seats it is narrowed to: a player is offered only their own rogues' options. */
function snapshot(game: Game): Pick<GameStore, "state" | "seats" | "canBackOut"> {
  const state = game.snapshot();
  const seats = link.seats(state);
  if (state.pending) {
    state.pending.options = state.pending.options.filter((o) => seats.includes(o.player));
  }
  return { state, seats, canBackOut: backOutFor(game, seats) !== null };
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

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** A new game's setup: these rogues, in seat order, on a random seed unless one is given. */
export function freshSetup(rogues: readonly RogueId[], seed = randomSeed()): GameSetup {
  return { seed, rogues: [...rogues] };
}

export const useGame = create<GameStore>((set, get) => {
  const commit = (game: Game, lastResult: LastResult | null = null) => {
    set({ game, ...snapshot(game), error: null, lastResult });
  };
  /** Drops the game's last `count` commands, by replaying the rest, here and in the room. */
  const cut = (count: number) => {
    const { game } = get();
    if (count <= 0 || count > game.commands.length) return;
    const kept = Game.replay(game.setup, game.commands.slice(0, -count));
    link.undone(kept, game.commands.length);
    commit(kept);
  };
  // Stands in until a room's game arrives; the title screen shows none of it.
  const initial = new Game(freshSetup(allRogueDefs().map((r) => r.id)));
  return {
    game: initial,
    ...snapshot(initial),
    source: "none",
    error: null,
    lastResult: null,
    choose(option) {
      if (!link.ready()) return;
      const { game } = get();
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
      if (link.ready()) cut(1);
    },
    backOut() {
      if (!link.ready()) return;
      const out = backOutFor(get().game, get().seats);
      if (out) cut(out.commands);
    },
    newGame(seed) {
      if (!link.ready()) return;
      const fresh = new Game(freshSetup(get().game.setup.rogues, seed));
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
