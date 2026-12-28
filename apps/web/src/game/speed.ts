/**
 * How fast the game goes: the one number every duration follows, animation and
 * timed steps together. It is the same for everyone, since a step that passes
 * does so on each screen's own timer, and those have to agree.
 *
 * Stylesheets read it as `--r-ms`, one millisecond at this speed, which comes
 * from `--r-speed` (`SPEED_STYLE`, on `.r-app`); scripts read it through
 * `scaled`. Nothing that animates, and no timer that exists for show, names a
 * duration any other way (`speed.test.ts` checks).
 */
import type { CSSProperties } from "react";

/** 1 is as designed, 2 twice as fast. */
export const GAME_SPEED = 1;

/** The speed, for the stylesheets: the style of the `.r-app` everything is in. */
export const SPEED_STYLE = { "--r-speed": GAME_SPEED } as CSSProperties;

/** A duration at the game's speed, in milliseconds: every animation, every timed step and every timer that exists for show goes through this. */
export function scaled(ms: number): number {
  return ms / GAME_SPEED;
}
