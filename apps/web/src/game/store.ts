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
 * asked, and it either passes on a timer or waits for the one player who leads
 * it (`acknowledge`). The game itself is never held: `game` is always the game
 * as it stands.
 *
 * Every player in a room is at the same place in those steps. A leader's press
 * moves this screen and goes to the others through the link (`movedOn`), and
 * theirs arrives the same way (`moveOnTo`). A command does too: only a player
 * who has been moved past everything before it could have made it.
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
import type { Place } from "@rogues/server/protocol";
import { create } from "zustand";
import { cardsInBox, mayBackOut } from "./held.ts";
import { leadMs, type Plan, plan, planBack, planMs } from "./motions.ts";
import { type OnScreen, onScreen, type Shown } from "./onScreen.ts";
import { phaseNow } from "./round.ts";
import { type Sounds, soundsOf } from "./sounds.ts";
import { scaled } from "./speed.ts";
import { leads, ownStep, type Playback, type PlayedStep, playback, stepShown } from "./steps.ts";

/** What the screen shows (`OnScreen`), and what changes it. */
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
  /** Moves on from the step on screen to the next: what its timer does. */
  advance(): void;
  /**
   * The player's press of the control that moves on from a step that waits. It
   * does nothing unless this player leads the step; then it moves everyone on,
   * but only once the step has been seen: a press while its motion plays just
   * settles the motion. A step on a timer takes no press at all, or one that
   * came as the timer ran out would land on whatever is next.
   */
  acknowledge(): void;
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
  /** This player, leading, just moved everyone on to `place`. */
  movedOn(place: Place): void;
  /** `command` was just applied to `game`. */
  sent(game: Game, command: Command): void;
  /** `was` was just cut back to `game`: by an undo, or backing out of an action. */
  undone(game: Game, was: Game): void;
  /** `was` was just replaced by the new `game`. */
  replaced(game: Game, was: Game): void;
  /** Leaves the room for good, as `loadReplay` does. */
  leave(): void;
  /** The rogues of `state` this player acts for. */
  seats(state: GameState): readonly RogueId[];
}

/** No room: changes go nowhere, and the viewer plays every rogue. */
const DETACHED: GameLink = {
  ready: () => true,
  movedOn() {},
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
  /** For a step: where the game is once it has been moved on from. Null for a step only this player is shown, which nobody else moves. */
  next?: Place | null;
}

/** How the screen moves to what it shows now, and what is heard with it; `n` counts them, so each is played once. */
export interface Transition {
  n: number;
  plan: Plan;
  sounds: Sounds;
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
  const shown = useGame.getState();
  const { game, state: was, held } = shown;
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
          { was: cardsInBox(shown), now: cardsInBox(next) },
        )
      : null;
  const transition = moves && {
    n: ++transitions,
    plan: moves,
    sounds: soundsOf(events, moves, head.state),
  };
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

/** Puts these on screen, in place of whatever was there or waiting. */
function show(game: Game, shown: Queued[]): void {
  const head = queue[0];
  queue = shown;
  useGame.setState({ game });
  if (queue[0] !== head) present();
}

/**
 * Shows the game as it stands, with nothing played back and `rest` beside what
 * it asks: a new game, a debug change.
 */
export function showGame(game: Game, rest: PlayedStep | null): void {
  const back = backedOut(game);
  show(game, [{ state: game.snapshot(), step: null, rest, cut: true, back }]);
}

/**
 * Command `n`'s steps, and which of them the players at `place` are waiting on:
 * the first that waits for its leader and hasn't been moved on from, or -1.
 * Only the last command can have one. A debug change plays nothing back.
 */
function waitingAt(game: Game, place: Place): Playback & { n: number; waiting: number } {
  const n = game.commands.length - 1;
  if (game.commands[n]?.type === "debug") return { n, steps: [], rest: null, waiting: -1 };
  const { steps, rest } = playback(game, game.marks[n]?.log ?? 0);
  const passed = place.n > n ? steps.length : place.n === n ? place.step : 0;
  const waiting = steps.findIndex((s, i) => i >= passed && s.hold && !ownStep(s.events));
  return { n, steps, rest, waiting };
}

/**
 * Shows a game rebuilt from its commands, at the place its players are: at the
 * step still waiting for its leader, if there is one, else as it stands, with
 * what its last command came to beside it. Either is a cut: nothing on the
 * screen before leads up to it.
 */
export function showGameAt(game: Game, place: Place): void {
  const { n, steps, rest, waiting } = waitingAt(game, place);
  if (waiting < 0) {
    showGame(game, rest);
    return;
  }
  show(game, [
    ...queued(steps, n, [])
      // By its place among all the steps: those only one player is shown aren't in the queue.
      .filter(({ next }) => next && next.step > waiting)
      .map((shown, i) => ({ ...shown, cut: i === 0 })),
    { state: game.snapshot(), step: null, rest, cut: false },
  ]);
}

/**
 * Everyone is at `place`, as the room has it after this screen lost touch: goes
 * on to it if behind, and back to the step still waiting if ahead of it, since
 * a press of this player's that never reached the room moved nobody else.
 */
export function returnTo(place: Place): void {
  const { game } = useGame.getState();
  const { n, waiting } = waitingAt(game, place);
  const at = queue.find((shown) => shown.next)?.next;
  const ahead = waiting >= 0 && (!at || at.n > n || at.step > waiting + 1);
  if (ahead) showGameAt(game, place);
  else moveOnTo(place);
}

/** Command `n`'s steps, as they wait to be shown; `kept` are those of them only this player is shown that wait for them. */
function queued(steps: readonly PlayedStep[], n: number, kept: readonly PlayedStep[]): Queued[] {
  return steps.flatMap((each, i): Queued[] => {
    const own = ownStep(each.events) !== null;
    if (own && !kept.includes(each)) return [];
    const next = own ? null : { n, step: i + 1 };
    return [
      { state: each.state, step: stepShown(++stepsShown, each), rest: null, cut: false, next },
    ];
  });
}

/**
 * Shows what a command just did to `game`, whose log had `from` events before
 * it: each step worth showing (`playback`), in order, then the game as it
 * stands with what it came to beside it. Whoever made it had been moved past
 * everything before it, so every screen goes to it at once.
 *
 * The opening hands are settled all at once, each player their own, with nobody
 * leading: a rogue's new hand is shown to whoever holds them. It rests, unless
 * they have another hand to settle, which would take its place: then it waits
 * for them alone.
 */
export function showCommand(game: Game, from: number): void {
  const seats = link.seats(game.state);
  const { steps, rest } = playback(game, from);
  const opening = game.marks.at(-1)?.prompt === "mulligan";
  const hand = steps.find((s) => seats.includes(ownStep(s.events) ?? "")) ?? null;
  const { pending } = game.state;
  const another =
    pending?.kind === "mulligan" && pending.options.some((o) => seats.includes(o.player));
  const mine = opening ? queue.filter((shown) => shown.step && !shown.next) : [];
  const resting = opening ? (queue.at(-1)?.rest ?? null) : null;
  show(game, [
    ...mine,
    ...queued(steps, game.commands.length - 1, hand && another ? [hand] : []),
    {
      state: game.snapshot(),
      step: null,
      rest: rest ?? (hand && !another ? hand : resting),
      cut: false,
    },
  ]);
}

/** Everyone is at `place`: goes there, if this screen is behind it. */
export function moveOnTo(place: Place): void {
  const passed = ({ next }: Queued) =>
    next && (next.n < place.n || (next.n === place.n && next.step <= place.step));
  moveOn(queue.filter((shown) => !shown.step || !passed(shown)));
}

/** Leaves the step on screen for what is left of the queue. */
function moveOn(left: Queued[]): void {
  const head = queue[0];
  queue = left;
  if (queue[0] === head) return;
  if (!queue[0]?.step) playbackEnded = Date.now();
  present();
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

/** A new game's setup: a scenario with these rogues, in seat order, on a random seed. */
export function freshSetup(rogues: readonly RogueId[], scenario: string): GameSetup {
  return { seed: randomSeed(), scenario, rogues: [...rogues] };
}

export const useGame = create<GameStore>((set, get) => {
  /** Drops the game's last `count` commands, by replaying the rest, here and in the room. */
  const cut = (count: number) => {
    const { game } = get();
    if (count <= 0 || count > game.commands.length) return;
    const kept = Game.replay(game.setup, game.commands.slice(0, -count));
    link.undone(kept, game);
    // Whoever made the command that was dropped had been moved past everything before it.
    const rest = playback(kept, kept.marks.at(-1)?.log ?? 0).rest;
    showGame(kept, rest);
  };
  // Stands in until a room's game arrives; the title screen shows none of it.
  const initial = new Game({ seed: 1, rogues: [allRogueDefs()[0]?.id ?? ""] });
  const shown: Queued = { state: initial.snapshot(), step: null, rest: null, cut: true };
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
        showCommand(game, from);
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
        showGame(game, get().rest);
      } catch (e) {
        set({ error: e instanceof Error ? e.message : String(e) });
      }
    },
    advance() {
      // The last entry is the game as it stands: there is nothing to move on to from there.
      if (queue.length > 1 && queue[0]?.step) moveOn(queue.slice(1));
    },
    acknowledge() {
      const { step, next } = queue[0] ?? {};
      if (!step?.hold || !leads(step, get().seats) || !link.ready()) return;
      if (Date.now() < motionUntil) {
        motionUntil = 0;
        settleMotion();
        return;
      }
      if (next) link.movedOn(next);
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
    newGame(seed = randomSeed()) {
      if (!link.ready()) return;
      const fresh = new Game({ ...get().game.setup, seed });
      link.replaced(fresh, get().game);
      showGame(fresh, null);
    },
    loadReplay(replay) {
      link.leave();
      link = DETACHED;
      const { game, applied, divergence } = rebuildGame(replay);
      showGameAt(game, { n: game.commands.length, step: 0 });
      set({ source: "replay" });
      return { applied, divergence };
    },
    exportLog() {
      return JSON.stringify(toReplay(get().game), null, 2);
    },
  };
});
