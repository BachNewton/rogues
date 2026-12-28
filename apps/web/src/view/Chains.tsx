/**
 * The chains across what something in the game stops: a card that would be
 * usable but for it, an action's button, a room that can't be entered. Drawn
 * over the thing's art, in the art's own pixels, so its links are one size
 * wherever they show.
 */
type Line = [x1: number, y1: number, x2: number, y2: number];

/** What is chained, and so how wide the chains reach. */
export type Chained = "mini" | "full" | "button" | "room";

/** For each: the art's size, a link's width, and each chain from end to end, past the art's edges. */
const CHAINS: Record<Chained, { w: number; h: number; link: number; lines: Line[] }> = {
  mini: {
    w: 94,
    h: 96,
    link: 9,
    lines: [
      [-6, 6, 100, 90],
      [100, 6, -6, 90],
    ],
  },
  full: {
    w: 196,
    h: 84,
    link: 11,
    lines: [
      [-8, 2, 204, 82],
      [204, 2, -8, 82],
    ],
  },
  // The whole of it, from corner to corner.
  button: {
    w: 96,
    h: 42,
    link: 8,
    lines: [
      [-16, -7, 112, 49],
      [112, -7, -16, 49],
    ],
  },
  // Under its name and rules, which stay to be read.
  room: {
    w: 320,
    h: 160,
    link: 15,
    lines: [
      [-12, 4, 332, 156],
      [332, 4, -12, 156],
    ],
  },
};

/** One chain, pulled tight: its links are seen face on and edge on by turns. */
function Chain({ line: [x1, y1, x2, y2], link }: { line: Line; link: number }) {
  const long = link * 1.65;
  const pitch = long * 0.72;
  const count = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / pitch) + 1;
  const links = Array.from({ length: count }, (_, i) => i);
  const turn = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  const ring = (i: number) => ({
    x: i * pitch - long / 2,
    y: -link / 2,
    width: long,
    height: link,
    rx: link / 2,
  });
  return (
    <g transform={`translate(${x1} ${y1}) rotate(${turn})`}>
      {links
        .filter((i) => i % 2 === 0)
        .map((i) => (
          <g key={i} className="r-chain-face">
            <rect {...ring(i)} strokeWidth={link * 0.51} data-edge="" />
            <rect {...ring(i)} strokeWidth={link * 0.27} />
          </g>
        ))}
      {links
        .filter((i) => i % 2 === 1)
        .map((i) => (
          <rect
            key={i}
            className="r-chain-side"
            x={i * pitch - long / 2}
            y={-link * 0.2}
            width={long}
            height={link * 0.4}
            rx={link * 0.2}
            strokeWidth={link * 0.12}
          />
        ))}
    </g>
  );
}

export function Chains({ on }: { on: Chained }) {
  const { w, h, link, lines } = CHAINS[on];
  return (
    <svg
      className="r-chains"
      data-on={on}
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {lines.map((line) => (
        <Chain key={line.join()} line={line} link={link} />
      ))}
    </svg>
  );
}
