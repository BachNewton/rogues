/**
 * What a player's screen has of a game: the state it shows, offering only what
 * this player may do, with what is held, what each option would roll and what
 * the others are offered beside it. The game store builds it for the live game
 * and the dev examples build it for theirs, so what is seen in an example is
 * what the game would show.
 */
import {
  type Game,
  type GameState,
  type HeldCosts,
  heldCosts,
  type Option,
  type OptionAsks,
  type OptionPreviews,
  optionAsks,
  optionPreviews,
  type RogueId,
} from "@rogues/engine";
import { offeredTo } from "./options.ts";
import type { PlayedStep, StepShown } from "./steps.ts";

/** Something for the screen to show: a step of the rules' own, or the game as it stands. */
export interface Shown {
  /** The game as it stood then, with every rogue's options. */
  state: GameState;
  step: StepShown | null;
  rest: PlayedStep | null;
}

export interface OnScreen {
  /**
   * The game as the screen shows it, offering only what this player may do (the
   * options of the rogues they hold, `seats`). While a step of the rules' own
   * is being shown (`step`), it is the state as it stood at that step, which
   * offers nothing.
   */
  state: GameState;
  /** The step of the rules' own on screen; null when the screen shows the game as it stands. */
  step: StepShown | null;
  /**
   * What the last command came to (a roll's result, what a room's On Reveal
   * did), resting beside what the game asks now, with the game as it stood
   * then. Nobody puts it away: the next command takes its place.
   */
  rest: PlayedStep | null;
  /** The rogues this player holds and acts for; none while watching. Every rogue, in a game with no room. */
  seats: readonly RogueId[];
  /**
   * What the action being built up to costs, while its rogue can still back out
   * of it (`heldCosts`): everyone sees it held. None while a step is being
   * shown. Who can back out is `mayBackOut`'s to say.
   */
  held: HeldCosts | null;
  /** What each option of the prompt waiting would do to a roll: the engine's `optionPreviews`. None while a step is being shown. */
  previews: OptionPreviews;
  /** What each option of the prompt waiting would ask next: the engine's `optionAsks`. Nothing while a step is being shown. */
  asks: OptionAsks;
  /** The prompt's options for the rogues this player doesn't hold: what a partner's menus offer them. None while a step is being shown. */
  others: readonly Option[];
}

/** What can be told ahead of a prompt's options. */
type Ahead = Pick<OnScreen, "previews" | "asks">;

const NOTHING_AHEAD: Ahead = { previews: () => null, asks: () => [] };
/** What was told ahead of each game's prompt, and how many commands it had then. */
const looked = new WeakMap<Game, { commands: number; ahead: Ahead }>();

/** What a game's pending prompt leads to: made once for each prompt, and each option worked out once, when it's first asked about. */
function aheadOf(game: Game): Ahead {
  const commands = game.commands.length;
  const kept = looked.get(game);
  if (kept?.commands === commands) return kept.ahead;
  const ahead = { previews: optionPreviews(game), asks: optionAsks(game) };
  looked.set(game, { commands, ahead });
  return ahead;
}

/** What the screen of a player holding these seats has of `game`, which it shows as `shown`. */
export function onScreen(game: Game, shown: Shown, seats: readonly RogueId[]): OnScreen {
  const { state, step, rest } = shown;
  // Something is held, and there is something to answer, only once the screen has caught up with the game.
  const caughtUp = step === null;
  return {
    state: offeredTo(state, seats),
    step,
    rest,
    seats,
    held: caughtUp ? heldCosts(game) : null,
    ...(caughtUp ? aheadOf(game) : NOTHING_AHEAD),
    others: caughtUp ? (state.pending?.options ?? []).filter((o) => !seats.includes(o.player)) : [],
  };
}
