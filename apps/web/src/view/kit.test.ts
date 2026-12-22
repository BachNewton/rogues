/**
 * Every control is built from the kit (`kit.tsx`), so the client has one
 * grammar for where a button sits and how it looks. These fail when a file
 * writes a button by hand, or brings back a header, footer or button class the
 * kit replaced.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

/**
 * Clickable things that are not buttons in the kit's sense: each is a thing
 * the player acts on, drawn by its own component, so it is a `<button>` of its
 * own class.
 */
const OWN_BUTTONS: Record<string, string> = {
  "r-card": "a card, in hand or in play, and the rogue's own ability beside them (Band.tsx)",
  "r-room": "a room on the map (Room.tsx)",
  "r-step": "a rogue's frame in the round strip, which opens their menu (Party.tsx)",
  "r-round": "the round's number, which opens the game menu on a touch screen (Round.tsx)",
  "r-pile": "the deck and the discard pile (Pile.tsx)",
  "r-pile-look": "the Look tab on the deck (Pile.tsx)",
  "r-team-rogue": "a rogue's tile in the team picker, which adds or removes them (TeamPicker.tsx)",
};

/** Classes the kit's `Panel`, `ActionRow` and `Button` replaced: a part that names one has its own header, footer or button again. */
const REPLACED = [
  "r-system-head",
  "r-system-tools",
  "r-system-body",
  "r-system-foot",
  "r-system-scroll",
  "r-system-split",
  "r-team-foot",
  "r-team-start",
  "r-seat-foot",
  "r-viewer-head",
  "r-viewer-close",
  "r-now-buttons",
  "r-now-button",
  "r-icon-button",
  "r-log-title",
];

function files(ext: string): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(ext) && !file.includes(".test."))
    .map((file) => file.replaceAll("\\", "/"));
}

describe("the kit", () => {
  it("is the only place a button is written by hand, but for things with their own component", () => {
    const found: string[] = [];
    for (const file of files(".tsx")) {
      if (file === "view/kit.tsx") continue;
      const code = readFileSync(join(SRC, file), "utf8");
      for (const match of code.matchAll(/<button\b/g)) {
        // Its class is among its first attributes, and the first names what it is: "r-card r-ability" is a card.
        const name =
          /className="([^" ]*)/.exec(code.slice(match.index, match.index + 300))?.[1] ?? "";
        if (!(name in OWN_BUTTONS)) found.push(`${file}: <button className="${name}">`);
      }
      if (/\br-button\b/.test(code)) found.push(`${file}: the class r-button`);
    }
    expect(found, "Use Button, MenuItem or Panel from view/kit.tsx").toEqual([]);
  });

  it("has no part bring back a header, footer or button class it replaced", () => {
    const found: string[] = [];
    for (const file of [...files(".tsx"), ...files(".css"), ...files(".ts")]) {
      const code = readFileSync(join(SRC, file), "utf8");
      for (const name of REPLACED) {
        if (new RegExp(`\\b${name}\\b`).test(code)) found.push(`${file}: ${name}`);
      }
    }
    expect(found, "Use Panel, ActionRow and Button from view/kit.tsx").toEqual([]);
  });
});
