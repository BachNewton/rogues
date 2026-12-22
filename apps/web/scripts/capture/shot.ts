/**
 * `pnpm shot`: stills of the game, one image per capture, each with its
 * caption on a note above it. Usage is in `HELP`; how it works is in
 * "Screenshots and recordings" in docs/tech-stack.md.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DebugChange } from "@rogues/engine";
import type { Browser } from "playwright-core";
import { ROOT } from "../git.ts";
import { direct, playSteps, TARGETS } from "./director.ts";
import { captioned, type Pane } from "./note.ts";
import { numbered, parseSize, readArgs, run, runFolder } from "./out.ts";
import { type DevServer, startServer } from "./server.ts";
import {
  exampleParts,
  launchBrowser,
  listExamples,
  openComponent,
  openGame,
  openStage,
  SCREEN,
  type Size,
  settle,
} from "./stage.ts";

const HELP = `pnpm shot <capture> [its options] [<capture> [its options] ...]

A capture is one image:
  Component/example         one component alone, in an example state (the isolation route)
  game:Component/example    the whole game, in the state that example's steps leave
  report:<file>             the whole game, as a saved bug report rebuilds it

Options after a capture are that capture's; before the first, they are every capture's:
  --caption "text"          what the image shows, on a note above it
  --size 1280x720           the window. A component has a size of its own; the game's is 1280x720
  --do "click room:B1"      a step to play first, in order: click, hover, drag <a> to <b>, key, away, hold <ms>, until <target>
  --drop <n>                game: stop the example n steps short of its end
  --more '<json>'           game: a debug change to make after the steps, as {"op":"setAlarm","value":5}
  --query "strip=a"         more for the page's address, for what an address can pick
  --before <checkout>       also capture it in another checkout, and set the two side by side

For the whole command:
  --checkout <path>         capture another checkout instead of the one this command is in
  --out <name>              the run's folder under reports/shots (default: the time)
  --list [Component ...]    the components and their examples

A step's target names a thing by what it is:
${Object.entries(TARGETS)
  .map(([kind, about]) => `  ${kind.padEnd(18)}${about}`)
  .join("\n")}
Add " #2" for the second match.

Images go to reports/shots/<run>/, numbered in the order given; their paths are printed.`;

interface Capture {
  what: string;
  caption?: string;
  size?: Size;
  steps: string[];
  drop?: number;
  more: DebugChange[];
  before?: string;
  query?: string;
}

type Listing = Awaited<ReturnType<typeof listExamples>>;

/** One checkout to capture in: its server, and its components' sizes once asked for. */
interface Side {
  server: DevServer;
  listing?: Listing;
}

async function take(
  browser: Browser,
  side: Side,
  capture: Capture,
): Promise<{ png: Buffer; size: Size; log: string[]; redrawn: string | null }> {
  const { server } = side;
  const began = Date.now();
  const game = /^(game|report):(.+)$/.exec(capture.what);
  let size = capture.size ?? SCREEN;
  if (!game && !capture.size) {
    const [component] = exampleParts(capture.what);
    if (!side.listing) {
      const index = await openStage(browser, SCREEN);
      side.listing = await listExamples(index.page, server);
      await index.context.close();
    }
    size = side.listing[component]?.viewport ?? SCREEN;
  }
  const stage = await openStage(browser, size);
  try {
    const log: string[] = [];
    if (game) {
      const start =
        game[1] === "report"
          ? { report: game[2] ?? "" }
          : { example: game[2] ?? "", drop: capture.drop ?? 0, more: capture.more };
      log.push(...(await openGame(stage, server, start, size, capture.query)));
    } else {
      if (capture.drop || capture.more.length > 0) {
        throw new Error(`--drop and --more change a game: write game:${capture.what}`);
      }
      await openComponent(stage, server, capture.what, capture.query);
    }
    const loaded = stage.loads();
    if (capture.steps.length > 0) {
      const { director, track } = await direct(stage, { glide: false });
      await playSteps(director, capture.steps);
      log.push(...track.log);
    }
    await settle(stage);
    const png = await stage.page.screenshot({ type: "png" });
    const changed = server.changedSince(began);
    const redrawn =
      changed.length > 0 || stage.loads() !== loaded
        ? `Files changed in ${server.checkout} while it was captured (${changed.join(", ") || "the page reloaded"}), so the page was redrawn under it: this image can't be trusted. Take it again once the checkout is still.`
        : null;
    if (stage.errors.length > 0) log.push(`The page threw: ${stage.errors.join("; ")}`);
    return { png, size, log, redrawn };
  } finally {
    await stage.context.close();
  }
}

async function main(): Promise<number> {
  const captures: Capture[] = [];
  // Options before the first capture are every capture's.
  const defaults: Capture = { what: "", steps: [], more: [] };
  let out: string | undefined;
  let checkout = ROOT;
  let list = false;
  let help = false;
  for (const arg of readArgs(process.argv.slice(2), ["help", "list"])) {
    if ("word" in arg) {
      captures.push({
        ...defaults,
        what: arg.word,
        steps: [...defaults.steps],
        more: [...defaults.more],
      });
      continue;
    }
    const capture = captures.at(-1) ?? defaults;
    const { name, value } = arg;
    if (name === "caption") capture.caption = value;
    else if (name === "size") capture.size = parseSize(value);
    else if (name === "before") capture.before = value;
    else if (name === "query") capture.query = value;
    else if (name === "drop") capture.drop = Number(value);
    else if (name === "do") capture.steps.push(value);
    else if (name === "more") capture.more.push(JSON.parse(value) as DebugChange);
    else if (name === "out") out = value;
    else if (name === "checkout") checkout = value;
    else if (name === "list") list = true;
    else if (name === "help") help = true;
    else throw new Error(`Unknown option --${name}\n\n${HELP}`);
  }

  if (help || (captures.length === 0 && !list)) {
    console.log(HELP);
    return help ? 0 : 2;
  }

  const servers = new Map<string, Promise<Side>>();
  const sideFor = (checkout: string) => {
    let side = servers.get(checkout);
    if (!side) {
      side = startServer(checkout).then((server) => ({ server }));
      servers.set(checkout, side);
    }
    return side;
  };
  const browser = await launchBrowser();
  let failed = 0;
  try {
    const here = await sideFor(checkout);
    if (list) {
      const index = await openStage(browser, SCREEN);
      const listing = await listExamples(index.page, here.server);
      const only = captures.map((c) => c.what);
      for (const [component, { viewport, examples }] of Object.entries(listing)) {
        if (only.length > 0 && !only.includes(component)) continue;
        console.log(`\n${component}  (${viewport.width}x${viewport.height})`);
        for (const e of examples) console.log(`  ${component}/${e.name}  ${e.about}`);
      }
      return 0;
    }
    const folder = runFolder("shots", out);
    for (const [i, capture] of captures.entries()) {
      const name = capture.what.replace(/^(game|report):/, "$1-").replace(/\.json$/, "");
      const file = join(folder, numbered(i, name, "png"));
      try {
        const panes: Pane[] = [];
        const log: string[] = [];
        const redrawn: string[] = [];
        if (capture.before) {
          const before = await take(browser, await sideFor(capture.before), capture);
          panes.push({ png: before.png, width: before.size.width, label: "Before" });
          if (before.redrawn) redrawn.push(`Before: ${before.redrawn}`);
        }
        const after = await take(browser, here, capture);
        if (after.redrawn) redrawn.push(after.redrawn);
        panes.push({
          png: after.png,
          width: after.size.width,
          ...(capture.before ? { label: "After" } : {}),
        });
        log.push(...after.log);
        const image =
          capture.caption || panes.length > 1
            ? await captioned(browser, capture.caption ?? "", panes)
            : after.png;
        writeFileSync(file, image);
        console.log(file);
        if (redrawn.length > 0) failed++;
        for (const line of redrawn) console.log(`    NOT TO BE SHOWN AS IT IS. ${line}`);
        for (const line of log) console.log(`    ${line}`);
      } catch (e) {
        failed++;
        console.error(`${capture.what}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } finally {
    await browser.close();
    await Promise.all([...servers.values()].map((s) => s.then((side) => side.server.stop())));
  }
  return failed > 0 ? 1 : 0;
}

run(main);
