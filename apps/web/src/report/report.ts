/**
 * Filing bug reports from the game menu, and (in dev) loading one back so the
 * engineer sees the game as the player did. The file format is in `format.ts`.
 */
import { toReplay } from "@rogues/engine";
import { BUILD } from "../build.ts";
import { describeEvent } from "../game/events.ts";
import { useGame } from "../game/store.ts";
import { cameraNow } from "../ui/camera.ts";
import { type ReportKind, useUi } from "../ui/store.ts";
import {
  buildComparison,
  type ClientContext,
  parseReport,
  REPORT_FORMAT,
  REPORT_VERSION,
  type Report,
  reportFileName,
} from "./format.ts";

const RECENT_LINES = 20;

/** The client's state right now. Captured as the game menu opens, before it covers anything. */
export function captureClient(): ClientContext {
  const ui = useUi.getState();
  const { state, error } = useGame.getState();
  const prompt = state.pending;
  return structuredClone({
    skin: ui.skin,
    device: ui.device,
    viewport: ui.viewport,
    userAgent: navigator.userAgent,
    camera: cameraNow(),
    cursor: ui.cursor,
    cursorVisible: ui.cursorVisible,
    open: {
      menu: ui.menu,
      prompt: prompt
        ? { kind: prompt.kind, message: prompt.message, trigger: prompt.trigger?.kind ?? null }
        : null,
      debug: ui.debugOpen,
      log: ui.logOpen,
      gameOver: state.result !== null,
    },
    error,
    recent: state.log
      .map((e) => describeEvent(state, e))
      .filter((t): t is string => t !== null)
      .slice(-RECENT_LINES),
  });
}

export function buildReport(kind: ReportKind, text: string, client: ClientContext): Report {
  return {
    format: REPORT_FORMAT,
    version: REPORT_VERSION,
    kind,
    text,
    filedAt: new Date().toISOString(),
    build: BUILD,
    replay: toReplay(useGame.getState().game),
    client,
  };
}

/** Saves the report to the player's computer as a download. Returns the file name. */
export function downloadReport(report: Report): string {
  const name = reportFileName(new Date(report.filedAt));
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

/**
 * Rebuilds the report's game here (as far as this engine agrees with it), reopens
 * the menu the player had open, and shows the report in a banner.
 */
export function loadReport(report: Report, file: string): void {
  const { divergence } = useGame.getState().loadReplay(report.replay);
  const ui = useUi.getState();
  const { client } = report;
  if (client.open.menu) ui.openMenu(client.open.menu);
  else ui.closeMenu();
  const { width, height } = client.viewport;
  ui.setLoadedReport({
    file,
    kind: report.kind,
    text: report.text,
    filedAt: report.filedAt,
    build: buildComparison(report.build, BUILD),
    divergence: divergence?.message ?? null,
    context: `Seed ${report.replay.setup.seed} · ${report.replay.commands.length} commands · ${client.device} · ${Math.round(width)}×${Math.round(height)} · skin ${client.skin}`,
  });
}

/** Dev only: loads `reports/<file>` when the page is opened with `?report=<file>`. */
export async function loadReportFromUrl(): Promise<void> {
  const param = new URLSearchParams(window.location.search).get("report");
  if (!param) return;
  const file = param.split(/[\\/]/).pop() ?? param;
  const fail = (message: string) =>
    useUi.getState().setLoadedReport({
      file,
      kind: "bug",
      text: "",
      filedAt: "",
      build: null,
      divergence: null,
      context: "",
      failed: `Couldn't load reports/${file}: ${message}`,
    });
  try {
    const response = await fetch(`/__reports/${encodeURIComponent(file)}`);
    if (!response.ok) {
      fail(await response.text());
      return;
    }
    loadReport(parseReport(await response.json()), file);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}
