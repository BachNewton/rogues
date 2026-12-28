/**
 * `pnpm film`: short films of the live game, one per clip in `clips/`, each
 * with captions that change as the player acts. Usage is in `HELP`; how it
 * works is in "Screenshots and recordings" in docs/tech-stack.md.
 */
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "../git.ts";
import type { Clip } from "./clip.ts";
import { encode } from "./encode.ts";
import { numbered, readArgs, run, runFolder } from "./out.ts";
import { plan } from "./plan.ts";
import { record } from "./record.ts";
import { type DevServer, startServer } from "./server.ts";
import { launchBrowser } from "./stage.ts";

const CLIPS = join(import.meta.dirname, "clips");

const HELP = `pnpm film <clip> [<clip> ...] [options]
pnpm film                   lists the clips

A clip is a file in apps/web/scripts/capture/clips/: where the game starts, and what a player then does.

  --all                     every clip
  --slow[=<n>]              show each stretch in which the player acts twice: at the game's
                            speed, then n times slower (4 unless given). A clip can ask for this itself
  --checkout <path>         film another checkout instead of the one this command is in
  --before <checkout>       film the clip in another checkout too, and show the two together,
                            each moment lined up, as before and after
  --crop <target>           keep only the part of the window a thing covers, as --crop motion:hand:spider
  --out <name>              the run's folder under reports/film (default: the time)
  --keep                    keep every frame, in the run's work folder

Films go to reports/film/<run>/, numbered in the order given, with one still per caption in
checks/ for checking a film without playing it. Their paths are printed.`;

/** How fast the page runs while it is filmed, when nothing asks for slow motion. */
const RATE = 0.5;
/**
 * How much slower than its slow motion the page runs when a film has some: the
 * browser hands over 30 to 50 frames a second, and slow motion is for judging
 * how something moves, so it needs a new one in every frame of the film.
 */
const SPARE = 2;
/** How many clips are filmed at once. */
const AT_ONCE = 3;

function clipNames(): string[] {
  return readdirSync(CLIPS)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => f.slice(0, -3))
    .sort();
}

async function loadClip(name: string): Promise<Clip> {
  if (!clipNames().includes(name)) {
    throw new Error(`No clip "${name}". The clips: ${clipNames().join(", ")}`);
  }
  const module = (await import(pathToFileURL(join(CLIPS, `${name}.ts`)).href)) as {
    default?: Clip;
  };
  if (!module.default) throw new Error(`clips/${name}.ts has no default export`);
  return module.default;
}

async function main(): Promise<number> {
  const names: string[] = [];
  let slow: number | null = null;
  let before: string | undefined;
  let checkout = ROOT;
  let out: string | undefined;
  let crop: string | undefined;
  let keep = false;
  let all = false;
  let help = false;
  for (const arg of readArgs(process.argv.slice(2), ["all", "keep", "help", "slow"])) {
    if ("word" in arg) names.push(arg.word);
    else if (arg.name === "slow") slow = arg.value ? Number(arg.value) : 4;
    else if (arg.name === "before") before = arg.value;
    else if (arg.name === "checkout") checkout = arg.value;
    else if (arg.name === "out") out = arg.value;
    else if (arg.name === "crop") crop = arg.value;
    else if (arg.name === "keep") keep = true;
    else if (arg.name === "all") all = true;
    else if (arg.name === "help") help = true;
    else throw new Error(`Unknown option --${arg.name}\n\n${HELP}`);
  }
  if (slow !== null && !(slow > 1))
    throw new Error("--slow takes how many times slower, as --slow=4");
  if (all) names.push(...clipNames().filter((n) => !names.includes(n)));
  if (help) {
    console.log(HELP);
    return 0;
  }
  if (names.length === 0) {
    console.log("The clips (pnpm film <clip>; pnpm film --help for more):\n");
    for (const name of clipNames())
      console.log(`  ${name.padEnd(12)} ${(await loadClip(name)).about}`);
    return 0;
  }
  const clips = (await Promise.all(names.map(loadClip))).map((clip) =>
    crop === undefined ? clip : { ...clip, crop },
  );

  const folder = runFolder("film", out);
  const work = join(folder, "work");
  const checks = join(folder, "checks");
  mkdirSync(checks, { recursive: true });
  const servers: DevServer[] = [];
  const browser = await launchBrowser();
  let failed = 0;
  try {
    const here = await startServer(checkout);
    servers.push(here);
    const sides: { server: DevServer; label?: string }[] = [{ server: here }];
    if (before) {
      const was = await startServer(before);
      servers.push(was);
      sides.splice(0, 1, { server: was, label: "Before" }, { server: here, label: "After" });
    }

    async function film(index: number): Promise<void> {
      const name = names[index] as string;
      const clip = clips[index] as Clip;
      const slower = slow ?? clip.slow ?? null;
      const rate = slower ? Math.min(RATE, 1 / (slower * SPARE)) : RATE;
      const scratch = join(work, name);
      const takes = await Promise.all(
        sides.map((side, i) => record(side.server, clip, rate, join(scratch, `take-${i}`))),
      );
      const said: string[] = [];
      const whose = (i: number) => (sides[i]?.label ? `${sides[i]?.label}: ` : "");
      const problems = takes.flatMap((take, i) => (take.problem ? [whose(i) + take.problem] : []));
      const redrawn = takes.flatMap((take, i) => (take.redrawn ? [whose(i) + take.redrawn] : []));
      if (problems.length === 0) {
        const file = join(folder, numbered(index, name, "mp4"));
        const made = await encode(
          browser,
          takes.map((take, i) => ({
            take,
            ...(sides[i]?.label ? { label: sides[i]?.label } : {}),
          })),
          plan(
            takes.map((t) => t.timeline),
            slower,
          ),
          file,
          scratch,
          join(checks, numbered(index, name, "png").slice(0, -4)),
        );
        said.push(`${file}  (${made.length.toFixed(1)} s)`);
        if (redrawn.length > 0) {
          failed++;
          said.push(...redrawn.map((r) => `    NOT TO BE SHOWN AS IT IS. ${r}`));
        }
        if (made.checks.length > 0) {
          said.push(`    a still per caption: ${made.checks[0]} to -${made.checks.length}.png`);
        }
        if (!keep) rmSync(scratch, { recursive: true, force: true });
      } else {
        failed++;
        said.push(`${name}: not filmed.`, ...problems.map((p) => `    ${p}`));
        said.push(`    Its frames, and the screen where it stopped, are in ${scratch}`);
      }
      const log = takes.at(-1)?.log ?? [];
      said.push(...log.map((line) => `    ${line}`));
      console.log(said.join("\n"));
    }

    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(AT_ONCE, names.length) }, async () => {
        while (next < names.length) {
          const index = next++;
          try {
            await film(index);
          } catch (e) {
            failed++;
            console.error(`${names[index]}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
      }),
    );
    if (!keep && failed === 0) rmSync(work, { recursive: true, force: true });
  } finally {
    await browser.close();
    await Promise.all(servers.map((server) => server.stop()));
  }
  return failed > 0 ? 1 : 0;
}

run(main);
