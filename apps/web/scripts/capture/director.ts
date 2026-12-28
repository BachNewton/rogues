/**
 * The hand that plays a capture: it moves a pointer the viewer can see, clicks,
 * drags and presses keys on the page as a player would, and says what is
 * happening in captions. A clip's `play` and a still's `--do` steps both drive
 * one of these.
 *
 * Things are named by what they are, never by where they are: a target is a
 * string such as `room:B1`, `hand:Skillful` or `button:Roll` (the kinds are in
 * `TARGETS`), resolved through the anchors the views put on things
 * (`data-motion`, `data-details`) and their roles and accessible names.
 */
import type { Locator, Page } from "playwright-core";
import type { Stage } from "./stage.ts";

/** What a step acts on: a target string, or a Playwright locator for what no kind covers. */
export type Target = string | Locator;

/** The kinds of target, for the help and for a target that isn't one. */
export const TARGETS: Record<string, string> = {
  "room:<cell>": "a room on the map, as room:B1",
  "rogue:<id>": "a rogue's token on the map, as rogue:spider",
  enemy: "an enemy's token on the map",
  "card:<name>": "a card on screen by its name, wherever it is",
  "hand:<name>": "a card in the hand on screen",
  "inplay:<name>": "a card in play",
  deck: "the deck of the rogue on screen (deck:<id> for one rogue's)",
  discard: "their discard pile",
  "button:<name>": "a button by its name: Roll, End turn, Open the log",
  "motion:<anchor>": "anything by its data-motion anchor, as motion:locks:B1",
  "details:<key>": "anything by its data-details key, as details:rogue:spider",
  "text:<text>": "anything showing this text",
  "css:<selector>": "a CSS selector, when nothing else names it",
};

const NTH = /\s+#(\d+)$/;

/** Finds a target on the page. `kind:value #2` is the second match; without a number, the first. */
export function locate(page: Page, target: Target): Locator {
  if (typeof target !== "string") return target;
  const nth = NTH.exec(target);
  const spec = nth ? target.slice(0, nth.index) : target;
  const colon = spec.indexOf(":");
  const kind = colon < 0 ? spec : spec.slice(0, colon);
  const value = colon < 0 ? "" : spec.slice(colon + 1);
  const attr = (name: string, op: string, v: string) => `[${name}${op}${JSON.stringify(v)}]`;
  const found = ((): Locator | null => {
    switch (kind) {
      case "room":
        return page.locator(attr("data-motion", "=", `room:${value}`));
      case "rogue":
        return page.locator(attr("data-motion", "=", `piece:rogue:${value}`));
      case "enemy":
        return page.locator(attr("data-motion", "^=", "piece:enemy:"));
      case "card":
        return page.locator(attr("data-details", "^=", "card:") + attr("aria-label", "=", value));
      case "hand":
      case "inplay":
        return page.locator(
          `${attr("data-motion", "^=", `${kind}:`)} ${attr("aria-label", "=", value)}`,
        );
      case "deck":
      case "discard":
        return page.locator(
          value
            ? attr("data-motion", "=", `${kind}:${value}`)
            : attr("data-motion", "^=", `${kind}:`),
        );
      case "button":
        // Rooms, cards and piles are buttons too, and have kinds of their own.
        return page.getByRole("button", { name: value }).and(page.locator(":not([data-motion])"));
      case "motion":
        return page.locator(attr("data-motion", "~=", value));
      case "details":
        return page.locator(attr("data-details", "=", value));
      case "text":
        return page.getByText(value);
      case "css":
        return page.locator(value);
      default:
        return null;
    }
  })();
  if (!found) {
    const kinds = Object.entries(TARGETS)
      .map(([k, about]) => `  ${k.padEnd(16)} ${about}`)
      .join("\n");
    throw new Error(`"${target}" isn't a target. The kinds:\n${kinds}`);
  }
  return found.filter({ visible: true }).nth(nth ? Number(nth[1]) - 1 : 0);
}

/** What a capture's play left on record, in seconds of the wall clock. */
export interface Track {
  captions: { text: string; at: number }[];
  /** When the player acted: each press, drop and key. */
  acts: number[];
  /** What was done and what the "now" box said after it, for checking a capture without watching it. */
  log: string[];
}

export interface Wait {
  /** How long to watch what the step did before the next, in milliseconds of the game's time. */
  after?: number;
}

export interface Director {
  /** The page itself, for what the director has no step for. */
  page: Page;
  /** Changes the caption from now on. */
  caption(text: string): void;
  /** Lets the viewer read or watch, for this many milliseconds of the game's time. */
  hold(ms: number): Promise<void>;
  click(target: Target, wait?: Wait): Promise<void>;
  /** Presses a thing and keeps it down for this many milliseconds of the game's time, then lets go. */
  press(target: Target, ms: number, wait?: Wait): Promise<void>;
  /** Rests the pointer on a thing, as a player does to see its details card. */
  hover(
    target: Target,
    wait?: Wait & {
      /** What the pointer coming onto it does is what the clip is about: slow motion shows it, as it does a press. */
      act?: boolean;
    },
  ): Promise<void>;
  drag(from: Target, to: Target, wait?: Wait): Promise<void>;
  /** Drags a thing over another and doesn't let go: how the place it could go looks. */
  carry(from: Target, to: Target, wait?: Wait): Promise<void>;
  /** Presses a key, named as Playwright names them: `o`, `Enter`, `Escape`, `Space`. */
  key(key: string, wait?: Wait): Promise<void>;
  /** Moves the pointer off whatever it is on, to the nearest clear spot of the map. */
  away(wait?: Wait): Promise<void>;
  /** Waits for a thing to come on screen, looking often enough to catch what stays only a moment. */
  until(target: Target): Promise<void>;
  find(target: Target): Locator;
  /** The text a thing shows, on one line. */
  read(target: Target): Promise<string>;
}

/** Draws a pointer on the page that follows the mouse, with a ring that shows each press. */
async function showPointer(page: Page): Promise<void> {
  await page.evaluate(() => {
    const arrow =
      "<svg xmlns='http://www.w3.org/2000/svg' width='22' height='26' viewBox='0 0 22 26'>" +
      "<path d='M2 1.5v19l4.8-4.3 3.4 7.8 3.2-1.4-3.4-7.6h6.6z' fill='#fff' stroke='#000' stroke-width='1.6' stroke-linejoin='round'/></svg>";
    const pointer = document.createElement("div");
    pointer.style.cssText =
      "position:fixed;z-index:2147483647;left:0;top:0;width:0;height:0;pointer-events:none;translate:-100px -100px";
    const ring = document.createElement("div");
    ring.style.cssText =
      "position:absolute;left:-17px;top:-17px;width:30px;height:30px;border-radius:50%;border:3px solid #ffd200;background:#ffd20055;opacity:0";
    const tip = document.createElement("div");
    tip.style.cssText = "position:absolute;left:-2px;top:-1.5px;width:22px;height:26px";
    tip.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(arrow)}")`;
    pointer.append(ring, tip);
    document.body.append(pointer);
    addEventListener(
      "pointermove",
      (e) => {
        pointer.style.translate = `${e.clientX}px ${e.clientY}px`;
      },
      true,
    );
    addEventListener(
      "pointerdown",
      () => {
        ring.style.transition = "none";
        ring.style.opacity = "1";
      },
      true,
    );
    addEventListener(
      "pointerup",
      () => {
        ring.style.transition = "opacity .25s";
        ring.style.opacity = "0";
      },
      true,
    );
  });
}

export interface Direction {
  director: Director;
  track: Track;
}

/**
 * A director for the stage's page. `glide` moves the pointer across the screen
 * for a film to follow; without it the pointer jumps, which is all a still needs.
 */
export async function direct(stage: Stage, { glide }: { glide: boolean }): Promise<Direction> {
  const { page, rate } = stage;
  const track: Track = { captions: [], acts: [], log: [] };
  const size = page.viewportSize() ?? { width: 1280, height: 720 };
  await showPointer(page);
  let at = { x: size.width / 2, y: size.height / 2 };
  let shown = false;

  const now = () => Date.now() / 1000;
  const wait = (ms: number) => page.waitForTimeout(ms / rate);
  const name = (target: Target) => (typeof target === "string" ? target : "a locator");

  /** What the "now" box says, for the log. */
  async function said(): Promise<string> {
    const box = page.locator(".r-now-place > .r-now").first();
    if ((await box.count()) === 0) return "";
    return (await box.innerText()).replace(/\s+/g, " ").trim().slice(0, 240);
  }
  async function note(did: string): Promise<void> {
    const says = await said();
    track.log.push(says ? `${did}  →  ${says}` : did);
  }

  /** The nearest spot of bare map to the pointer, clear of anything that answers to it. */
  function clearSpot(): Promise<{ x: number; y: number } | null> {
    return page.evaluate(({ x, y }) => {
      const busy = "button, a, input, [data-details], [data-motion], [role='menu'], .r-panel";
      const free = (px: number, py: number) => {
        const el = document.elementFromPoint(px, py);
        return el !== null && el.closest(busy) === null;
      };
      // Never in the band, where a card can move under a pointer that rests.
      const bottom = document.querySelector(".r-band")?.getBoundingClientRect().top ?? innerHeight;
      let best: { x: number; y: number; d: number } | null = null;
      for (let py = 30; py < bottom - 30; py += 20) {
        for (let px = 30; px < innerWidth - 30; px += 20) {
          const d = Math.hypot(px - x, py - y);
          if (d < 120 || (best && d >= best.d)) continue;
          const clear = [
            [0, 0],
            [-24, 0],
            [24, 0],
            [0, -24],
            [0, 24],
          ].every(([dx = 0, dy = 0]) => free(px + dx, py + dy));
          if (clear) best = { x: px, y: py, d };
        }
      }
      return best && { x: best.x, y: best.y };
    }, at);
  }

  async function moveTo(to: { x: number; y: number }): Promise<void> {
    if (!shown) {
      // The pointer starts where a player's would be resting: on a clear spot of the map.
      const rest = await clearSpot();
      if (rest) at = rest;
      await page.mouse.move(at.x, at.y);
      shown = true;
    }
    if (glide) {
      const steps = 24;
      for (let i = 1; i <= steps; i++) {
        // Eased, so it leaves and arrives as a hand does.
        const k = (1 - Math.cos((Math.PI * i) / steps)) / 2;
        await page.mouse.move(at.x + (to.x - at.x) * k, at.y + (to.y - at.y) * k);
        await wait(9);
      }
    } else {
      await page.mouse.move(to.x, to.y);
    }
    at = to;
  }

  async function centre(target: Target): Promise<{ x: number; y: number }> {
    const found = locate(page, target);
    try {
      await found.waitFor({ timeout: 6000 / rate });
    } catch {
      throw new Error(
        `Nothing on screen is ${name(target)} (after: ${track.log.at(-1) ?? "the start"})`,
      );
    }
    const box = await found.boundingBox();
    if (!box) throw new Error(`${name(target)} isn't on screen`);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    if (point.x < 0 || point.y < 0 || point.x > size.width || point.y > size.height) {
      throw new Error(`${name(target)} is off the edge of the screen: move the map first`);
    }
    return point;
  }

  async function reach(target: Target): Promise<void> {
    await moveTo(await centre(target));
    if (glide) await wait(180);
  }

  const director: Director = {
    page,
    caption(text) {
      track.captions.push({ text, at: now() });
      track.log.push(`"${text}"`);
    },
    hold: wait,
    async click(target, { after = 600 } = {}) {
      await reach(target);
      track.acts.push(now());
      await page.mouse.down();
      await page.mouse.up();
      await wait(after);
      await note(`click ${name(target)}`);
    },
    async press(target, ms, { after = 600 } = {}) {
      await reach(target);
      track.acts.push(now());
      await page.mouse.down();
      await wait(ms);
      await page.mouse.up();
      await wait(after);
      await note(`press ${name(target)} for ${ms} ms`);
    },
    async hover(target, { after = 500, act = false } = {}) {
      if (act) track.acts.push(now());
      await reach(target);
      await wait(after);
      await note(`hover ${name(target)}`);
    },
    async drag(from, to, { after = 900 } = {}) {
      await reach(from);
      await page.mouse.down();
      // A drag begins once the pointer has moved a little while pressed.
      await moveTo({ x: at.x, y: at.y - 20 });
      await moveTo(await centre(to));
      if (glide) await wait(120);
      track.acts.push(now());
      await page.mouse.up();
      await wait(after);
      await note(`drag ${name(from)} to ${name(to)}`);
    },
    async carry(from, to, { after = 500 } = {}) {
      await reach(from);
      await page.mouse.down();
      await moveTo({ x: at.x, y: at.y - 20 });
      await moveTo(await centre(to));
      await wait(after);
      await note(`carry ${name(from)} over ${name(to)}`);
    },
    async key(key, { after = 600 } = {}) {
      track.acts.push(now());
      await page.keyboard.press(key === "Space" ? " " : key);
      await wait(after);
      await note(`key ${key}`);
    },
    async away({ after = 200 } = {}) {
      const spot = await clearSpot();
      if (spot) await moveTo(spot);
      await wait(after);
    },
    async until(target) {
      const found = locate(page, target);
      for (const end = Date.now() + 10_000 / rate; !(await found.isVisible()); ) {
        if (Date.now() > end) throw new Error(`${name(target)} never came on screen`);
        await page.waitForTimeout(20);
      }
      await note(`until ${name(target)}`);
    },
    find: (target) => locate(page, target),
    async read(target) {
      return (await locate(page, target).innerText()).replace(/\s+/g, " ").trim();
    },
  };
  return { director, track };
}

/**
 * Plays steps written as text, as a still's `--do` gives them: `click room:B1`,
 * `hover card:Skillful`, `key o`, `drag hand:Shiv to discard`, `away`, `hold 800`.
 */
export async function playSteps(director: Director, steps: string[]): Promise<void> {
  for (const step of steps) {
    const [verb = "", ...words] = step.trim().split(/\s+/);
    const rest = words.join(" ");
    if (verb === "click" && rest) await director.click(rest);
    else if (verb === "hover" && rest) await director.hover(rest);
    else if (verb === "key" && rest) await director.key(rest);
    else if (verb === "away" && !rest) await director.away();
    else if (verb === "until" && rest) await director.until(rest);
    else if (verb === "hold" && Number(rest) > 0) await director.hold(Number(rest));
    else if (verb === "drag" && rest.includes(" to ")) {
      const [from = "", to = ""] = rest.split(" to ");
      await director.drag(from, to);
    } else if (verb === "carry" && rest.includes(" over ")) {
      const [from = "", to = ""] = rest.split(" over ");
      await director.carry(from, to);
    } else {
      throw new Error(
        `"${step}" isn't a step. The steps: click <target>, hover <target>, drag <target> to <target>, carry <target> over <target>, key <key>, away, hold <ms>, until <target>`,
      );
    }
  }
}
