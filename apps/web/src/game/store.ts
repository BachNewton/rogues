/**
 * The game store: the running engine Game, a React-safe snapshot of its state,
 * and the commands that change it. A game lives in its room: a link
 * (`net/online.ts`) sends every change there and brings in everyone else's.
 * Nothing is saved on the device. A game with no room (a bug report loaded in
 * dev, a test) is detached: its changes go nowhere, and its viewer plays every
 * rogue.
 *
 * The store's `state` is what the screen shows, which can be behind the game.
 * When a command makes the rules play steps of their own (enemies moving, the
 * Alarm, encounter cards), the screen plays them back one at a time
 * (`game/steps.ts`): each is the state as it stood at that step, with nobody
 * asked, and it either passes on a timer or holds until this player
 * acknowledges it (`advance`). The game itself is never held: `game` is always
 * the game as it stands, and what other players do meanwhile queues behind the
 * steps this player hasn't seen yet.
 */
import {
  allRogueDefs,
  backOut,
  type Command,
  type DebugChange,
  Game,
  type GameSetup,
  type GameState,
  type HeldCosts,
  type Option,
  type Rebuilt,
  type Replay,
  type RogueId,
  rebuildGame,
  toReplay,
  type Uid,
} from "@rogues/engine";
import { create } from "zustand";
import { sameCommand } from "../net/sync.ts";
import { scaled } from "../ui/settings.ts";
import { mayBackOut } from "./held.ts";
import type { LastResult } from "./lastResult.ts";
import { leadMs, type Plan, plan, planBack, planMs } from "./motions.ts";
import { type OnScreen, onScreen, type Shown } from "./onScreen.ts";
import { phaseNow } from "./round.ts";
import { playback, stepIsFor, stepShown } from "./steps.ts";

/**
 * What the screen shows (`OnScreen`), and what changes it. `lastResult` is the
 * last test the latest answer resolved, kept until the next answer or until
 * the player dismisses it. Debug changes keep it; undo and a new game clear it.
 */
export interface GameStore extends OnScreen {
  game: Game;
  /**
   * How the screen moves to `state` from what it showed before
   * (`game/motions.ts`), new with every change presented; null when the screen
   * cuts to it (a game rebuilt, an undo, a debug change), with nothing to move.
   */
  transition: Transition | null;
  /** Where the game on screen came from: a room, a replay loaded with no room, or none yet (the title screen). */
  source: "none" | "room" | "replay";
  /** Set when a command was refused; cleared by the next change. */
  error: string | null;
  /** Puts away the last test's result (its Done): the "now" box goes back to the turn, and the log keeps it. While the motion that leads to it plays, a press only settles that, as on a step that holds. */
  dismissResult(): void;
  /** Moves on from the step on screen to the next: what its timer does. */
  advance(): void;
  /**
   * The player's press of the control that moves on (`held`: a held key
   * repeating). It moves on from a step only once the step has been seen: a
   * press while its motion plays settles the motion and, on a step that holds,
   * goes no further; a held key runs through steps that pass, and stops at one
   * that holds.
   */
  acknowledge(held: boolean): void;
  /** Answers the prompt. `cards` is for an option answered with cards: the ones this answer names. */
  choose(option: Option, cards?: readonly Uid[]): void;
  debug(change: DebugChange): void;
  undo(): void;
  /**
   * Backs out of the action being built up to, when the engine allows it and
   * the action is this player's: drops the choice that started it and
   * everything since, as an undo drops one command.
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
  /** A log of `n` was just cut back to `game`'s commands: by an undo, or backing out of an action. */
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

/** What `game`'s screen has of something it shows, for the seats this player holds. */
function screenOf(game: Game, shown: Shown): OnScreen {
  return onScreen(game, shown, link.seats(shown.state));
}

/** Something waiting to be shown, and how the screen goes to it. */
interface Queued extends Shown {
  /** Shown as a cut, with no motion: a game rebuilt, an undo, a debug change. */
  cut: boolean;
  /** What an action that was backed out of had held, and gives back now. */
  back?: HeldCosts | null;
}

/** How the screen moves to what it shows now; `n` counts them, so each is played once. */
export interface Transition {
  n: number;
  plan: Plan;
}

/** What is on screen (the first) and what is waiting behind it. Its last entry is always the game as it stands. */
let queue: Queued[] = [];
let stepsShown = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
/** When the last step of a playback was moved on from. */
let playbackEnded = Number.NEGATIVE_INFINITY;
let transitions = 0;
/** When the motion on screen ends, by the clock. */
let motionUntil = 0;
/** Brings the motion on screen to its end at once: the motion layer's, once it's there. */
let settleMotion: () => void = () => {};

/** The motion layer brings its motion to its end at once with this, when a press says the player has seen enough. */
export function onSettleMotion(settle: () => void): void {
  settleMotion = settle;
}

/** How long ago the screen caught up with the game, in milliseconds: a press meant for the last step must not answer what comes after it. */
export function sincePlayback(): number {
  return Date.now() - playbackEnded;
}

/** Puts the head of the queue on screen, and starts its timer if it's a step that passes by itself. */
function present(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const head = queue[0];
  if (!head) return;
  const { game, state: was, held } = useGame.getState();
  const next = screenOf(game, head);
  const events = head.state.log.slice(was.log.length);
  // Only what follows on from what was on screen moves; anything else is a cut.
  const follows = !head.cut && head.state.log.length >= was.log.length;
  const moves = head.back
    ? planBack(head.back)
    : follows
      ? plan(
          events,
          head.state,
          { was: held, now: next.held },
          { was: phaseNow(was), now: phaseNow(head.state) },
        )
      : null;
  const transition = moves && { n: ++transitions, plan: moves };
  const motion = planMs(transition?.plan ?? null);
  motionUntil = Date.now() + scaled(motion);
  useGame.setState({
    ...next,
    transition,
    error: null,
  });
  // A step that passes stays for its motion, then its own time, which already runs as the round goes to its phase.
  if (head.step && !head.step.hold) {
    const ms = head.step.ms + motion - leadMs(transition?.plan ?? null);
    timer = setTimeout(() => useGame.getState().advance(), scaled(ms));
  }
}

/**
 * What comes back when the screen goes to `game`, if that is backing out of the
 * action it shows being built up to, whoever backed out; null when it isn't.
 */
function backedOut(game: Game): HeldCosts | null {
  const { game: was, held } = useGame.getState();
  const out = held && backOut(was);
  if (!out || game.setup.seed !== was.setup.seed) return null;
  const back = game.commands.length === was.commands.length - out.commands;
  return back && game.state.log.length === held.since ? held : null;
}

/**
 * Shows the game as it stands, with nothing new played back. What this player
 * has yet to see comes first, as far as it happened in `game` too: when someone
 * backs out or undoes, or the room fills in what a lost connection missed, only
 * what `game` no longer has goes. A debug change shows at once.
 */
function showNow(game: Game, lastResult: LastResult | null): void {
  const { game: was } = useGame.getState();
  const back = backedOut(game);
  const shared = was === game ? 0 : sharedCommands(was, game);
  const upTo = was.marks[shared]?.log ?? was.state.log.length;
  const unseen =
    shared === 0 ? [] : queue.filter(({ step, state }) => step && state.log.length <= upTo);
  const head = queue[0];
  // Behind steps still to be seen, only commands this client never had are jumped over.
  const cut = unseen.length === 0 || game.commands.length > shared;
  queue = [...unseen, { state: game.snapshot(), step: null, lastResult, cut, back }];
  useGame.setState({ game });
  if (queue[0] !== head) present();
}

/** How many commands two games have in common, from the start. */
function sharedCommands(a: Game, b: Game): number {
  if (JSON.stringify(a.setup) !== JSON.stringify(b.setup)) return 0;
  const differs = a.commands.findIndex((command, i) => !sameCommand(command, b.commands[i]));
  return differs < 0 ? a.commands.length : differs;
}

/**
 * Shows what a command just did to `game`, whose log had `from` events before
 * it: each step worth showing (`playback`), in order, then the game as it
 * stands. They join the end of the queue, so nothing already waiting is
 * skipped.
 */
function showPlayed(game: Game, from: number): void {
  const seats = link.seats(game.state);
  const { steps: played, lastResult } = playback(game, from);
  const steps = played.flatMap(({ state, events }): Queued[] =>
    stepIsFor(events, seats)
      ? [{ state, step: stepShown(++stepsShown, events), lastResult: null, cut: false }]
      : [],
  );
  const head = queue[0];
  // What was the game as it stood is now behind it: only the steps still to be seen stay.
  queue = [
    ...queue.filter((shown) => shown.step !== null),
    ...steps,
    { state: game.snapshot(), step: null, lastResult, cut: false },
  ];
  useGame.setState({ game });
  if (queue[0] !== head) present();
}

/** Recomputes what the screen offers, after the seats this player holds changed. */
export function refreshView(): void {
  const head = queue[0];
  if (head) useGame.setState(screenOf(useGame.getState().game, head));
}

/** Plays in a room from now on, through its link; null leaves it, for the title screen. */
export function setGameLink(next: GameLink | null): void {
  link = next ?? DETACHED;
  useGame.setState({ source: next ? "room" : "none" });
  refreshView();
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/** A new game's setup: these rogues, in seat order, on a random seed unless one is given. */
export function freshSetup(rogues: readonly RogueId[], seed = randomSeed()): GameSetup {
  return { seed, rogues: [...rogues] };
}

export const useGame = create<GameStore>((set, get) => {
  /** Drops the game's last `count` commands, by replaying the rest, here and in the room. */
  const cut = (count: number) => {
    const { game } = get();
    if (count <= 0 || count > game.commands.length) return;
    const kept = Game.replay(game.setup, game.commands.slice(0, -count));
    link.undone(kept, game.commands.length);
    showNow(kept, null);
  };
  // Stands in until a room's game arrives; the title screen shows none of it.
  const initial = new Game(freshSetup(allRogueDefs().map((r) => r.id)));
  const shown: Queued = { state: initial.snapshot(), step: null, lastResult: null, cut: true };
  queue = [shown];
  return {
    ...screenOf(initial, shown),
    game: initial,
    transition: null,
    source: "none",
    error: null,
    choose(option, cards) {
      if (!link.ready()) return;
      const { game } = get();
      const from = game.state.log.length;
      try {
        game.record = true;
        game.choose(option.player, option.id, cards);
        link.sent(game, game.commands.at(-1) as Command);
        showPlayed(game, from);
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
        showNow(game, get().lastResult);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    dismissResult() {
      if (!get().lastResult) return;
      if (Date.now() < motionUntil) {
        motionUntil = 0;
        settleMotion();
        return;
      }
      const head = queue[0];
      if (head) head.lastResult = null;
      set({ lastResult: null });
    },
    advance() {
      // The last entry is the game as it stands: there is nothing to move on to from there.
      if (queue.length < 2 || !queue[0]?.step) return;
      queue = queue.slice(1);
      if (!queue[0]?.step) playbackEnded = Date.now();
      present();
    },
    acknowledge(held) {
      const step = queue[0]?.step;
      if (!step) return;
      if (Date.now() < motionUntil) {
        motionUntil = 0;
        settleMotion();
        if (step.hold) return;
      }
      if (held && step.hold) return;
      get().advance();
    },
    undo() {
      if (link.ready()) cut(1);
    },
    backOut() {
      if (!link.ready()) return;
      const { game, held, seats } = get();
      const out = mayBackOut(held, seats) ? backOut(game) : null;
      if (out) cut(out.commands);
    },
    newGame(seed) {
      if (!link.ready()) return;
      const fresh = new Game(freshSetup(get().game.setup.rogues, seed));
      link.replaced(fresh, get().game.commands.length);
      showNow(fresh, null);
    },
    loadReplay(replay) {
      link.leave();
      link = DETACHED;
      const { game, applied, divergence } = rebuildGame(replay);
      showNow(game, null);
      set({ source: "replay" });
      return { applied, divergence };
    },
    exportLog() {
      return JSON.stringify(toReplay(get().game), null, 2);
    },
  };
});

/**
 * Shows a game the link brought in from the room, at once, as it stands.
 * `lastResult` is a result to keep on screen with it, if there is one.
 */
export function showGame(game: Game, lastResult: LastResult | null): void {
  showNow(game, lastResult);
}

/**
 * Shows what a command from the room just did to `game`, whose log had `from`
 * events before it: the steps the rules played, then the game as it stands,
 * behind whatever this player has yet to see.
 */
export function showCommand(game: Game, from: number): void {
  showPlayed(game, from);
}
