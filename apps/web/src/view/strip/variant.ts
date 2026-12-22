/**
 * Which strip is drawn across the top: today's, or one of the options being
 * compared. `?strip=a`, `b` or `c` in the address picks one, in the game, in a
 * room and on the isolation route alike; without it, today's.
 */
export const STRIPS = ["today", "a", "b", "c"] as const;
export type StripVariant = (typeof STRIPS)[number];

export function stripVariant(): StripVariant {
  if (typeof window === "undefined") return "today";
  const asked = new URLSearchParams(window.location.search).get("strip");
  return STRIPS.find((s) => s === asked) ?? "today";
}
