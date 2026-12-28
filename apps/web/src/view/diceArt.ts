/**
 * What the dice look like: a solid with rounded corners, seen straight on
 * (no perspective), lit from the upper left, with its shadow on the table.
 * Drawn in code, on a canvas; `diceThrow.ts` says where each die is.
 */
import { by, cross, dot, type Pose, SIDES, type V } from "./diceThrow.ts";

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};
const LIGHT: V = [-0.37, -0.55, 0.75];

/** A die's colours, from the look (`--r-die-*`): a side in full light and out of it, its pips and its shadow. */
export interface DieColours {
  lit: string;
  shade: string;
  pip: string;
  shadow: string;
}

/** `k` of one colour, from 0 to 1, in another. */
const mix = (one: string, k: number, other: string) =>
  `color-mix(in srgb, ${one} ${Math.max(0, Math.min(1, k)) * 100}%, ${other})`;

/** The outline round a set of points. */
function hull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: [number, number][]) => {
    const out: [number, number][] = [];
    for (const c of q) {
      while (out.length > 1) {
        const [a, b] = [
          out[out.length - 2] as [number, number],
          out[out.length - 1] as [number, number],
        ];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(c);
    }
    return out.slice(0, -1);
  };
  return [...half(p), ...half(p.reverse())];
}

/** A die's shadow, softer and further off the higher it is. */
export function drawShadow(
  g: CanvasRenderingContext2D,
  p: Pose,
  die: number,
  { shadow }: DieColours,
): void {
  const [x, y, r] = [p.x + p.h * 14, p.y + p.h * 46 + 3 + p.h * 12, die * (0.72 + p.h * 0.3)];
  const fill = g.createRadialGradient(x, y, r * 0.35, x, y, r);
  fill.addColorStop(0, mix(shadow, 0.55 - 0.3 * p.h, "transparent"));
  fill.addColorStop(1, "transparent");
  g.fillStyle = fill;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** One solid: its whole outline first, so nothing shows through at its corners, then the sides that face us. */
export function drawDie(
  g: CanvasRenderingContext2D,
  p: Pose,
  { lit, shade, pip }: DieColours,
): void {
  const half = p.size / 2;
  const r = p.size * 0.17;
  const corners = [-1, 1].flatMap((x) =>
    [-1, 1].flatMap((y) =>
      [-1, 1].map((z): [number, number] => {
        const [cx, cy] = by(p.turn, [x * (half - r), y * (half - r), z * (half - r)]);
        return [p.x + cx, p.y + cy];
      }),
    ),
  );
  g.save();
  g.lineJoin = "round";
  g.beginPath();
  for (const [i, [x, y]] of hull(corners).entries()) i === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
  g.closePath();
  g.lineWidth = r * 2;
  g.strokeStyle = g.fillStyle = mix(lit, 0.7, shade);
  g.stroke();
  g.fill();
  for (const [value, normal, along] of SIDES) {
    const n = by(p.turn, normal);
    if (n[2] <= 0.001) continue;
    const u = by(p.turn, along);
    const v = by(p.turn, cross(normal, along));
    g.save();
    g.transform(u[0], u[1], v[0], v[1], p.x + n[0] * half, p.y + n[1] * half);
    // A side comes in as it turns to us, so none of them ever pops into sight.
    g.globalAlpha = Math.min(1, n[2] / 0.18);
    const flat = half - r * 0.5;
    g.fillStyle = mix(lit, 0.42 + 0.72 * dot(n, LIGHT), shade);
    g.beginPath();
    g.roundRect(-flat, -flat, flat * 2, flat * 2, r * 0.8);
    g.fill();
    g.fillStyle = pip;
    for (const [px, py] of PIPS[value] as [number, number][]) {
      g.beginPath();
      g.arc(px * half * 0.5, py * half * 0.5, half * 0.18, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
  g.restore();
}
