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
import { recordingBeats } from "./engine/state.ts";
import type { GameState, Option, Prompt, RogueId, Uid } from "./types.ts";

export type Command =
  /**
   * Answer the pending prompt. `cards` is for an option answered with cards
   * (`pick`): the ones this answer names, none when it's left out.
   */
  | { type: "choose"; player: RogueId; option: string; cards?: Uid[] }
  /** Edit the state directly, for tests and playtesting. */
  | { type: "debug"; change: DebugChange };

/** A step the rules played on their own: the game as it stood when it ended, and where in its log it began. */
export interface Beat {
  /** The state at the step's end, with nobody asked: `pending` is null. */
  state: GameState;
  /** The length of the log when the step began: what the step did is everything logged from there. Never before the last beat. */
  from: number;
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
   * Whether to keep the state at each beat of a command (`beats`). Off unless a
   * UI that plays the rules' own steps one at a time turns it on.
   */
  record = false;
  /**
   * The steps the rules played on their own during the last command, in order,
   * between the answer and the next prompt: the state as it stood at each
   * one's beat. Empty unless `record` is on.
   */
  beats: Beat[] = [];
  /**
   * The length of the log at the last beat. No later step begins before it, so
   * nothing is told twice: an encounter whose test has had its result shown
   * goes on from there. Kept whether or not `record` is on.
   */
  private told = 0;
  private readonly rules: Gen;

  constructor(setup: GameSetup) {
    this.setup = setup;
    this.state = createState(setup);
    this.rules = runGame(this.state);
    this.resume(undefined);
  }

  /** Rebuilds a game from its setup and commands. */
  static replay(setup: GameSetup, commands: readonly Command[]): Game {
    const game = new Game(setup);
    for (const command of commands) game.submit(command);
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
    const beats: Beat[] = [];
    const resumed = this.state.log.length;
    const onBeat = (state: GameState, from: number | null) => {
      if (state !== this.state) return;
      const began = from ?? this.untoldTest(resumed)?.from;
      if (began === undefined) return;
      if (this.record) {
        beats.push({
          state: { ...structuredClone(state), pending: null },
          from: Math.max(began, this.told),
        });
      }
      this.told = state.log.length;
    };
    const step = recordingBeats(onBeat, () =>
      answer === undefined ? this.rules.next() : this.rules.next(answer),
    );
    // A test's result is a step of its own before anything is asked, except the
    // tester's own turn: whatever they do next, they have seen it.
    if (!step.done) {
      const { kind, players } = step.value;
      const tester = this.untoldTest(resumed)?.rogue;
      if (kind !== "action" || players[0] !== tester) onBeat(this.state, null);
    }
    this.beats = beats;
    this.state.pending = step.done ? null : step.value;
  }

  /** The test resolved since the log was `since` long that no beat has shown: who took it, and where it began in the log. */
  private untoldTest(since: number): { rogue: RogueId; from: number } | null {
    const { log } = this.state;
    for (let i = log.length - 1; i >= Math.max(since, this.told); i--) {
      const e = log[i];
      if (e?.type !== "testResolved") continue;
      const from = log.findLastIndex((x) => x.type === "testStarted" && x.test.id === e.test.id);
      return { rogue: e.test.rogue, from };
    }
    return null;
  }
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
  return [...picked];
}
