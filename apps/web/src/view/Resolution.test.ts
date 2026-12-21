import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { ResolutionView, resolutionData } from "./Resolution.tsx";

function panel(name: string) {
  const example = findExample("ResolutionPanel", name);
  if (!example) throw new Error(`No example ${name}`);
  const data = resolutionData(runExample(example).scene);
  return { data, html: renderToStaticMarkup(createElement(ResolutionView, { data })) };
}

describe("a finished test's result", () => {
  it("has one action, Done, a plain button with the confirm key", () => {
    const { data, html } = panel("success");
    expect(data?.showing).toBe("result");
    const buttons = html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('data-kind="done"');
    expect(buttons[0]).not.toContain("data-primary");
    expect(buttons[0]).toContain("Done");
    expect(buttons[0]).toContain("Enter");
    expect(buttons[0]).toContain('data-focused="false"');
  });

  it("highlights Done for the keyboard, as the panel's default action", () => {
    const { data } = panel("result-keyboard");
    expect(data?.showing === "result" && data.done).toEqual({ hint: "Enter", focused: true });
  });

  it("shows no key on Done while the cursor is on a card, which confirm acts on", () => {
    const { data } = panel("result-cursor-on-card");
    expect(data?.showing === "result" && data.done).toEqual({ hint: null, focused: false });
  });
});
