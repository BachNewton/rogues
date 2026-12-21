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

describe("the opening hands", () => {
  it("ask the rogue on screen which cards to replace, with one button that keeps the hand while none is marked", () => {
    const { data, html } = box("opening");
    expect(data).toMatchObject({
      showing: "opening",
      kicker: ["Spider's opening hand"],
      title: "Choose cards to replace",
      stage: { kind: "glyph", glyph: "swap", big: "0" },
      summary: "Click a card to mark it, and again to unmark it.",
    });
    expect(data.why).toMatch(/^Replacements are drawn before/);
    const [replace, other] = data.buttons;
    expect(replace).toMatchObject({ kind: "replace", label: "Keep hand", primary: true });
    // The player holds Lydia too: her hand is a button away.
    expect(other).toMatchObject({ view: true, label: "is still choosing" });
    expect(buttons(html).some((b) => b.includes("is still choosing"))).toBe(true);
  });

  it("count the cards marked, on the stage and on the button that replaces them", () => {
    const { data } = box("opening-marked");
    expect(data.stage).toMatchObject({ glyph: "swap", big: "2" });
    expect(data.buttons[0]).toMatchObject({ label: "Replace: 2", primary: true });
  });

  it("turn to the next hand a player holds once one is settled", () => {
    const { data } = box("opening-other-hand");
    expect(data.kicker).toEqual(["Lydia's opening hand"]);
    expect(data.buttons.map((b) => b.label)).toEqual(["Keep hand"]);
  });

  it("say who is still choosing to a player whose hand is settled, with nothing to press", () => {
    const { data } = box("opening-waiting");
    expect(data).toMatchObject({
      showing: "opening",
      kicker: ["Opening hands"],
      title: "Waiting for Spider",
      hint: null,
    });
    expect(data.buttons).toEqual([]);
  });

  it("show a replaced hand as a step that waits for the player, with where the cards went", () => {
    const { data } = box("step-hand-replaced");
    expect(data).toMatchObject({
      showing: "step",
      kicker: ["Spider's opening hand"],
      title: "Spider replaced 2 cards",
      stage: { glyph: "swap", big: "2" },
      why: "The cards given up are somewhere in the deck's 25 cards.",
    });
    expect(data.buttons.map((b) => b.label)).toEqual(["Continue"]);
  });
});

describe("backing out of a test", () => {
  it("is Back beside Roll, to its left and never the main button, on a test the rogue chose to start", () => {
    const { data, html } = box("test-boosted");
    expect(data.buttons.map((b) => b.kind)).toEqual(["roll", "back"]);
    expect(data.buttons[1]).toMatchObject({ label: "Back", primary: false, hint: "Backspace" });
    // Drawn left to right: Back, then Roll at the box's corner.
    expect(buttons(html)[0]).toContain("Back");
    expect(buttons(html)[1]).toContain("Roll");
  });

  it("isn't offered on a test the rogue didn't choose", () => {
    expect(box("encounter-test").data.buttons.map((b) => b.kind)).toEqual(["roll"]);
  });
});
