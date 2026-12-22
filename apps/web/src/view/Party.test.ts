/** What each rogue's frame says of them, and that their plate in the band says the same. */
import type { RogueId } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { type EXAMPLES, findExample, runExample } from "../dev/examples.ts";
import { viewedRogue } from "../game/describe.ts";
import { bandData } from "./Band.tsx";
import { type PartyMember, partyData } from "./Party.tsx";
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

  it("has their health, gear and injuries", () => {
    const four = party("Round", "four");
    expect(four.zara?.health).toBe(2);
    expect(four.falo?.injuries.map((i) => i.name)).toEqual(["Sprained Ankle"]);
    expect(four.lydia?.injuries).toEqual([]);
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
      expect(bandData(s, rogue).row?.owner).toEqual(frame);
    }
  });

  it("is gone with a rogue who escaped, whose piles stay", () => {
    const s = scene("Round", "escaped");
    const spider = s.state.rogues.find((r) => r.id === "spider") ?? null;
    expect(bandData(s, spider).row).toBeNull();
    expect(bandData(s, spider).piles.deck.count).toBeGreaterThan(0);
  });
});
