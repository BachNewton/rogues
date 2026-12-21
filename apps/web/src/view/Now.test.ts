import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { NowView, nowData } from "./Now.tsx";

function box(name: string) {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const data = nowData(runExample(example).scene);
  return { data, html: renderToStaticMarkup(createElement(NowView, { data })) };
}

function buttons(html: string): string[] {
  return html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
}

describe("the now box", () => {
  it("is never empty: a turn with nothing waiting says whose it is, and offers End turn", () => {
    const { data, html } = box("turn");
    expect(data).toMatchObject({
      showing: "turn",
      kicker: ["Spider's turn"],
      title: "4 actions left",
    });
    expect(buttons(html)).toHaveLength(1);
    expect(buttons(html)[0]).toContain("End turn");
    expect(buttons(html)[0]).toContain('data-primary="true"');
  });

  it("shows another player's turn with nothing to press", () => {
    const { data } = box("turn-not-yours");
    expect(data.showing).toBe("turn");
    expect(data.buttons).toEqual([]);
    expect(data.hint).toBeNull();
  });

  it("says why a test matters, in the engine's words", () => {
    const { data } = box("test");
    expect(data).toMatchObject({ showing: "test", title: "Need 8" });
    expect(data.why).toBe("A success removes a lock from Cell Block A, which has 4.");
  });
});

describe("a finished test's result", () => {
  it("has one action, Done, a plain button with the confirm key", () => {
    const { data, html } = box("success");
    expect(data.showing).toBe("result");
    expect(buttons(html)).toHaveLength(1);
    const [done] = buttons(html);
    expect(done).toContain('data-kind="done"');
    expect(done).toContain('data-primary="false"');
    expect(done).toContain("Done");
    expect(done).toContain("Enter");
    expect(done).toContain('data-focused="false"');
  });

  it("highlights Done for the keyboard, as the box's default action", () => {
    const { data } = box("result-keyboard");
    expect(data.buttons[0]).toMatchObject({ kind: "done", hint: "Enter", focused: true });
  });

  it("shows no key on Done while the cursor is on a card, which confirm acts on", () => {
    const { data } = box("result-cursor-on-card");
    expect(data.buttons[0]).toMatchObject({ kind: "done", hint: null, focused: false });
  });
});
