/** A turn's pips: as many of each kind as the engine says the rogue has, each left, held or spent. */
import { rogueActions } from "@rogues/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { noneLeft, turnActions } from "../game/held.ts";
import { ActionPips, actionWords } from "./Party.tsx";

function acting(name: string) {
  const example = findExample("Band", name);
  if (!example) throw new Error(`No example ${name}`);
  const { state, held } = runExample(example).scene;
  const rogue = state.rogues.find((r) => r.id === state.activeRogue);
  if (!rogue) throw new Error("Nobody is acting");
  return { rogue, actions: turnActions(rogue, held) };
}

/** The pips drawn, in order: "event" before one that only an event can spend. */
const pips = (actions: ReturnType<typeof turnActions>) =>
  [
    ...renderToStaticMarkup(createElement(ActionPips, { className: "pip", actions })).matchAll(
      /<span class="pip"( data-for="event")? data-on="(\w+)">/g,
    ),
  ].map(([, event, on]) => (event ? `event ${on}` : on));

describe("a turn's pips", () => {
  it("are one per action the engine gives, with Whisper's for an event last", () => {
    const { rogue, actions } = acting("event-action");
    const { any, event } = rogueActions(rogue);
    expect(pips(actions)).toEqual([
      ...Array(any.each).fill("true"),
      ...Array(event?.each).fill("event true"),
    ]);
    expect(actionWords(actions)).toBe("4 of 4 actions left, and 1 for an event");
  });

  it("show the one for an event as held, then as spent, and the others untouched", () => {
    const held = acting("event-action-held").actions;
    expect(pips(held)).toEqual(["true", "true", "true", "true", "event held"]);
    expect(actionWords(held)).toBe("4 of 4 actions left, and 1 for an event, 1 held");
    const spent = acting("event-action-spent").actions;
    expect(pips(spent)).toEqual(["true", "true", "true", "true", "event false"]);
    expect(actionWords(spent)).toBe("4 of 4 actions left, and none for an event");
  });

  it("have none for an event for any other rogue, and are all out on nobody's turn", () => {
    const { actions } = acting("owed");
    expect(pips(actions)).toEqual(["true", "true", "true", "false"]);
    expect(pips(noneLeft(actions))).toEqual(["false", "false", "false", "false"]);
  });
});
