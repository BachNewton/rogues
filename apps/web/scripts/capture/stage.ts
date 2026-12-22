/**
 * The browser a capture looks through: a headless Chromium of the tool's own
 * (never the user's Chrome), showing either the whole game in a state the
 * engine built, or one component alone on the isolation route.
 *
 * The game's state always comes from the engine: a component example
 * (`src/dev/examples.ts`), optionally stopped some steps short and with debug
 * changes added, or a saved bug report. It is built in the page, by the engine
 * of the checkout being captured, and loaded the way a bug report is
 * (`/?report=`), so the game is detached and its viewer holds every rogue.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { DebugChange, Replay } from "@rogues/engine";
import {
  type Browser,
  type BrowserContext,
  type CDPSession,
  chromium,
  type Page,
} from "playwright-core";
import { git, ROOT } from "../git.ts";
import type { DevServer } from "./server.ts";

export interface Size {
  width: number;
  height: number;
}

/** The window a capture has unless it asks for another. */
export const SCREEN: Size = { width: 1280, height: 720 };

/** Where a capture's game starts. */
export interface Start {
  /** A component example, as `Component/name`: the game as its steps leave it. */
  example?: string;
  /** Leaves out this many of the example's last steps, for the capture to play by hand. */
  drop?: number;
  /** Debug changes made after the example's steps, such as `{ op: "forceDice", values: [3, 3] }`. */
  more?: DebugChange[];
  /** A saved bug report instead: a path, or a file name in `reports/`. */
  report?: string;
}

export async function launchBrowser(): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (!message.includes("Executable doesn't exist")) throw e;
    throw new Error(
      "playwright-core has no headless Chromium on this machine. Install it once:\n" +
        "  pnpm --filter @rogues/web exec playwright-core install chromium-headless-shell",
    );
  }
}

/** `Component/name` as its two parts. */
export function exampleParts(example: string): [component: string, name: string] {
  const [component, name, ...rest] = example.split("/");
  if (!component || !name || rest.length > 0) {
    throw new Error(
      `"${example}" isn't an example: write it as Component/name, as /?render lists them`,
    );
  }
  return [component, name];
}

function findReport(name: string, checkout: string): string {
  if (isAbsolute(name) && existsSync(name)) return name;
  // Reports are gitignored, so a worktree has none: the repository's main checkout is tried too.
  const shared = git("rev-parse", "--path-format=absolute", "--git-common-dir");
  const bases = [
    process.env.INIT_CWD,
    process.cwd(),
    join(checkout, "reports"),
    join(ROOT, "reports"),
    shared && join(dirname(shared), "reports"),
  ];
  for (const base of bases) {
    if (!base) continue;
    const path = resolve(base, name);
    if (existsSync(path)) return path;
  }
  throw new Error(`No such report: ${name} (a path, or a file name in reports/)`);
}

/** What the page's own modules export, as far as a capture uses them. */
type Examples = typeof import("../../src/dev/examples.ts");
type ReportFormat = typeof import("../../src/report/format.ts");
type Components = typeof import("../../src/dev/components.tsx");

/** The isolation route's index: it loads the examples without loading the game. */
async function openIndex(page: Page, server: DevServer): Promise<void> {
  await page.goto(`${server.base}/?render`);
}

/** Every component's examples and the window size it reads well at, from the checkout itself. */
export async function listExamples(
  page: Page,
  server: DevServer,
): Promise<Record<string, { viewport: Size; examples: { name: string; about: string }[] }>> {
  await openIndex(page, server);
  return page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { EXAMPLES } = (await load("/src/dev/examples.ts")) as Examples;
    const { COMPONENTS } = (await load("/src/dev/components.tsx")) as Components;
    return Object.fromEntries(
      (Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[]).map((name) => [
        name,
        {
          viewport: COMPONENTS[name].viewport,
          examples: EXAMPLES[name].map((e) => ({ name: e.name, about: e.about })),
        },
      ]),
    );
  });
}

/** The report file the game loads: a saved one as it is, or one made around a replay the engine built. */
async function reportFor(
  page: Page,
  server: DevServer,
  start: Start,
  size: Size,
): Promise<unknown> {
  if (start.report) {
    if (start.example) throw new Error("A start is an example or a report, not both");
    return JSON.parse(readFileSync(findReport(start.report, server.checkout), "utf8"));
  }
  if (!start.example) throw new Error("A start needs an example or a report");
  const [component, name] = exampleParts(start.example);
  await openIndex(page, server);
  const built = await page.evaluate(
    async ({ component, name, drop, more }) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { findExample, runExample } = (await load("/src/dev/examples.ts")) as Examples;
      // The checkout being captured says which version of a report it reads.
      const { REPORT_VERSION: version } = (await load("/src/report/format.ts")) as ReportFormat;
      const base = findExample(component, name);
      if (!base) return { problem: `No example "${name}" for "${component}"` };
      if (drop > base.steps.length) {
        return {
          problem: `${component}/${name} has ${base.steps.length} steps: it can't drop ${drop}`,
        };
      }
      const steps = [
        ...base.steps.slice(0, base.steps.length - drop),
        ...more.map((change) => () => ({ type: "debug" as const, change })),
      ];
      // A step of the rules' own is the example's last command played back: the live game plays its own.
      const { step: _step, ...rest } = base;
      try {
        const { game } = runExample({ ...rest, steps });
        const ui = typeof base.ui === "function" ? base.ui(game.state) : base.ui;
        const replay: Replay = { setup: game.setup, commands: game.commands };
        // The menu the example has open comes with it, when the game is the one the example ends at.
        return {
          version,
          replay,
          menu: drop === 0 && more.length === 0 ? (ui?.menu ?? null) : null,
        };
      } catch (e) {
        return { problem: e instanceof Error ? e.message : String(e) };
      }
    },
    { component, name, drop: start.drop ?? 0, more: start.more ?? [] },
  );
  if ("problem" in built) throw new Error(built.problem);
  return {
    format: "rogues-report",
    version: built.version,
    kind: "feedback",
    text: "",
    filedAt: new Date().toISOString(),
    build: { commit: "unknown", dirty: false },
    replay: built.replay,
    client: { device: "mouse", viewport: size, open: { menu: built.menu } },
  };
}

export interface Stage {
  context: BrowserContext;
  page: Page;
  cdp: CDPSession;
  /** How fast the page's clocks run: 1, or less while filming. */
  rate: number;
  /** Errors the page threw. */
  errors: string[];
  /** How many times the page loaded: more than once since a capture began means it reloaded under it. */
  loads(): number;
}

/**
 * A page of the given size. With a `rate` under 1 its timers and animations
 * run that much slower, so a film of it has frames to spare at real speed.
 */
export async function openStage(browser: Browser, size: Size, rate = 1): Promise<Stage> {
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors: string[] = [];
  let loads = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) loads++;
  });
  if (rate !== 1) {
    await page.addInitScript((slower) => {
      const timeout = window.setTimeout;
      const interval = window.setInterval;
      window.setTimeout = ((f: TimerHandler, ms = 0, ...rest: unknown[]) =>
        timeout(f, ms * slower, ...rest)) as typeof window.setTimeout;
      window.setInterval = ((f: TimerHandler, ms = 0, ...rest: unknown[]) =>
        interval(f, ms * slower, ...rest)) as typeof window.setInterval;
    }, 1 / rate);
  }
  const cdp = await context.newCDPSession(page);
  if (rate !== 1) {
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: rate });
  }
  return { context, page, cdp, rate, errors, loads: () => loads };
}

/** Waits until nothing on the page is still moving, or `cap` milliseconds of the page's time have passed. */
export async function settle(stage: Stage, cap = 4000): Promise<void> {
  await stage.page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          .every(
            (a) =>
              a.playState !== "running" ||
              a.effect?.getComputedTiming().iterations === Number.POSITIVE_INFINITY,
          ),
      undefined,
      { timeout: cap / stage.rate },
    )
    .catch(() => {});
}

/**
 * Loads the whole game on the stage, in the state `start` names, and waits for
 * it to be still. Returns what a saved report's notice warned of (another
 * build, a replay this engine stopped agreeing with), for the capture to say.
 */
export async function openGame(
  stage: Stage,
  server: DevServer,
  start: Start,
  size: Size,
  query = "",
): Promise<string[]> {
  const { page } = stage;
  const report = await reportFor(page, server, start, size);
  await page.route("**/__reports/**", (route) => route.fulfill({ json: report }));
  await page.goto(`${server.base}/?report=capture.json${query && `&${query}`}`);
  const notice = page.locator(".r-report-banner");
  await notice.waitFor();
  const warnings = await notice.locator(".r-report-warning").allInnerTexts();
  const failed = warnings.find((w) => w.startsWith("Couldn't load"));
  if (failed) throw new Error(failed);
  await notice.getByRole("button", { name: "Dismiss" }).click();
  await page.locator('[data-motion^="room:"]').first().waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settle(stage);
  return start.report ? warnings : [];
}

/** Loads one component alone, in one of its examples. Fails with the route's own words if it can't draw it. */
export async function openComponent(
  stage: Stage,
  server: DevServer,
  example: string,
  query = "",
): Promise<void> {
  const [component, name] = exampleParts(example);
  const { page } = stage;
  const route = new URLSearchParams({ render: component, example: name });
  await page.goto(`${server.base}/?${route}${query && `&${query}`}`);
  const shown = page.locator(".r-isolate-frame, .r-isolate [role='alert']").first();
  await shown.waitFor();
  if ((await shown.getAttribute("role")) === "alert") {
    throw new Error((await shown.innerText()).split("\n")[0] ?? `Couldn't draw ${example}`);
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
