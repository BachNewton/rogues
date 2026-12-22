/**
 * Every control is built from the kit (`kit.tsx`), so the client has one
 * grammar for where a button sits and how it looks, and for how more about a
 * thing is shown. These fail when a file writes a button by hand, brings back a
 * header, footer or button class the kit replaced, explains a thing in the
 * game with a browser tooltip, or shows a card of its own on hover.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Box, placeDetails } from "./kit.tsx";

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

/**
 * The browser tooltips there are, by the class of the element that has one.
 * Each only names what it is on: an icon, a number, a mark, who plays a seat.
 * Anything with more to say about a thing in the game says it on its details
 * card (`data-details`, `Details.tsx`).
 */
const TOOLTIPS: Record<string, string> = {
  "r-frame-health": "a frame's health bar: its number",
  "r-frame-gear": "a frame's gear: its number",
  "r-frame-pips": "a frame's action pips: how many are left",
  "r-frame-held": "a frame's hourglass: that the rogue held their turn",
  "r-frame-done": "a frame's tick: that the rogue's turn is done",
  "r-frame-players": "a frame's count of players: their names",
  "r-frame-mark": "a status mark that is no card (hidden): its name",
  "r-plate-health": "the plate's health bar: its number",
  "r-plate-gear": "the plate's gear: its number",
  "r-plate-pips": "the plate's action pips: how many are left",
  "r-face-uses": "a card's use pips: how many are left",
  "r-face-recharge": "a card's exhausted mark: that it is, and until when",
  "r-stat": "a stat's icon on a rogue's card: its name and number",
  "r-room-watch": "another player's ring on a room: who is looking",
  "r-seat-gear": "a partner's gear: its number",
  "r-seat-pips": "a partner's action pips: how many are left",
  "r-seat-pile": "a partner's pile: its count",
  "r-seat-cards": "a partner's cards in play: whose",
  "r-seat-hand": "a partner's hand: its count",
  "r-team-health": "a rogue's health in the team picker: its number",
  "r-odds-mark": "an option's odds: the roll behind the figure",
};

/** The hover cards the details card replaced: a part that names one shows a card of its own again. */
const REPLACED_HOVER = ["r-card-peek", "r-enemy-peek", "r-rogue-peek", "r-card-note", "RoguePeek"];

describe("the details card", () => {
  it("is the only way to say more about a thing: a tooltip only names", () => {
    const found: string[] = [];
    for (const file of files(".tsx")) {
      if (file === "view/kit.tsx") continue;
      const code = readFileSync(join(SRC, file), "utf8");
      for (const match of code.matchAll(/\btitle=/g)) {
        // The element it's on: a lowercase tag is the page's own, whose title is a tooltip.
        const open = code.lastIndexOf("<", match.index);
        const tag = /^<([a-zA-Z]+)/.exec(code.slice(open))?.[1] ?? "";
        if (tag !== tag.toLowerCase()) continue;
        const name = /className="([^" ]*)/.exec(code.slice(open, match.index))?.[1] ?? "";
        if (!(name in TOOLTIPS)) found.push(`${file}: <${tag} className="${name}" title=…>`);
      }
    }
    expect(
      found,
      "Give the thing data-details (view/detailsKey.ts), or name it in TOOLTIPS",
    ).toEqual([]);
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

describe("placeDetails", () => {
  // A 1280 × 720 window: the strip's foot at 80, the "now" column from 880, the band from 545.
  const within = { x: 0, y: 80, width: 880, height: 465 };
  const card = { width: 190, height: 300 };
  const box = (left: number, top: number, w: number, h: number): Box => ({
    left,
    top,
    right: left + w,
    bottom: top + h,
  });
  const inside = (p: { left: number; top: number }) =>
    p.left >= within.x &&
    p.top >= within.y &&
    p.left + card.width <= within.x + within.width &&
    p.top + card.height <= within.y + within.height;

  it("puts a card in the band's above it, inside the free area", () => {
    const p = placeDetails(box(400, 570, 96, 130), card, within);
    expect(inside(p)).toBe(true);
    expect(p.top + card.height).toBeLessThanOrEqual(545);
    expect(p.left + card.width / 2).toBeCloseTo(448, 0);
  });

  it("puts a frame's under the strip, and the now box's card's left of the column", () => {
    const frame = placeDetails(box(560, 10, 170, 56), card, within);
    expect(frame.top).toBeGreaterThanOrEqual(80);
    const stage = placeDetails(box(893, 233, 84, 117), card, within);
    expect(stage.left + card.width).toBeLessThanOrEqual(880);
    expect(inside(stage)).toBe(true);
  });

  it("puts a room's thing beside it, and never over what the game asks to click", () => {
    const room = box(300, 200, 306, 230);
    expect(placeDetails(room, card, within).left).toBeGreaterThanOrEqual(room.right);
    const target = box(80, 230, 200, 150);
    const p = placeDetails(box(330, 570, 96, 130), card, within, [target]);
    const placed = box(p.left, p.top, card.width, card.height);
    const overlaps =
      placed.left < target.right &&
      placed.right > target.left &&
      placed.top < target.bottom &&
      placed.bottom > target.top;
    expect(overlaps).toBe(false);
    expect(inside(p)).toBe(true);
  });
});
