/**
 * Where captures go and how a command line is read, shared by `pnpm shot` and
 * `pnpm film`. Everything is written under the gitignored `reports/` of the
 * checkout the command runs in, in a folder per run, numbered in reading order.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../git.ts";
import type { Size } from "./stage.ts";

/** A name fit for a file: lower case, words joined by hyphens. */
export function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** `01-name.ext`, `02-name.ext`: a run's files sort in the order they were asked for. */
export function numbered(index: number, name: string, ext: string): string {
  return `${String(index + 1).padStart(2, "0")}-${slug(name)}.${ext}`;
}

/** Makes this run's folder: `reports/<kind>/<name>`, named by the time unless the command names it. */
export function runFolder(kind: "shots" | "film", name: string | undefined): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  const folder = join(ROOT, "reports", kind, name ? slug(name) : stamp);
  mkdirSync(folder, { recursive: true });
  return folder;
}

/** `1280x720` as a size. */
export function parseSize(text: string): Size {
  const match = /^(\d+)[x×](\d+)$/.exec(text);
  if (!match) throw new Error(`"${text}" isn't a size: write it as 1280x720`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

/** One thing on a command line: a word, or an option and its value ("" for a flag). */
export type Arg = { word: string } | { name: string; value: string };

/** Reads a command line in order. An option is `--name value` or `--name=value`; a flag takes no value. */
export function readArgs(args: string[], flags: string[]): Arg[] {
  const read: Arg[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (!arg.startsWith("--")) {
      read.push({ word: arg });
      continue;
    }
    const [name = "", inline] = arg.slice(2).split(/=(.*)/s, 2);
    let value = inline ?? "";
    if (inline === undefined && !flags.includes(name)) {
      const next = args[++i];
      if (next === undefined) throw new Error(`--${name} needs a value`);
      value = next;
    }
    read.push({ name, value });
  }
  return read;
}

/** Runs a command's `main`, printing a failure as one plain message. */
export function run(main: () => Promise<number>): void {
  main().then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exit(1);
    },
  );
}
