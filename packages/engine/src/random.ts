/**
 * Deterministic random numbers for the game state.
 *
 * The generator's whole state is one unsigned 32-bit integer, so it lives inside
 * the serializable game state: the same seed and the same commands always
 * produce the same game.
 */

/** A seed or the generator's state after some draws. */
export type RandomState = number;

/** Draws a float in [0, 1) and returns it with the next state (mulberry32). */
export function nextRandom(state: RandomState): [value: number, next: RandomState] {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** Draws an integer in [0, max). */
export function nextInt(state: RandomState, max: number): [value: number, next: RandomState] {
  const [value, next] = nextRandom(state);
  return [Math.floor(value * max), next];
}

/** Rolls one six-sided die. */
export function rollD6(state: RandomState): [value: number, next: RandomState] {
  const [value, next] = nextInt(state, 6);
  return [value + 1, next];
}
