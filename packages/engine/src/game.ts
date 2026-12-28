/**
 * The Game driver. It runs the rules generator, stores each question it asks as
 * `state.pending`, and resumes it with the answer a player submits.
 *
 * A game is fully described by its setup and its list of commands: replaying them
 * rebuilds the same game exactly, which is how games are saved, restored, undone
 * and debugged.
 */
import { applyDebug, type DebugChange } from "./engine/debug.ts";
import { runGame } from "./engine/flow.ts";
import type { Gen } from "./engine/prompt.ts";
import { createState, type GameSetup } from "./engine/setup.ts";
import { recordingEvents } from "./engine/state.ts";
import type { GameEvent, GameState, Option, Prompt, RogueId, Uid } from "./types.ts";

export type Command =
  /**
   * Answer the pending prompt. `cards` is for an option answered with cards
   * (`pick`): the ones this answer names, none when it's left out.
   */
  | { type: "choose"; player: RogueId; option: string; cards?: Uid[] }
  /** Edit the state directly, for tests and playtesting. */
  | { type: "debug"; change: DebugChange };

/**
 * One thing a command did: an event it logged, and the game as it stood just
 * after. Both are plain data nobody changes afterwards, so they can be kept.
 */
export interface Update {
  event: GameEvent;
  /**
   * The state with the event's change applied and nobody asked: `pending` is
   * null, and the event is the last in its log. A copy of its own, except that
   * the events in its log are the game's.
   */
  state: GameState;
}

/** Where the game stood just before a command, for reading back what led to the pending prompt (`backOut.ts`). */
export interface CommandMark {
  /** How many events the log had. */
  log: number;
  /** The RNG's state. */
  rng: number;
  /** The kind of prompt the command answered; null for a debug change. */
  prompt: Prompt["kind"] | null;
  /** The option it chose; null for a debug change. */
  option: Option | null;
}

export class Game {
  readonly setup: GameSetup;
  readonly commands: Command[] = [];
  /** One per command, in step with `commands`. */
  readonly marks: CommandMark[] = [];
  readonly state: GameState;
  /**
   * Whether to keep the state after each event of a command (`updates`). Off
   * unless whoever drives the game turns it on, since each one is a copy.
   */
  record = false;
  /**
   * What the last command did, in order: one update for each event it logged.
   * Between them they show every change it made that a player could see. Which
   * of them are worth showing is for whoever reads them to say. Empty after a
   * debug command, and unless `record` is on.
   */
  updates: Update[] = [];
  private readonly rules: Gen;

  constructor(setup: GameSetup) {
    this.setup = setup;
    this.state = createState(setup);
    this.rules = runGame(this.state);
    this.resume(undefined);
  }

  /** Rebuilds a game from its setup and commands, with the last one's updates kept. */
  static replay(setup: GameSetup, commands: readonly Command[]): Game {
    const game = new Game(setup);
    for (const [index, command] of commands.entries()) {
      game.record = index === commands.length - 1;
      game.submit(command);
    }
    return game;
  }

  get over(): boolean {
    return this.state.result !== null;
  }

  /** Applies a command. Throws, changing nothing, if it isn't allowed right now. */
  submit(command: Command): void {
    const mark = { log: this.state.log.length, rng: this.state.rng };
    if (command.type === "debug") {
      if (!this.state.pending) throw new Error("The game is over");
      applyDebug(this.state, command.change);
      this.commands.push(command);
      this.marks.push({ ...mark, prompt: null, option: null });
      this.resume({ id: "refresh", player: "", kind: "refresh", label: "" });
      return;
    }
    const pending = this.state.pending;
    if (!pending) throw new Error("The game is over");
    const option = pending.options.find(
      (o) => o.id === command.option && o.player === command.player,
    );
    if (!option) {
      throw new Error(`${command.player} can't choose "${command.option}" now`);
    }
    const picked = pickedCards(option, command.cards);
    this.commands.push(command);
    this.marks.push({ ...mark, prompt: pending.kind, option });
    this.resume(picked ? { ...option, picked } : option);
  }

  /** Shorthand for submitting a choose command. `cards` is for an option answered with cards. */
  choose(player: RogueId, option: string, cards?: readonly Uid[]): void {
    this.submit({ type: "choose", player, option, ...(cards ? { cards: [...cards] } : {}) });
  }

  /** Settles the opening hands with every rogue still deciding keeping theirs. For tests and arranged setups. */
  keepHands(): void {
    while (this.state.pending?.kind === "mulligan") {
      this.choose(this.state.pending.players[0] as RogueId, "replace");
    }
  }

  /** Shorthand for submitting a debug command. */
  debug(change: DebugChange): void {
    this.submit({ type: "debug", change });
  }

  /** A deep copy of the state, safe to hand to a UI. */
  snapshot(): GameState {
    return structuredClone(this.state);
  }

  private resume(answer: Option | undefined): void {
    const updates: Update[] = [];
    const onLog = (state: GameState, event: GameEvent) => {
      if (state === this.state) updates.push({ event, state: copyForUpdate(state) });
    };
    const run = () => (answer === undefined ? this.rules.next() : this.rules.next(answer));
    const recording = this.record && answer?.kind !== "refresh";
    const step = recording ? recordingEvents(onLog, run) : run();
    this.updates = updates;
    this.state.pending = step.done ? null : step.value;
  }
}

/**
 * A copy of the state to keep beside an event: everything deep but the log.
 * Events never change once logged, so a copy of the list is enough, and the
 * log is most of a long game's state.
 */
function copyForUpdate(state: GameState): GameState {
  const { log, pending: _pending, ...rest } = state;
  return { ...copyData(rest), pending: null, log: log.slice() };
}

/**
 * A deep copy of plain data (arrays, plain objects and primitives, as the state
 * is): several times faster than `structuredClone`, which matters when a
 * command makes dozens of copies.
 */
function copyData<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value;
  if (Array.isArray(value)) return value.map(copyData) as T;
  const copy: Record<string, unknown> = {};
  for (const key in value) copy[key] = copyData(value[key]);
  return copy as T;
}

/** The cards an answer names, for an option answered with cards; null for any other. Throws if the answer names a card it can't. */
function pickedCards(option: Option, cards: readonly Uid[] | undefined): Uid[] | null {
  if (!option.pick) {
    if (cards !== undefined) throw new Error(`"${option.id}" isn't answered with cards`);
    return null;
  }
  const picked = cards ?? [];
  const allowed = new Set(option.pick);
  if (new Set(picked).size !== picked.length || picked.some((uid) => !allowed.has(uid))) {
    throw new Error(`${option.player} can't answer "${option.id}" with those cards`);
  }
  if (picked.length > (option.pickMax ?? allowed.size)) {
    throw new Error(`"${option.id}" is answered with at most ${option.pickMax} cards`);
  }
  return [...picked];
}
