/**
 * What git says about the code being built. Shared by the Vite build (which
 * stamps it into every build for bug reports), the deploy check and the
 * `pnpm report` CLI, so all three agree on what "dirty" means.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
 * line each. Docs, the designer's material, reports and Markdown don't count.
 * Null when git can't tell.
 */
export function uncommittedChanges(): string[] | null {
  const status = git(
    "status",
    "--porcelain",
    "--",
    ".",
    ":(exclude)docs",
    ":(exclude)material",
    ":(exclude)reports",
    ":(exclude,glob)**/*.md",
  );
  if (status === null) return null;
  return status === "" ? [] : status.split("\n");
}

/** The commit the code comes from, and whether it has uncommitted changes. */
export function buildInfo(): { commit: string; dirty: boolean } {
  const commit = git("rev-parse", "HEAD") ?? "unknown";
  const changes = uncommittedChanges();
  return { commit, dirty: changes === null || changes.length > 0 };
}
