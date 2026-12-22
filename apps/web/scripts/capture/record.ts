/**
 * Films one take of a clip: opens the game where the clip starts, plays the
 * clip's part and keeps every frame the browser draws, with the time it drew it.
 *
 * The page runs slower than life while it is filmed (its timers and its
 * animations both), so there are frames to spare: played back at the game's
 * own speed the film is smooth, and so is slow motion. The frames are lossless
 * PNGs: a film's colours are settled in `encode.ts`, from exact pixels.
 */
import { mkdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Clip } from "./clip.ts";
import { direct, locate } from "./director.ts";
import type { Timeline } from "./plan.ts";
import type { DevServer } from "./server.ts";
import { launchBrowser, openGame, openStage, SCREEN, type Size } from "./stage.ts";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Take {
  /** The folder its frames are in, as `00000.png` and up. */
  dir: string;
  timeline: Timeline;
  /** The window that was filmed. */
  size: Size;
  /** The part of it the clip keeps, if not all. */
  crop: Box | null;
  /** What was done and what the "now" box said after each step. */
  log: string[];
  /** Why there is no film to make of it, if there isn't: the clip stopped part way. */
  problem: string | null;
  /** Why its film can't be trusted, if it can't: files were saved under it, so the page was redrawn. */
  redrawn: string | null;
}

/** The name a frame is saved under. */
export function frameFile(index: number): string {
  return `${String(index).padStart(5, "0")}.png`;
}

/** Films `clip` on `server`'s checkout with the page running at `rate` of the game's speed. */
export async function record(
  server: DevServer,
  clip: Clip,
  rate: number,
  dir: string,
): Promise<Take> {
  mkdirSync(dir, { recursive: true });
  const size = clip.size ?? SCREEN;
  const browser = await launchBrowser();
  try {
    const stage = await openStage(browser, size, rate);
    const { page, cdp } = stage;
    const began = Date.now();
    const log = await openGame(stage, server, clip.start, size);
    const loaded = stage.loads();
    const { director, track } = await direct(stage, { glide: true });

    let crop: Box | null = null;
    if (clip.crop !== undefined) {
      const box = await locate(page, clip.crop).boundingBox();
      if (!box) throw new Error("The clip's crop isn't on screen when it starts");
      // Whole pixels, inside the window.
      const x = Math.max(0, Math.floor(box.x));
      const y = Math.max(0, Math.floor(box.y));
      crop = {
        x,
        y,
        width: Math.min(size.width, Math.ceil(box.x + box.width)) - x,
        height: Math.min(size.height, Math.ceil(box.y + box.height)) - y,
      };
    }

    const stamps: number[] = [];
    const writes: Promise<void>[] = [];
    cdp.on("Page.screencastFrame", (frame) => {
      writes.push(
        writeFile(join(dir, frameFile(stamps.length)), Buffer.from(frame.data, "base64")),
      );
      stamps.push(frame.metadata.timestamp ?? Date.now() / 1000);
      void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await director.hold(300);

    let problem: string | null = null;
    try {
      await clip.play(director);
    } catch (e) {
      problem = `The clip stopped: ${e instanceof Error ? e.message : String(e)}`;
      await page.screenshot({ path: join(dir, "stopped.png") }).catch(() => {});
    }
    await director.hold(400);
    const ended = Date.now() / 1000;
    await cdp.send("Page.stopScreencast");
    await Promise.all(writes);

    const changed = server.changedSince(began);
    const redrawn =
      changed.length > 0 || stage.loads() !== loaded
        ? `Files changed in ${server.checkout} while it was filmed (${changed.join(", ") || "the page reloaded"}), so the page was redrawn under it: this film can't be trusted. Film it again once the checkout is still.`
        : null;
    if (stamps.length === 0) problem ??= "The browser drew no frames";
    if (stage.errors.length > 0) track.log.push(`The page threw: ${stage.errors.join("; ")}`);

    const first = stamps[0] ?? ended;
    const time = (wall: number) => Math.max(0, (wall - first) * rate);
    return {
      dir,
      timeline: {
        frames: stamps.map(time),
        captions: track.captions.map((c) => ({ text: c.text, at: time(c.at) })),
        acts: track.acts.map(time),
        end: time(ended),
      },
      size,
      crop,
      log: [...log, ...track.log],
      problem,
      redrawn,
    };
  } finally {
    await browser.close();
  }
}
