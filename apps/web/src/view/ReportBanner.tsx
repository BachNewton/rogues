/** Dev only: the bug report a game was loaded from, shown beside the rebuilt game. */
import type { LoadedReport } from "../ui/store.ts";
import { Button, Panel } from "./kit.tsx";

export function ReportBannerView({
  report,
  onDismiss,
}: {
  report: LoadedReport;
  onDismiss?: () => void;
}) {
  const build = report.build;
  return (
    <Panel
      as="aside"
      className="r-report-banner"
      label="Report"
      title={
        report.failed
          ? undefined
          : `${report.kind === "bug" ? "Bug report" : "Feedback"} · ${report.file}`
      }
      actions={<Button onPress={onDismiss}>Dismiss</Button>}
    >
      <div className="r-notice-lines">
        {report.failed ? (
          <p className="r-report-warning">{report.failed}</p>
        ) : (
          <>
            <p className="r-muted">
              Filed {new Date(report.filedAt).toLocaleString()} · {report.context}
            </p>
            {build && (
              <p className="r-report-build" data-label={build.label}>
                {build.label}: report {build.report.commit.slice(0, 7)}
                {build.report.dirty ? " (dirty)" : ""}, running {build.running.commit.slice(0, 7)}
                {build.running.dirty ? " (dirty)" : ""}
              </p>
            )}
            {build?.detail && <p className="r-report-warning">{build.detail}</p>}
            {report.divergence && <p className="r-report-warning">{report.divergence}</p>}
            <p className="r-report-text">{report.text || "(no text)"}</p>
          </>
        )}
      </div>
    </Panel>
  );
}
