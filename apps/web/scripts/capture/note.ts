/**
 * A capture's caption: the isolation route's sticky note, drawn by the browser
 * with that route's own stylesheet (`src/dev/isolate.css`), so a still, a pair
 * and a film all carry the note a component's page does. The note goes above
 * the capture, never over it: the capture underneath is the whole window, at
 * the size the device shows it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "playwright-core";
import { ROOT } from "../git.ts";

const CSS = readFileSync(join(ROOT, "apps/web/src/dev/isolate.css"), "utf8");
if (!CSS.includes(".r-isolate-caption")) {
  throw new Error(
    "src/dev/isolate.css no longer styles .r-isolate-caption: note.ts draws captions with it",
  );
}

function asText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function note(text: string, tag = "Note"): string {
  return `<div class="r-isolate-caption"><span class="r-isolate-caption-tag">${asText(tag)}</span>${asText(text)}</div>`;
}

function page(body: string, extra = ""): string {
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style><style>
    html, body { margin: 0; background: #fff3a8; }
    .panes { display: flex; }
    .pane { flex: none; }
    .pane + .pane { border-left: 2px dashed #b39b00; }
    .pane img { display: block; }
    .pane .r-isolate-caption { border-bottom-style: solid; }
    ${extra}</style>${body}`;
}

/** One capture of a window, and what to call it when it stands beside another. */
export interface Pane {
  png: Buffer;
  width: number;
  /** "Before" or "After". */
  label?: string;
}

/**
 * A still with its caption on a note above it. Two panes are a before and an
 * after of the same screen, side by side, each under its label.
 */
export async function captioned(browser: Browser, caption: string, panes: Pane[]): Promise<Buffer> {
  const width = panes.reduce((sum, p) => sum + p.width, 0) + 2 * (panes.length - 1);
  const context = await browser.newContext({
    viewport: { width, height: 200 },
    deviceScaleFactor: 1,
  });
  try {
    const sheet = await context.newPage();
    const body =
      note(caption) +
      `<div class="panes">${panes
        .map(
          (p) =>
            `<div class="pane">${p.label ? note("", p.label) : ""}<img width="${p.width}" src="data:image/png;base64,${p.png.toString("base64")}"></div>`,
        )
        .join("")}</div>`;
    await sheet.setContent(page(body));
    await sheet.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    return await sheet.screenshot({ fullPage: true, type: "png" });
  } finally {
    await context.close();
  }
}

export interface Strip {
  text: string;
  /** The word on the note's tag: "Note", or how fast the film is playing. */
  tag?: string;
}

/**
 * Notes for a film, one image each, all the same size: `width` CSS pixels
 * wide, drawn at twice that for a film whose every pixel is doubled, in type
 * large enough to read while the film plays.
 */
export async function strips(
  browser: Browser,
  width: number,
  notes: Strip[],
): Promise<{ height: number; images: Buffer[] }> {
  const context = await browser.newContext({
    viewport: { width, height: 200 },
    deviceScaleFactor: 2,
  });
  try {
    const sheet = await context.newPage();
    const big =
      ".r-isolate-caption { box-sizing: border-box; font-size: 19px; line-height: 26px; padding: 12px 18px; } .r-isolate-caption-tag { font-size: 13px; }";
    await sheet.setContent(page(notes.map((n) => note(n.text, n.tag)).join(""), big));
    await sheet.evaluate(() => document.fonts.ready.then(() => undefined));
    // Every note as tall as the tallest, so the film under them never shifts.
    const height = await sheet.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>("body > .r-isolate-caption")];
      const tallest = Math.ceil(Math.max(...all.map((n) => n.getBoundingClientRect().height)));
      for (const n of all) n.style.height = `${tallest}px`;
      return tallest;
    });
    const all = sheet.locator("body > .r-isolate-caption");
    const images: Buffer[] = [];
    for (let i = 0; i < notes.length; i++)
      images.push(await all.nth(i).screenshot({ type: "png" }));
    return { height, images };
  } finally {
    await context.close();
  }
}
