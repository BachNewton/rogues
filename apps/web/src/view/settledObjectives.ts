/**
 * An objective achieved or lost, played as its card. It is whipped out of the
 * objectives' summary and read; achieved, a sticker is slapped on it; lost, it
 * is ripped in two; and either way it is tossed aside. Its mark in the summary
 * changes as the sticker lands or the card comes in two. The motion layer plays
 * it from a plan's `settled` (`game/motions.ts`), on a layer of its own that a
 * press or the next change doesn't cut short. Objectives settled while others
 * play wait for them to be done. Each is heard as the sticker lands or the rip
 * starts.
 */
import { create } from "zustand";
import { anchor, SETTLED_MS, type Settled, settledMs, settledTimes } from "../game/motions.ts";
import { freeArea } from "../ui/freeArea.ts";
import { scaled } from "../ui/settings.ts";
import { playSound } from "../ui/sound.ts";

/** Whether any card is on screen or about to be: the game-over screen comes after them. */
export const useSettledObjectives = create<{ playing: boolean }>(() => ({ playing: false }));

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One to play: its card, its mark, and how the mark looked before. */
interface Act {
  standing: Settled["standing"];
  card: HTMLElement;
  mark: HTMLElement;
  old: HTMLElement | null;
}

/** When each thing happens to a card, and how long after the first of them it is dealt with. */
type Times = ReturnType<typeof settledTimes> & { wait: number };

const timers = new Set<ReturnType<typeof setTimeout>>();
/** What was planned and hasn't begun: begun at once when the player moves on. */
const waiting = new Map<ReturnType<typeof setTimeout>, Act[]>();
/** The marks that still look as they did, each with the copy that shows it. */
const covered = new Map<HTMLElement, HTMLElement | null>();
/** The cards on screen, and those to come after them. */
let shown: HTMLElement[] = [];
let queue: Act[][] = [];
/** What comes once every card is done. */
let next: (() => void) | null = null;

function make(cls: string): HTMLElement {
  const el = document.createElement("div");
  el.className = cls;
  return el;
}

function put(el: HTMLElement, at: Rect): HTMLElement {
  Object.assign(el.style, {
    position: "absolute",
    left: `${at.x}px`,
    top: `${at.y}px`,
    width: `${at.w}px`,
    height: `${at.h}px`,
    margin: "0",
  });
  document.querySelector(".r-settled")?.appendChild(el);
  return el;
}

/** Where a card is held: off its place, turned and scaled. */
const pose = (x: number, y: number, turn: number, scale = 1) =>
  `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})`;

/** How long the sound of the tear builds before it gives: it starts that much ahead of the rip. */
export const TEAR_BUILDS_MS = 100;

type Frame = [ms: number, look: Keyframe, easing?: string];

/** Plays keyframes at their times from the start, holding the first before and the last after. */
function line(el: Element, end: number, frames: Frame[], wait = 0): void {
  el.animate(
    frames.map(([ms, look, easing]) => ({ ...look, offset: ms / end, ...(easing && { easing }) })),
    { duration: scaled(end), delay: scaled(wait), fill: "both" },
  );
}

function after(ms: number, fn: () => void): void {
  const t = setTimeout(() => {
    timers.delete(t);
    fn();
  }, scaled(ms));
  timers.add(t);
}

function rectOf(el: HTMLElement): Rect {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

/** Keeps a mark as it was. */
function cover({ mark, old }: Act): void {
  if (old) put(old, rectOf(mark));
  mark.style.visibility = "hidden";
  covered.set(mark, old);
}

/** Shows a mark as it is now. */
function uncover(mark: HTMLElement): void {
  covered.get(mark)?.remove();
  covered.delete(mark);
  mark.style.visibility = "";
}

// ---- The tear

const SLICES = 24;
/** Points of the torn edge in each slice. */
const TEETH = 5;

/** A number from 0 to 1 that is always the same for the same `n`. */
const noise = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
/** The same, changing smoothly from one whole number to the next. */
const wave = (n: number) => {
  const i = Math.floor(n);
  const t = n - i;
  const s = t * t * (3 - 2 * t);
  return noise(i) * (1 - s) + noise(i + 1) * s;
};

/**
 * How the tear goes, in one pull. `down`: how much of the card it has crossed.
 * `lean`: how far its sides bend apart.
 */
function pull(ms: number, from: number, through: number): { down: number; lean: number } {
  const t = Math.max(0, Math.min(1, (ms - from) / (through - from)));
  const freed = Math.max(0, Math.min(1, (ms - through) / 70));
  return { down: t ** 1.35, lean: (0.08 + 0.12 * t) * (1 - 0.9 * freed) };
}

/**
 * A card ripped in two, top to bottom, and its halves tossed aside. Each half
 * is drawn in slices across, so it bends away above the tear while the rest
 * still holds. The print parts along a clean line, and between its edges the
 * board's fibres show. The card itself lies over them, whole below the tear.
 */
function tear(held: HTMLElement, card: HTMLElement, box: Rect, times: Times, seed: number): void {
  const { w, h } = box;
  const { act: from, done: through, tossed, gone: T, wait } = times;
  const rows = SLICES * TEETH;
  const parting = Array.from({ length: rows + 1 }, (_, i) => {
    const t = i / rows;
    return w * (0.53 - 0.05 * t + (wave(t * 3 + seed * 31) - 0.5) * 0.035);
  });
  // The board gives in fibres, so its edge is rough where the print's is clean.
  const edge = parting.map(
    (x, i) => x + w * ((noise(i + seed * 13) - 0.5) * 0.02 + (wave(i / 4 + seed) - 0.5) * 0.014),
  );
  const print = (side: number, i: number) =>
    (parting[i] ?? 0) +
    side * w * ((side < 0 ? 0.034 : 0.022) + 0.016 * wave((i / rows) * 9 + seed + side * 40));
  const frames: number[] = [];
  for (let ms: number = from; ms <= through + 80; ms += 12) frames.push(ms);
  const soft = h * 0.18;
  for (const side of [-1, 1]) {
    const half = make("r-settled-half");
    half.style.transformOrigin = `${edge[rows]}px ${h}px`;
    held.appendChild(half);
    // All of the paper first, then all of the print over it.
    for (let n = 0; n < 2 * SLICES; n++) {
      const k = n % SLICES;
      const y0 = (k / SLICES) * h;
      // Each runs on under the next, so no line shows between them.
      const y1 = Math.min(h, ((k + 1) / SLICES) * h + 2);
      const middle = ((k + 0.5) / SLICES) * h;
      const slice = make("r-settled-slice");
      slice.style.transformOrigin = `50% ${middle}px`;
      const cut = (outer: number, at: (i: number) => number) => {
        const points: string[] = [`${outer}px ${y0}px`];
        for (let j = 0; j <= TEETH + 1; j++) {
          const i = Math.min(rows, k * TEETH + j);
          const y = Math.min(y1, (i / rows) * h);
          points.push(`${at(i)}px ${y}px`);
        }
        points.push(`${outer}px ${y1}px`);
        return `polygon(${points.join(", ")})`;
      };
      const under = n < SLICES;
      const part = under ? make("r-settled-board") : (card.cloneNode(true) as HTMLElement);
      part.style.clipPath = under
        ? cut((edge[k * TEETH] ?? 0) + side * w * 0.09, (i) => edge[i] ?? 0)
        : cut(side < 0 ? -2 : w + 2, (i) => print(side, i));
      slice.append(part);
      half.appendChild(slice);
      line(
        slice,
        T,
        [
          [0, { transform: "translateX(0px) skewX(0rad)" }],
          ...frames.map((ms): Frame => {
            const { down, lean } = pull(ms, from, through);
            const above = Math.max(0, down * h - middle);
            const bent = 1 - Math.exp(-above / soft);
            const off = side * lean * (above - soft * bent);
            const skew = -side * Math.atan(lean * bent);
            return [ms, { transform: `translateX(${off}px) skewX(${skew}rad)` }];
          }),
          [
            T,
            {
              transform: `translateX(${side * 0.02 * (h - middle)}px) skewX(${-side * 0.02}rad)`,
            },
          ],
        ],
        wait,
      );
    }
    // The hands part, one up and one down, and both halves are tossed aside.
    const apart = pose(side * w * 0.12, side * h * 0.035, side * 9);
    const gone = pose(-(box.x + w * 2), side * h * 0.25 - h * 0.1, side < 0 ? -150 : -95);
    const late = side < 0 ? 0 : 45;
    line(
      half,
      T,
      [
        [0, { opacity: 0, transform: pose(0, 0, 0) }],
        [from - 1, { opacity: 0, transform: pose(0, 0, 0) }],
        [from, { opacity: 1, transform: pose(0, 0, 0) }],
        [through - 15, { opacity: 1, transform: pose(0, 0, 0) }, "ease-out"],
        [through + 80, { opacity: 1, transform: apart }],
        [tossed + late, { opacity: 1, transform: apart }, "cubic-bezier(0.45, 0, 0.85, 0.75)"],
        [T - 50 + late, { opacity: 1, transform: gone }],
        [T, { opacity: 1, transform: gone }],
      ],
      wait,
    );
  }
  // What the tear hasn't reached is still one card.
  const whole = make("r-settled-half");
  whole.appendChild(card);
  held.appendChild(whole);
  line(
    whole,
    T,
    [
      [0, { clipPath: "inset(-30px -30px -30px -30px)", opacity: 1 }],
      [from - 1, { clipPath: "inset(-30px -30px -30px -30px)", opacity: 1 }],
      ...frames.map(
        (ms): Frame => [
          ms,
          {
            clipPath: `inset(${pull(ms, from, through).down * h}px -30px -30px -30px)`,
            opacity: ms < through ? 1 : 0,
          },
        ],
      ),
      [T, { clipPath: `inset(${h}px 0px 0px 0px)`, opacity: 0 }],
    ],
    wait,
  );
}

// ---- Playing

/** The gap between cards side by side, and beside them all. */
const GAP = 24;

/** A card, whipped out to the middle of the map's free area and dealt with: the `i`th of `n`. */
function deal({ standing, card, mark }: Act, i: number, n: number): void {
  const free = freeArea({ width: innerWidth, height: innerHeight });
  const w = Math.min(200, (free.width - GAP * (n + 1)) / n);
  const h = w * 1.4;
  const cx = free.x + free.width / 2 + (i - (n - 1) / 2) * (w + GAP);
  const cy = free.y + free.height / 2;
  const box = { x: cx - w / 2, y: cy - h / 2, w, h };
  const at = rectOf(mark);
  const held = put(make("r-settled-held"), box);
  held.style.setProperty("--w", `${w}px`);
  // The one being dealt with lies over those still to come.
  held.style.zIndex = String(n - i);
  shown.push(held);
  const wait = i * SETTLED_MS.next;
  const times = { ...settledTimes(standing, n), wait };
  const { act, done, tossed, gone: T } = times;
  after(wait + done, () => {
    uncover(mark);
    mark.animate([{ transform: "scale(1.35)" }, { transform: "none" }], {
      duration: scaled(260),
      easing: "ease-out",
    });
  });
  after(wait + (standing === "done" ? done : act - TEAR_BUILDS_MS), () => {
    playSound(standing === "done" ? "objectiveDone" : "objectiveLost");
  });
  const flat = pose(0, 0, 0);
  const { out } = SETTLED_MS;
  // Out fast, a little too far, and still.
  const whip: Frame[] = [
    [
      0,
      {
        opacity: 0,
        transform: pose(at.x + at.w / 2 - cx, at.y + at.h / 2 - cy, -80, at.w / w),
      },
      "cubic-bezier(0.15, 0.7, 0.35, 1)",
    ],
    [40, { opacity: 1 }],
    [out * 0.68, { transform: pose(w * 0.05, h * 0.02, 6, 1.07) }, "ease-in-out"],
    [out, { transform: flat }],
  ];
  if (standing === "lost") {
    line(held, T, [...whip, [T, { opacity: 1, transform: flat }]], wait);
    tear(held, card, box, times, i + 1);
    return;
  }
  held.append(card);
  const sticker = card.querySelector(".r-settled-sticker");
  const off = pose(w * 0.3, w * 0.25, 24, 2.3);
  if (sticker)
    line(
      sticker,
      T,
      [
        [0, { opacity: 0, transform: off }],
        [act - 1, { opacity: 0, transform: off }],
        [act, { opacity: 1, transform: off }, "ease-in"],
        [done, { opacity: 1, transform: pose(0, 0, -13) }],
        [T, { opacity: 1, transform: pose(0, 0, -13) }],
      ],
      wait,
    );
  const stuck = pose(0, 0, 2);
  const away = pose(-(box.x + w * 2), -h * 0.15, -200);
  line(
    held,
    T,
    [
      ...whip,
      // The slap knocks it back, off square.
      [done - 10, { transform: flat }, "ease-out"],
      [done + 45, { transform: pose(-w * 0.02, -h * 0.015, 4.5, 0.91) }, "ease-out"],
      [done + 150, { transform: pose(0, 0, 1.5, 1.015) }, "ease-in-out"],
      [done + 230, { transform: stuck }],
      [tossed, { transform: stuck }, "cubic-bezier(0.45, 0, 0.85, 0.75)"],
      [T, { opacity: 1, transform: away }],
    ],
    wait,
  );
}

/** Deals with what was settled together, or once what is on screen is done. */
function begin(acts: Act[]): void {
  if (shown.length > 0) {
    queue.push(acts);
    return;
  }
  acts.forEach((act, i) => {
    deal(act, i, acts.length);
  });
  after(settledMs(acts), () => {
    clearShown();
    const then = queue.shift();
    if (then) begin(then);
    else if (waiting.size === 0) {
      useSettledObjectives.setState({ playing: false });
      next?.();
      next = null;
    }
  });
}

function clearShown(): void {
  for (const held of shown) held.remove();
  shown = [];
}

/**
 * Plays the objectives a change settled, once what settled them has been seen.
 * `old` gives how a mark looked before; the cards are drawn by the motion layer,
 * out of sight, to be copied.
 */
export function playSettled(
  settled: readonly Settled[],
  old: (objective: string) => HTMLElement | null,
): void {
  const acts = settled.flatMap(({ objective, standing }): Act[] => {
    const card = document
      .querySelector(`.r-motion-faces [data-settled="${objective}"] > *`)
      ?.cloneNode(true);
    const mark = document.querySelector<HTMLElement>(
      `[data-motion="${anchor.objective(objective)}"]`,
    );
    return card && mark ? [{ standing, card: card as HTMLElement, mark, old: old(objective) }] : [];
  });
  if (acts.length === 0) return;
  acts.forEach(cover);
  useSettledObjectives.setState({ playing: true });
  const timer = setTimeout(
    () => {
      waiting.delete(timer);
      begin(acts);
    },
    scaled(Math.max(...settled.map((s) => s.at))),
  );
  waiting.set(timer, acts);
}

/** Runs `fn` once every card on screen or about to be is done: at once when there is none. */
export function afterSettled(fn: () => void): void {
  if (useSettledObjectives.getState().playing) next = fn;
  else fn();
}

/** The player moved on: what hasn't begun begins now. */
export function hurrySettled(): void {
  for (const [timer, acts] of [...waiting]) {
    clearTimeout(timer);
    waiting.delete(timer);
    begin(acts);
  }
}

/** The game on screen is another: nothing more is shown of the last. */
export function clearSettled(): void {
  for (const timer of [...waiting.keys(), ...timers]) clearTimeout(timer);
  waiting.clear();
  timers.clear();
  queue = [];
  next = null;
  clearShown();
  for (const mark of [...covered.keys()]) uncover(mark);
  useSettledObjectives.setState({ playing: false });
}
