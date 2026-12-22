/** Dev only: the bug report a game was loaded from, shown beside the rebuilt game. */
import type { LoadedReport } from "../ui/store.ts";

export function ReportBannerView({
  report,
  onDismiss,
}: {
  report: LoadedReport;
  onDismiss?: () => void;
}) {
  const dismiss = (
    <button type="button" className="r-button" onClick={() => onDismiss?.()}>
      Dismiss
    </button>
  );
  if (report.failed) {
    return (
      <aside className="r-report-banner r-panel" aria-label="Report">
        <span className="r-report-warning">{report.failed}</span>
        {dismiss}
      </aside>
    );
  }
  const build = report.build;
  return (
    <aside className="r-report-banner r-panel" aria-label="Report">
      <span className="r-menu-title">
        {report.kind === "bug" ? "Bug report" : "Feedback"} · {report.file}
      </span>
      <span className="r-muted">
        Filed {new Date(report.filedAt).toLocaleString()} · {report.context}
      </span>
      {build && (
        <span className="r-report-build" data-label={build.label}>
          {build.label}: report {build.report.commit.slice(0, 7)}
          {build.report.dirty ? " (dirty)" : ""}, running {build.running.commit.slice(0, 7)}
          {build.running.dirty ? " (dirty)" : ""}
        </span>
      )}
      {build?.detail && <span className="r-report-warning">{build.detail}</span>}
      {report.divergence && <span className="r-report-warning">{report.divergence}</span>}
      <p className="r-report-text">{report.text || "(no text)"}</p>
      {dismiss}
    </aside>
  );
}
