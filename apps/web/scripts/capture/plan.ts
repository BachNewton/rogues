/**
 * How a take becomes a film: which stretch of it plays when, at what speed,
 * under which caption. Pure, so it can be tested without a browser.
 *
 * A take is cut into scenes at its captions. Each scene plays at the game's
 * own speed. In slow motion, a scene in which the player acts then plays
 * again, slower, from just before the act until the screen stops changing.
 * Two takes of one clip (a before and an after) are lined up scene by scene on
 * the moment of the act, since the same clip never takes quite the same time twice.
 */

/** What one take left. Every time is in seconds of the game's time since the take's first frame. */
export interface Timeline {
  /** When each frame was drawn: a frame stays on screen until the next. */
  frames: number[];
  captions: { text: string; at: number }[];
  /** When the player acted: each press, drop and key. */
  acts: number[];
  end: number;
}

export interface Segment {
  /** Which caption is on the note: an index into the take's captions, or -1 before the first. */
  caption: number;
  /** How many times slower than the game it plays: 1 for the game's own speed. */
  slower: number;
  /** Whether the scene plays again in slow motion: its note says which pass this is. */
  replayed: boolean;
  /** How long it lasts in the film, in seconds. */
  length: number;
  /** For each take: where in it the segment starts, and where that take holds still once it gets there. */
  takes: { from: number; until: number }[];
}

/** How long before the act a slow replay starts, and how long after the last change it runs, in seconds. */
const LEAD = 0.15;
const TAIL = 0.4;

interface Scene {
  caption: number;
  from: number;
  to: number;
  /** The first act in it, if the player acts. */
  act: number | null;
  /** When the screen last changed in it. */
  still: number;
}

function scenes(take: Timeline): Scene[] {
  const starts = [0, ...take.captions.map((c) => Math.max(0, c.at))];
  return starts.map((from, i) => {
    const to = Math.max(from, starts[i + 1] ?? take.end);
    const act = take.acts.find((a) => a >= from && a < to) ?? null;
    const still = take.frames.findLast((f) => f < to) ?? from;
    return { caption: i - 1, from, to, act, still: Math.max(still, act ?? from) };
  });
}

/**
 * The film of one take, or of several takes of the same clip side by side.
 * `slow` is how many times slower the replays are; null for none.
 */
export function plan(takes: Timeline[], slow: number | null): Segment[] {
  const cut = takes.map(scenes);
  const count = cut[0]?.length ?? 0;
  if (cut.some((c) => c.length !== count)) {
    throw new Error(
      `The takes don't match: they have ${takes.map((t) => t.captions.length).join(" and ")} captions`,
    );
  }
  const segments: Segment[] = [];
  for (let s = 0; s < count; s++) {
    const scene = cut.map((c) => c[s] as Scene);
    const caption = scene[0]?.caption ?? -1;
    const acted = scene.every((x) => x.act !== null);
    const replayed = slow !== null && acted;
    if (acted) {
      // Lined up on the act: as much before it as every take has, as much after as any take has.
      const lead = Math.min(...scene.map((x) => (x.act ?? x.from) - x.from));
      const tail = Math.max(...scene.map((x) => x.to - (x.act ?? x.from)));
      segments.push({
        caption,
        slower: 1,
        replayed,
        length: lead + tail,
        takes: scene.map((x) => ({ from: (x.act ?? x.from) - lead, until: x.to })),
      });
      if (replayed) {
        const before = Math.min(lead, LEAD);
        const after = Math.max(
          ...scene.map((x) => Math.min(x.to, x.still + TAIL) - (x.act ?? x.from)),
        );
        segments.push({
          caption,
          slower: slow,
          replayed,
          length: (before + after) * slow,
          takes: scene.map((x) => ({ from: (x.act ?? x.from) - before, until: x.to })),
        });
      }
    } else {
      segments.push({
        caption,
        slower: 1,
        replayed: false,
        length: Math.max(...scene.map((x) => x.to - x.from)),
        takes: scene.map((x) => ({ from: x.from, until: x.to })),
      });
    }
  }
  return segments.filter((segment) => segment.length > 0.02);
}

/**
 * The frame of one take that each frame of the film shows, at `fps` frames a
 * second: for every segment in turn, an index into the take's frames.
 */
export function sample(segments: Segment[], take: number, frames: number[], fps: number): number[] {
  const shown: number[] = [];
  let k = 0;
  for (const segment of segments) {
    const part = segment.takes[take];
    if (!part) continue;
    const ticks = Math.round(segment.length * fps);
    // A frame drawn exactly as the next scene begins belongs to that scene.
    const last = part.until - 1e-4;
    k = 0;
    for (let i = 0; i < ticks; i++) {
      const at = Math.min(part.from + i / (fps * segment.slower), last);
      while (k + 1 < frames.length && (frames[k + 1] ?? Number.POSITIVE_INFINITY) <= at) k++;
      shown.push(k);
    }
  }
  return shown;
}
