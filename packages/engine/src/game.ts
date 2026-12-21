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
import type { GameState, Option, Prompt, RogueId } from "./types.ts";

export type Command =
  /** Answer the pending prompt. */
  | { type: "choose"; player: RogueId; option: string }
  /** Edit the state directly, for tests and playtesting. */
  | { type: "debug"; change: DebugChange };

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
    this.commands.push(command);
    this.marks.push({ ...mark, prompt: pending.kind, option });
    this.resume(option);
  }

  /** Shorthand for submitting a choose command. */
  choose(player: RogueId, option: string): void {
    this.submit({ type: "choose", player, option });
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
    const step = answer === undefined ? this.rules.next() : this.rules.next(answer);
    this.state.pending = step.done ? null : step.value;
  }
}
