/** The code this build came from, injected by Vite (see `vite.config.ts` and `scripts/git.ts`). */
interface Build {
  commit: string;
  dirty: boolean;
  number: number;
  date: string;
  engine: string;
}

declare const __BUILD__: Build;

export const BUILD: Build = __BUILD__;

/**
 * What a game is stamped with when it's made here, and must be stamped with to
 * be played here: the engine's fingerprint, since only the engine that recorded
 * a game is sure to replay it. Everything else only compares it.
 */
export const STAMP: string = BUILD.engine;

/** One line for people: "Build 143 · ec24ccc · 2026-12-21", flagged when it has uncommitted changes. */
export function buildLabel(): string {
  const parts = [`Build ${BUILD.number}`, BUILD.commit.slice(0, 7)];
  if (BUILD.date) parts.push(BUILD.date);
  return parts.join(" · ") + (BUILD.dirty ? " · uncommitted changes" : "");
}
