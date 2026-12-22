import { describe, expect, it } from "vitest";
import { parseReport, REPORT_FORMAT, REPORT_VERSION } from "./format.ts";

const report = (version: number) => ({
  format: REPORT_FORMAT,
  version,
  kind: "bug",
  text: "",
  filedAt: "2026-12-22T18:00:00.000Z",
  build: { commit: "abc", dirty: false },
  replay: { setup: { seed: 1, rogues: ["spider"] }, commands: [] },
  client: {},
});

describe("a report file", () => {
  it("is read only in the current version", () => {
    expect(parseReport(report(REPORT_VERSION)).version).toBe(REPORT_VERSION);
    for (const version of [REPORT_VERSION - 1, REPORT_VERSION + 1])
      expect(() => parseReport(report(version))).toThrow(`version ${version}`);
  });
});
