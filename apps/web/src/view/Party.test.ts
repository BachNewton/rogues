/** What each rogue's frame says of them, that their plate in the band says the same, and the pips of a turn. */
import { type RogueId, rogueActions } from "@rogues/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type EXAMPLES, findExample, runExample } from "../dev/examples.ts";
import { viewedRogue } from "../game/describe.ts";
import { noneLeft, turnActions } from "../game/held.ts";
import { bandData } from "./Band.tsx";
import { ActionPips, actionWords, gearWords, type PartyMember, partyData } from "./Party.tsx";
import { viewerOf } from "./scene.ts";

function scene(component: keyof typeof EXAMPLES, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${component}/${name}`);
  return runExample(example).scene;
}

/** The frames of an example, by rogue. */
function party(component: keyof typeof EXAMPLES, name: string): Record<RogueId, PartyMember> {
  const s = scene(component, name);
  const viewed = viewedRogue(s.state, viewerOf(s))?.id ?? null;
  return Object.fromEntries(partyData(s, viewed).map((m) => [m.id, m]));
}

/** The rogues a mark is on. */
const those = (members: Record<RogueId, PartyMember>, mark: (m: PartyMember) => boolean) =>
  Object.values(members)
    .filter(mark)
    .map((m) => m.id);

describe("a rogue's frame", () => {
  it("says who acts, who is next, and whose hand is on screen", () => {
    const four = party("Round", "four");
    // Lydia may still hold her turn; once she has done something in it, she is acting.
    expect(those(four, (m) => m.turn === "offered")).toEqual(["lydia"]);
    expect(those(party("Round", "held"), (m) => m.turn === "acting")).toEqual(["lydia"]);
    expect(those(four, (m) => m.upNext)).toEqual(["zara"]);
    expect(those(four, (m) => m.viewing)).toEqual(["lydia"]);
    expect(four.spider?.turn).toBe("done");
  });

  it("has their health, gear and the dangers in front of them", () => {
    const four = party("Round", "four");
    expect(four.zara?.health).toBe(2);
    expect(four.falo?.burdens.map((b) => b.name)).toEqual(["Sprained Ankle"]);
    expect(four.lydia?.burdens).toEqual([]);
  });

  it("has the gear held for what is being built up to, beside what is left", () => {
    const { spider, lydia } = party("Now", "test-held");
    expect(spider).toMatchObject({ gear: 4, heldGear: 1 });
    expect(spider && gearWords(spider)).toBe("5 gear, 1 held");
    expect(lydia?.heldGear).toBe(0);
  });

  it("says who a window asks when it isn't their turn, and no one during a turn", () => {
    expect(those(party("Round", "threat-attack"), (m) => m.asked)).toEqual(["spider"]);
    expect(those(party("Round", "start"), (m) => m.asked)).toEqual([]);
  });

  it("marks neither the acting rogue nor one settling their opening hand as asked", () => {
    // Spider rolls on his own turn: his frame is lit already.
    const test = scene("Now", "test").state;
    expect([test.pending?.kind, test.pending?.players, test.activeRogue]).toEqual([
      "test",
      ["spider"],
      "spider",
    ]);
    expect(those(party("Now", "test"), (m) => m.asked)).toEqual([]);
    expect(those(party("Round", "opening"), (m) => m.asked)).toEqual([]);
  });

  it("says who has settled their opening hand, and nothing of it afterwards", () => {
    const opening = party("Round", "opening-one-ready");
    expect([opening.spider?.opening, opening.lydia?.opening]).toEqual(["ready", "choosing"]);
    expect(party("Round", "start").spider?.opening).toBeNull();
  });

  it("says who holds the seat: this player, another, both or nobody", () => {
    const seat = ({ you, players, vacant }: PartyMember) => ({ you, players, vacant });
    const { spider, lydia } = party("Round", "seats");
    expect(spider && seat(spider)).toEqual({ you: false, players: ["Alex"], vacant: false });
    expect(lydia && seat(lydia)).toEqual({ you: true, players: [], vacant: false });
    const shared = party("Round", "shared-seat").lydia;
    expect(shared && seat(shared)).toEqual({ you: true, players: ["Sarah"], vacant: false });
    expect(those(party("Round", "open-seat"), (m) => m.vacant)).toEqual(["lydia"]);
  });

  it("doesn't tell a player alone in a room which rogues are theirs", () => {
    const example = findExample("Round", "start");
    if (!example) throw new Error("No example start");
    const alone = runExample({ ...example, online: { seats: ["spider", "lydia"], players: [] } });
    const members = partyData(alone.scene, "spider");
    expect(members.map((m) => [m.you, m.vacant])).toEqual([
      [false, false],
      [false, false],
    ]);
  });
});

describe("a rogue's plate in the band", () => {
  it("says what their frame says", () => {
    for (const name of ["plate-acting", "plate-kept", "held"]) {
      const s = scene("Band", name);
      const rogue = viewedRogue(s.state, viewerOf(s));
      const frame = partyData(s, rogue?.id ?? null).find((m) => m.id === rogue?.id);
      expect(bandData(s, rogue).plate?.who).toEqual(frame);
    }
  });

  it("is gone with a rogue who escaped, whose piles stay", () => {
    const s = scene("Round", "escaped");
    const spider = s.state.rogues.find((r) => r.id === "spider") ?? null;
    expect(bandData(s, spider)).toMatchObject({ row: null, plate: null });
    expect(bandData(s, spider).piles.deck.count).toBeGreaterThan(0);
  });
});

/** The acting rogue of an example of the band, and their actions. */
function acting(name: string) {
  const { state, held } = scene("Band", name);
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
