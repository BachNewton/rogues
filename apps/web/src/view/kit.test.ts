/**
 * Every control is built from the kit (`kit.tsx`), so the client has one
 * grammar for where a button sits and how it looks, and for how more about a
 * thing is shown. These fail when a file writes a button by hand, brings back a
 * header, footer or button class the kit replaced, gives anything a browser
 * tooltip, or shows a card of its own on hover.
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
  "r-strip-menu": "the game menu's button on a touch screen, which has no key for it (Round.tsx)",
  "r-pile": "the deck and the discard pile (Pile.tsx)",
  "r-pile-look": "the Look tab on the deck (Pile.tsx)",
  "r-attack-marker":
    "the marker at the map's edge pointing to an attack out of view, which shows it (AttackMarker.tsx)",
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
        // Its class is among its first attributes, and the first names what it is.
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

/**
 * Every place a file gives something a browser tooltip: a `title` on one of the
 * page's own elements (a lowercase tag: a component's `title` is a prop, such as
 * a panel's heading), a `<title>` inside an SVG, which browsers show as one too,
 * and one set from code. One that reaches an element some other way (spread from
 * an object) is caught in what the examples render (`dev/examples.test.ts`).
 */
function tooltips(code: string): string[] {
  const found: string[] = [];
  for (const match of code.matchAll(/\btitle=/g)) {
    // The tag it's in: the last "<" with a name right after it, which a comparison never has.
    const tag = [...code.slice(0, match.index).matchAll(/<([a-zA-Z][\w.]*)/g)].at(-1)?.[1] ?? "";
    if (/^[a-z]/.test(tag)) found.push(`<${tag} title=…>`);
  }
  for (const match of code.matchAll(/<title\b|\.title\s*=(?!=)|setAttribute\(\s*["']title["']/g)) {
    found.push(match[0]);
  }
  return found;
}

/** The hover cards the details card replaced: a part that names one shows a card of its own again. */
const REPLACED_HOVER = ["r-card-peek", "r-enemy-peek", "r-rogue-peek", "r-card-note", "RoguePeek"];

describe("the details card", () => {
  it("is the only thing hovering shows: nothing has a browser tooltip", () => {
    const found = [...files(".tsx"), ...files(".ts")].flatMap((file) =>
      tooltips(readFileSync(join(SRC, file), "utf8")).map((what) => `${file}: ${what}`),
    );
    expect(
      found,
      "Put it on the thing's details card (data-details, view/detailsKey.ts); a name for screen readers is an aria-label",
    ).toEqual([]);
  });

  it("knows a tooltip from a component's title", () => {
    expect(tooltips('<Panel label="Log" title="Log">')).toEqual([]);
    expect(tooltips('<span data-on={i < n} className="r-x" title={name}>')).toHaveLength(1);
    expect(tooltips("<svg><title>Gear</title></svg>")).toHaveLength(1);
    expect(tooltips("el.title = name; round.title === name")).toHaveLength(1);
  });

  it("has no part show a card of its own on hover", () => {
    const found: string[] = [];
    for (const file of [...files(".tsx"), ...files(".css"), ...files(".ts")]) {
      const code = readFileSync(join(SRC, file), "utf8");
      for (const name of REPLACED_HOVER) {
        if (new RegExp(`\\b${name}\\b`).test(code)) found.push(`${file}: ${name}`);
      }
      // A stylesheet that shows something inside a thing while it's hovered.
      if (file.endsWith(".css")) {
        for (const m of code.matchAll(/:hover\s*[>~+ ]\s*\.([\w-]+)/g)) {
          if (m[1] !== "r-pile-tip") found.push(`${file}: :hover > .${m[1]}`);
        }
      }
    }
    expect(found, "Use data-details: the one details card shows it").toEqual([]);
  });
});
