/**
 * What git says about the code being built. Shared by the Vite build (which
 * stamps it into every build for bug reports), the deploy check and the
 * `pnpm report` CLI, so all three agree on what "dirty" means.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { engineStamp } from "./engineStamp.ts";

/** The repository root. */
export const ROOT = resolve(fileURLToPath(new URL("../../..", import.meta.url)));

/** Runs git in the repository root; null if git fails or isn't installed. */
export function git(...args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd();
  } catch {
    return null;
  }
}

/**
 * Uncommitted changes that could reach a build, one `git status --porcelain`
 * line each. Docs, the designer's folder, reports and Markdown don't count.
 * Null when git can't tell.
 */
export function uncommittedChanges(): string[] | null {
  const status = git(
    "status",
    "--porcelain",
    "--",
    ".",
    ":(exclude)docs",
    ":(exclude)design",
    ":(exclude)reports",
    ":(exclude,glob)**/*.md",
  );
  if (status === null) return null;
  return status === "" ? [] : status.split("\n");
}

/** What a build carries about the code it came from. */
export interface BuildInfo {
  /** The full commit hash. */
  commit: string;
  /** Whether there were uncommitted changes that reach the build. */
  dirty: boolean;
  /** The build number: how many commits lead up to this one, so later builds are higher. */
  number: number;
  /** The commit's date, as YYYY-MM-DD. */
  date: string;
  /** The fingerprint of the rules engine in the build (`engineStamp.ts`). */
  engine: string;
}

/** The commit the code comes from, its build number and date, whether it has uncommitted changes, and its engine. */
export function buildInfo(): BuildInfo {
  const commit = git("rev-parse", "HEAD") ?? "unknown";
  const changes = uncommittedChanges();
  return {
    commit,
    dirty: changes === null || changes.length > 0,
    number: Number(git("rev-list", "--count", "HEAD") ?? 0),
    date: git("show", "-s", "--format=%cs", "HEAD") ?? "",
    engine: engineStamp(),
  };
}
