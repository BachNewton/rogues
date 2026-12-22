/**
 * What a clip is: a short film of the live game, written as where the game
 * starts and what a player then does. Each clip is a file in `clips/` whose
 * default export is one of these; `pnpm film <name>` films it.
 */
import type { Director, Target } from "./director.ts";
import type { Size, Start } from "./stage.ts";

export interface Clip {
  /** What it shows, in a line, for `pnpm film`'s list. */
  about: string;
  /** The game it starts from: an example, some steps short of its end, or a saved report. */
  start: Start;
  /** The window. Unset, 1280 × 720. */
  size?: Size;
  /**
   * Shows each stretch in which the player acts twice: at the game's speed,
   * then this many times slower. For a film about how something moves.
   */
  slow?: number;
  /** Keeps only the part of the window this thing covers when the film starts. Unset, the whole window. */
  crop?: Target;
  /**
   * The player's part: captions, and what they click, drag and press. A
   * caption stays on the note until the next; say what is about to happen,
   * then do it, then `hold` long enough to read the result.
   */
  play(d: Director): Promise<void>;
}

/** Declares a clip. */
export function clip(clip: Clip): Clip {
  return clip;
}
