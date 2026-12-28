/**
 * How the dice are thrown: where each die is, how it is turned and how high it
 * is, at every moment from leaving the hand to lying in its place. One curve
 * carries it along and turns it, so the two slow down together and stop
 * together, and it always ends flat with the number it rolled facing up.
 *
 * Only the geometry: `diceArt.ts` draws a die in a pose, and `Dice.tsx` puts
 * the dice on the page.
 */
export type V = [number, number, number];
export type M = [V, V, V];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** A direction of the die, as it is turned. */
export const by = (m: M, v: V): V => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
/** One turn after another. */
const mul = (a: M, b: M): M => {
  const col = (i: 0 | 1 | 2): V => by(a, [b[0][i], b[1][i], b[2][i]]);
  const [x, y, z] = [col(0), col(1), col(2)];
  return [
    [x[0], y[0], z[0]],
    [x[1], y[1], z[1]],
    [x[2], y[2], z[2]],
  ];
};
/** A turn of `a` radians about an axis of length 1. */
const about = ([x, y, z]: V, a: number): M => {
  const c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
};

/** Each number's side of the cube: its normal, and one way along it. */
export const SIDES: [number, V, V][] = [
  [1, [0, 0, 1], [1, 0, 0]],
  [6, [0, 0, -1], [1, 0, 0]],
  [2, [1, 0, 0], [0, 1, 0]],
  [5, [-1, 0, 0], [0, 1, 0]],
  [3, [0, 1, 0], [0, 0, 1]],
  [4, [0, -1, 0], [0, 0, 1]],
];
export interface Pose {
  x: number;
  y: number;
  /** Its height off the table, 0 to 1. */
  h: number;
  size: number;
  turn: M;
}

/** Bounces: where in the throw each starts and ends, and how high it goes. */
const BOUNCES: [number, number, number][] = [
  [-0.12, 0.4, 1],
  [0.4, 0.66, 0.3],
  [0.66, 0.8, 0.07],
];
/** Where a die is a part `t` of the way through its throw. The way along and the turning slow down as one, and end together. */
export function pose(
  value: number,
  n: number,
  t: number,
  die: number,
  start: { x: number; y: number },
): Pose {
  // Apart in the air, so neither covers the other.
  const from =
    n === 0 ? { x: start.x - 14, y: start.y + 18 } : { x: start.x + 26, y: start.y - 26 };
  const left = (1 - t) ** 2.3;
  const hop = BOUNCES.find(([a, b]) => t >= a && t < b);
  const u = hop ? (t - hop[0]) / (hop[1] - hop[0]) : 0;
  const h = hop ? hop[2] * 4 * u * (1 - u) : 0;
  const side = SIDES.find(([v]) => v === value) as [number, V, V];
  const rest: M = [side[2], cross(side[1], side[2]), side[1]];
  // It rolls the way it travels: about the line across its path, with a little twist flat on the table.
  const len = Math.hypot(from.x, from.y) || 1;
  const across: V = [from.y / len, -from.x / len, 0];
  const turns = n === 0 ? 1.9 : 1.55;
  const twist = n === 0 ? 0.32 : -0.42;
  const turn = mul(
    about([0, 0, 1], twist * Math.PI * 2 * left),
    mul(about(across, -turns * Math.PI * 2 * left), rest),
  );
  const out = Math.min(1, t / 0.2);
  const grow = 0.06 + 0.94 * (1 - (1 - out) ** 2);
  return {
    x: from.x * left,
    y: from.y * left - h * 46,
    h,
    size: die * grow * (1 + 0.26 * h),
    turn,
  };
}
