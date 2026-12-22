/**
 * The engine's fingerprint: one string that changes whenever the code of
 * `packages/engine/src` that ships does. A recorded game is only sure to
 * replay on the engine that recorded it, so each room carries the fingerprint
 * of the build that made it, and a build plays only the games that carry its
 * own (`src/build.ts`).
 *
 * It is worked out from the files as they are on disk, committed or not, so
 * uncommitted engine changes have a fingerprint of their own.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE = fileURLToPath(new URL("../../../packages/engine/src", import.meta.url));

/** Whether a file of the engine's source, by its path in it with forward slashes, is part of what ships. */
export function ships(path: string): boolean {
  return (
    path.endsWith(".ts") &&
    !path.endsWith(".test.ts") &&
    !path.endsWith(".d.ts") &&
    // The tests' helpers.
    path !== "testing.ts"
  );
}

/** A file's path in the engine's source, with forward slashes; null when it isn't there. */
function inEngine(file: string): string | null {
  const path = relative(ENGINE, file).replaceAll("\\", "/");
  return path.startsWith("..") || path.includes(":") ? null : path;
}

/** Whether a change to this file changes the fingerprint. */
export function changesStamp(file: string): boolean {
  const path = inEngine(file);
  return path !== null && ships(path);
}

/** The fingerprint of these files. Neither their order nor how git checked out their line endings matters. */
export function stampOf(files: readonly { path: string; text: string }[]): string {
  const hash = createHash("sha256");
  for (const { path, text } of [...files].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    hash.update(`${path}\0${text.replaceAll("\r\n", "\n")}\0`);
  }
  return hash.digest("hex").slice(0, 16);
}

/** The fingerprint of the engine as it is on disk now. */
export function engineStamp(): string {
  return stampOf(
    readdirSync(ENGINE, { recursive: true, encoding: "utf8" })
      .map((path) => path.replaceAll("\\", "/"))
      .filter(ships)
      .map((path) => ({ path, text: readFileSync(join(ENGINE, path), "utf8") })),
  );
}
