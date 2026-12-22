/**
 * The bug report file format. A report is a JSON file a player saves from the
 * game menu and sends to the engineer: what they wrote, the build they were
 * playing, the game's replay (so it rebuilds exactly) and what the screen was
 * showing. This module is pure, so the dev loader and the `pnpm report` CLI
 * share it with the client.
 */
import { parseReplay, type Replay } from "@rogues/engine";
import type { Cursor, Device, LeftPanelName, Menu, ReportKind } from "../ui/store.ts";
import type { Bounds, Camera } from "../view/geometry.ts";

export const REPORT_FORMAT = "rogues-report";
/**
 * Earlier versions differ only in their client context, in what nothing needs:
 * 1 carried a `skin`, and 1 and 2 said only whether the log was open.
 */
export const REPORT_VERSION = 3;
const READABLE: readonly unknown[] = [1, 2, REPORT_VERSION];

export interface BuildInfo {
  /** Git commit hash, or "unknown" when the build had no git. */
  commit: string;
  /** Whether the working tree had uncommitted changes that could reach the build. */
  dirty: boolean;
}

/** What the client was showing when the game menu was opened. */
export interface ClientContext {
  device: Device;
  viewport: Bounds;
  userAgent: string;
  camera: Camera | null;
  cursor: Cursor;
  cursorVisible: boolean;
  open: {
    menu: Menu;
    prompt: { kind: string; message: string; trigger: string | null } | null;
    debug: boolean;
    /** The panel open down the left side: the log or the objectives. */
    left: LeftPanelName | null;
    gameOver: boolean;
  };
  /** The last command the game refused, if it was still on screen. */
  error: string | null;
  /** The most recent lines of the game log, newest last, as the feed shows them. */
  recent: string[];
}

export interface Report {
  format: typeof REPORT_FORMAT;
  version: typeof REPORT_VERSION;
  kind: ReportKind;
  text: string;
  /** ISO 8601 time the report was saved. */
  filedAt: string;
  build: BuildInfo;
  replay: Replay;
  client: ClientContext;
}

/** `rogues-report-YYYY-MM-DD-HHmm.json`, in local time. */
export function reportFileName(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const day = `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  return `rogues-report-${day}-${two(date.getHours())}${two(date.getMinutes())}.json`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks a parsed file is a report this code understands, and returns it typed. */
export function parseReport(value: unknown): Report {
  if (!isObject(value) || value.format !== REPORT_FORMAT) {
    throw new Error("This isn't a Rogues report file");
  }
  if (!READABLE.includes(value.version)) {
    throw new Error(`Report version ${String(value.version)} isn't supported`);
  }
  if (value.kind !== "bug" && value.kind !== "feedback") throw new Error("Unknown report kind");
  if (!isObject(value.build) || typeof value.build.commit !== "string") {
    throw new Error("The report has no build");
  }
  if (!isObject(value.client)) throw new Error("The report has no client context");
  return { ...(value as unknown as Report), replay: parseReplay(value.replay) };
}

export type BuildLabel = "same build" | "different build" | "dirty build";

export interface BuildComparison {
  label: BuildLabel;
  report: BuildInfo;
  running: BuildInfo;
  /** What the label means for the replay, or null for the same clean build. */
  detail: string | null;
}

/**
 * Compares the build a report was filed on with the code replaying it.
 * "different build": another commit, so the replay may play out differently.
 * "dirty build": the same commit, but one side had uncommitted changes.
 * "same build": the same clean commit, so the replay is exact.
 */
export function buildComparison(report: BuildInfo, running: BuildInfo): BuildComparison {
  const short = (commit: string) => commit.slice(0, 7);
  if (report.commit !== running.commit) {
    const dirty = report.dirty ? " (which also had uncommitted changes)" : "";
    return {
      label: "different build",
      report,
      running,
      detail: `Filed on ${short(report.commit)}${dirty}, replayed on ${short(running.commit)}: the game may differ from what the player saw.`,
    };
  }
  if (report.dirty || running.dirty) {
    const which =
      report.dirty && running.dirty
        ? "both builds"
        : report.dirty
          ? "the report's build"
          : "this build";
    return {
      label: "dirty build",
      report,
      running,
      detail: `Same commit ${short(running.commit)}, but ${which} had uncommitted changes: the game may differ from what the player saw.`,
    };
  }
  return { label: "same build", report, running, detail: null };
}
