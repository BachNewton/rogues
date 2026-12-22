import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { changesStamp, engineStamp, ships, stampOf } from "./engineStamp.ts";
import { ROOT } from "./git.ts";

const files = [
  { path: "index.ts", text: "export {};\n" },
  { path: "content/rogues.ts", text: "export const ROGUES = [];\n" },
];

describe("the engine's fingerprint", () => {
  it("changes with a file's text, its name, and which files there are", () => {
    const stamps = [
      stampOf(files),
      stampOf([{ path: "index.ts", text: "export { };\n" }, ...files.slice(1)]),
      stampOf([{ path: "main.ts", text: "export {};\n" }, ...files.slice(1)]),
      stampOf(files.slice(1)),
    ];
    expect(new Set(stamps).size).toBe(stamps.length);
  });

  it("doesn't depend on the files' order or on how git checked out their line endings", () => {
    expect(stampOf([...files].reverse())).toBe(stampOf(files));
    expect(stampOf(files.map((f) => ({ ...f, text: f.text.replaceAll("\n", "\r\n") })))).toBe(
      stampOf(files),
    );
  });

  it("covers what ships, and none of its tests", () => {
    for (const path of ["index.ts", "engine/flow.ts", "content/playerCards.ts"])
      expect(ships(path), path).toBe(true);
    for (const path of [
      "engine.test.ts",
      "testing.ts",
      "globals.d.ts",
      "__snapshots__/replayBaseline.test.ts.snap",
    ])
      expect(ships(path), path).toBe(false);
  });

  it("is changed only by a file of the engine", () => {
    const at = (...path: string[]) => changesStamp(join(ROOT, ...path));
    expect(at("packages", "engine", "src", "engine", "flow.ts")).toBe(true);
    expect(at("packages", "engine", "src", "engine.test.ts")).toBe(false);
    expect(at("packages", "engine", "package.json")).toBe(false);
    expect(at("apps", "web", "src", "build.ts")).toBe(false);
  });

  it("is one short string for the engine as it stands", () => {
    expect(engineStamp()).toMatch(/^[0-9a-f]{16}$/);
    expect(engineStamp()).toBe(engineStamp());
  });
});
