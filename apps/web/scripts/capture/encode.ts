/**
 * Makes a film from a clip's takes with ffmpeg: the frames in the order and at
 * the speeds the plan gives, under the caption's note.
 *
 * The colours are what the page drew, and each step here keeps them so:
 * - the frames are lossless, and stay RGB through every filter (the notes are
 *   laid over in RGB too);
 * - every pixel is doubled before the film's 4:2:0, so the colour detail that
 *   format halves is still one value per pixel of the page, and thin coloured
 *   edges stay true;
 * - RGB is converted to BT.709 limited range explicitly, and the stream is
 *   tagged as that, which is what players assume for a film this size. Left
 *   to defaults, ffmpeg converts as BT.601 and says nothing, and every player
 *   then shows the colours slightly wrong.
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { type Strip, strips } from "./note.ts";
import { type Segment, sample } from "./plan.ts";
import { frameFile, type Take } from "./record.ts";

/** Frames a second of the film. */
export const FPS = 60;
/** The note's paper, behind its image. */
const PAPER = "0xfff3a8";
const TO_BT709 =
  "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p," +
  "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";
/** Back to RGB as exactly, at the size of the page, for a still taken from the film. */
const FROM_BT709 =
  "scale=iw/2:ih/2:in_color_matrix=bt709:in_range=tv:flags=accurate_rnd+full_chroma_int+full_chroma_inp,format=rgb24";
const TAGS = [
  "-colorspace",
  "bt709",
  "-color_primaries",
  "bt709",
  "-color_trc",
  "bt709",
  "-color_range",
  "tv",
];

function ffmpeg(args: string[], cwd: string): Promise<void> {
  return new Promise((done, failed) => {
    const run = spawn("ffmpeg", ["-v", "error", "-y", ...args], { cwd, windowsHide: true });
    let errors = "";
    run.stderr.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    run.on("error", () => failed(new Error("ffmpeg isn't on the PATH: a film needs it")));
    run.on("exit", (code) =>
      code === 0 ? done() : failed(new Error(`ffmpeg failed:\n${errors.trim()}`)),
    );
  });
}

/** The frames a take shows through the film, as a list ffmpeg reads: each frame, and how long it stays. */
function frameList(take: Take, index: number, segments: Segment[]): string {
  const shown = sample(segments, index, take.timeline.frames, FPS);
  const lines: string[] = [];
  const file = (frame: number) =>
    // Left to itself ffmpeg reads stills at 25 a second, and drops the frames between.
    `file '${join(take.dir, frameFile(frame)).replaceAll("\\", "/")}'\noption framerate ${FPS}`;
  for (let i = 0; i < shown.length; ) {
    let j = i;
    while (j < shown.length && shown[j] === shown[i]) j++;
    lines.push(file(shown[i] ?? 0), `duration ${((j - i) / FPS).toFixed(6)}`);
    i = j;
  }
  // The list's last frame is given again, or its duration is ignored.
  lines.push(file(shown.at(-1) ?? 0));
  return lines.join("\n");
}

/** What the note says during a segment: the caption, tagged with the speed when the scene plays twice. */
function noteFor(segment: Segment, captions: string[]): Strip {
  const text = captions[segment.caption] ?? "";
  if (!segment.replayed) return { text };
  return { text, tag: segment.slower === 1 ? "Real speed" : `${segment.slower}× slower` };
}

export interface Film {
  /** The film's length in seconds. */
  length: number;
  /** One still per caption, taken from the film as that caption ends: for checking a film without playing it. */
  checks: string[];
}

/**
 * Writes the film of `takes` to `out`. One take fills the film; two are a
 * before and an after, each under its label, side by side when both fit the
 * width of one window, else one above the other. `work` is a folder for the
 * files made on the way.
 */
export async function encode(
  browser: Browser,
  takes: { take: Take; label?: string }[],
  segments: Segment[],
  out: string,
  work: string,
  checksAs: string,
): Promise<Film> {
  mkdirSync(work, { recursive: true });
  const first = takes[0]?.take;
  if (!first) throw new Error("A film needs a take");
  const captions = first.timeline.captions.map((c) => c.text);
  const parts = takes.map(({ take }) => take.crop ?? { x: 0, y: 0, ...take.size });
  const width = Math.max(...parts.map((p) => p.width));
  const height = Math.max(...parts.map((p) => p.height));
  const beside = takes.length > 1 && width * takes.length <= 1280;
  const across = beside ? width * takes.length : width;

  // The notes: one image per caption and speed, and one per label.
  const notes: Strip[] = [];
  const spans: { note: number; from: number; to: number }[] = [];
  let at = 0;
  for (const segment of segments) {
    const strip = noteFor(segment, captions);
    const to = at + Math.round(segment.length * FPS) / FPS;
    if (strip.text !== "" || strip.tag) {
      let note = notes.findIndex((n) => n.text === strip.text && n.tag === strip.tag);
      if (note < 0) note = notes.push(strip) - 1;
      const last = spans.at(-1);
      if (last && last.note === note && last.to === at) last.to = to;
      else spans.push({ note, from: at, to });
    }
    at = to;
  }
  const length = at;
  const captionStrips = await strips(browser, across, notes.length > 0 ? notes : [{ text: "" }]);
  const labelStrips =
    takes.length > 1
      ? await strips(
          browser,
          width,
          takes.map(({ label }) => ({ text: "", tag: label ?? "" })),
        )
      : null;

  const inputs: string[] = [];
  const graph: string[] = [];
  let input = 0;
  const add = (...args: string[]) => {
    inputs.push(...args);
    return input++;
  };
  takes.forEach(({ take }, i) => {
    writeFileSync(join(work, `frames-${i}.txt`), frameList(take, i, segments));
    add("-f", "concat", "-safe", "0", "-i", `frames-${i}.txt`);
  });
  const labels = takes.map((_, i) => {
    if (!labelStrips) return -1;
    writeFileSync(join(work, `label-${i}.png`), labelStrips.images[i] as Buffer);
    return add("-i", `label-${i}.png`);
  });
  const strip = notes.map((_, i) => {
    writeFileSync(join(work, `note-${i}.png`), captionStrips.images[i] as Buffer);
    return add("-i", `note-${i}.png`);
  });

  takes.forEach((_, i) => {
    const part = parts[i] as (typeof parts)[number];
    const steps = [
      `crop=${part.width}:${part.height}:${part.x}:${part.y}`,
      `pad=${width}:${height}:0:0:color=black`,
      "scale=iw*2:ih*2:flags=neighbor",
      `fps=${FPS}`,
    ];
    if (labelStrips) {
      const tall = labelStrips.height * 2;
      graph.push(
        `[${i}:v]${steps.join(",")},pad=iw:ih+${tall}:0:${tall}:color=${PAPER}[bare${i}]`,
        `[bare${i}][${labels[i]}:v]overlay=0:0:format=rgb[pane${i}]`,
      );
    } else {
      graph.push(`[${i}:v]${steps.join(",")}[pane${i}]`);
    }
  });
  if (takes.length > 1) {
    graph.push(
      `${takes.map((_, i) => `[pane${i}]`).join("")}${beside ? "hstack" : "vstack"}=inputs=${takes.length}[panes]`,
    );
  }
  const tall = captionStrips.height * 2;
  graph.push(
    `[${takes.length > 1 ? "panes" : "pane0"}]pad=iw:ih+${tall}:0:${tall}:color=${PAPER}[n0]`,
  );
  spans.forEach((span, i) => {
    graph.push(
      `[n${i}][${strip[span.note]}:v]overlay=0:0:format=rgb:enable='gte(t,${span.from.toFixed(4)})*lt(t,${span.to.toFixed(4)})'[n${i + 1}]`,
    );
  });
  graph.push(`[n${spans.length}]${TO_BT709}[film]`);

  await ffmpeg(
    [
      ...inputs,
      "-filter_complex",
      graph.join(";"),
      "-map",
      "[film]",
      "-t",
      length.toFixed(4),
      ...TAGS,
      "-c:v",
      "libx264",
      "-crf",
      "16",
      "-preset",
      "fast",
      "-tune",
      "animation",
      "-movflags",
      "+faststart",
      out,
    ],
    work,
  );

  // One still per caption, from the film itself, just before the caption changes at the game's speed.
  const checks: string[] = [];
  let ends = 0;
  const lastAt = new Map<number, number>();
  for (const segment of segments) {
    ends += Math.round(segment.length * FPS) / FPS;
    if (segment.slower === 1 && segment.caption >= 0) lastAt.set(segment.caption, ends);
  }
  for (const [caption, end] of [...lastAt].sort((a, b) => a[0] - b[0])) {
    const file = `${checksAs}-${caption + 1}.png`;
    await ffmpeg(
      [
        "-ss",
        Math.max(0, end - 0.1).toFixed(3),
        "-i",
        out,
        "-frames:v",
        "1",
        "-vf",
        FROM_BT709,
        file,
      ],
      work,
    );
    checks.push(file);
  }
  return { length, checks };
}
