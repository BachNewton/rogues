/** What ends a turn, on the plate of the rogue whose turn it is. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type ComponentName, findExample, runExample } from "../dev/examples.ts";
import { viewedRogue } from "../game/describe.ts";
import { PlateView, plateData } from "./Plate.tsx";
import { viewerOf } from "./scene.ts";

function plate(component: ComponentName, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  const rogue = viewedRogue(scene.state, viewerOf(scene));
  if (!rogue) throw new Error("No rogue on screen");
  const data = plateData(scene, rogue);
  return { data, html: renderToStaticMarkup(createElement(PlateView, { plate: data })) };
}

/** The plate's buttons: what each says, whether it can be pressed, and whether it is lit. */
const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes = "", inside = ""]) => ({
    says: inside.replace(/<span class="r-key">.*?<\/span>/, "").replace(/<[^>]*>/g, ""),
    off: attributes.includes('aria-disabled="true"'),
    lit: attributes.includes('data-kind="primary"'),
  }));

describe("the plate", () => {
  it("marks the action and the gear held for what is being built up to", () => {
    const { html } = plate("Now", "test-held");
    expect(html).toContain("5 gear, 1 held, 4 of 4 actions left, 1 held");
    expect(html).toContain('<span class="r-held">−1</span>');
  });
});

describe("the plate's foot", () => {
  it("has each button's key on it", () => {
    const keys = [...plate("Now", "turn-hold").html.matchAll(/<span class="r-key">(.*?)</g)];
    expect(keys.map(([, key]) => key)).toEqual(["H", "Space"]);
  });

  it("has Hold beside End turn until the turn is taken", () => {
    expect(buttons(plate("Now", "turn-hold").html)).toEqual([
      { says: "Hold", off: false, lit: false },
      { says: "End turn", off: false, lit: false },
    ]);
    expect(buttons(plate("Now", "turn-last").html).map((b) => b.says)).toEqual(["End turn"]);
  });

  it("lights End turn once ending it loses nothing", () => {
    for (const spent of ["turn-nothing-left", "turn-free-left"])
      expect(buttons(plate("Now", spent).html)).toEqual([
        { says: "End turn", off: false, lit: true },
      ]);
    // An action only an event can spend is still something to lose.
    expect(plate("Now", "event-action-left").data.done).toBe(false);
  });

  it("asks to be pressed again while there is something to lose, with nothing else to press", () => {
    expect(buttons(plate("Band", "ending").html)).toEqual([
      { says: "End anyway?", off: false, lit: false },
    ]);
  });

  it("can't be pressed by a player who doesn't hold the rogue", () => {
    expect(buttons(plate("Now", "turn-hold-not-yours").html)).toEqual([
      { says: "End turn", off: true, lit: false },
    ]);
  });
});
