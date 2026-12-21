/** The code this build came from, injected by Vite (see `vite.config.ts` and `scripts/git.ts`). */
declare const __BUILD__: { commit: string; dirty: boolean; number: number; date: string };

export const BUILD: { commit: string; dirty: boolean; number: number; date: string } = __BUILD__;

/** One line for people: "Build 143 · ec24ccc · 2026-12-21", flagged when it has uncommitted changes. */
export function buildLabel(): string {
  const parts = [`Build ${BUILD.number}`, BUILD.commit.slice(0, 7)];
  if (BUILD.date) parts.push(BUILD.date);
  return parts.join(" · ") + (BUILD.dirty ? " · uncommitted changes" : "");
}
