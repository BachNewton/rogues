/** What this player tells the room they are holding something over, and what is kept of what the others say. */
import type { RogueId } from "@rogues/engine";
import { afterEach, describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { type Source, type Taken, type Target, targetsOf } from "../ui/acting.ts";
import {
  attentionArrived,
  attentionOf,
  clearAttention,
  keepAttentionOf,
  sameAttention,
  useAttention,
} from "./attention.ts";

/** Spider's turn, an item and an injury in play. */
function turn() {
  const example = findExample("Band", "plate-acting");
  if (!example) throw new Error("No example plate-acting");
  const { scene } = runExample(example);
  const spider = scene.state.rogues[0];
  if (!spider) throw new Error("No Spider");
  return { scene, spider };
}

const { scene, spider } = turn();
const on = (taken: Taken | null) => attentionOf({ taken, shownRogue: "spider" }, scene)?.on;
const [card = -1] = spider.hand;
const picking = { kind: "action", rogue: "spider", action: "pickLock" } as const;
const [lock] = targetsOf(scene, picking);
if (!lock) throw new Error("No lock to pick");
const held = (source: Source, over: Target | null = null, how: Taken["how"] = "drag"): Taken => ({
  source,
  targets: over ? [over] : [],
  how,
  over: over?.key ?? null,
});

describe("what this player is holding something over", () => {
  it("is nothing while they have picked nothing up", () => {
    expect(attentionOf({ taken: null, shownRogue: "spider" }, scene)).toEqual({
      rogue: "spider",
      on: null,
    });
  });

  it("is said for the rogue on their screen, and only for one they hold", () => {
    expect(attentionOf({ taken: null, shownRogue: null }, scene)).toBeNull();
    const seats: RogueId[] = ["lydia"];
    expect(attentionOf({ taken: null, shownRogue: "spider" }, { seats })).toBeNull();
  });

  it("is nothing until what they picked up is over a room or an enemy", () => {
    expect(on(held(picking))).toBeNull();
    expect(on(held({ kind: "card", card }))).toBeNull();
    expect(on(held({ kind: "deck", rogue: "spider" }))).toBeNull();
    // Over the discard pile, or their own cards in play: nothing of the map.
    expect(on(held({ kind: "card", card }, { ...lock, place: { at: "discard" } }))).toBeNull();
    expect(on(held({ kind: "card", card }, { ...lock, place: { at: "table" } }))).toBeNull();
  });

  it("is the room or the enemy under it, and never what is held", () => {
    const room = { kind: "location", cell: lock.option.cell };
    expect(on(held(picking, lock))).toEqual(room);
    expect(on(held(picking, lock, "click"))).toEqual(room);
    expect(on(held({ kind: "card", card }, lock))).toEqual(room);
    const enemy = { ...lock, place: { at: "enemy", enemy: 7 } } as const;
    expect(on(held({ kind: "card", card }, enemy))).toEqual({ kind: "enemy", enemy: 7 });
  });
});

describe("what the others are holding something over", () => {
  afterEach(clearAttention);
  const others = () => useAttention.getState().others;
  const room = { kind: "location", cell: "B1" } as const;

  it("is the latest said for a rogue, by whoever holds it, until that player is on nothing", () => {
    attentionArrived("a", "spider", { kind: "location", cell: "B2" });
    attentionArrived("b", "spider", room);
    expect(others()).toEqual({ spider: { player: "b", on: room } });
    attentionArrived("a", "spider", null);
    expect(others().spider?.player).toBe("b");
    attentionArrived("b", "spider", null);
    expect(others()).toEqual({});
  });

  it("goes when the player it came from leaves the room", () => {
    attentionArrived("a", "spider", room);
    attentionArrived("b", "zara", room);
    keepAttentionOf(["b", "c"]);
    expect(Object.keys(others())).toEqual(["zara"]);
  });

  it("is sent again only when it says something else", () => {
    expect(sameAttention({ rogue: "spider", on: room }, { rogue: "spider", on: { ...room } })).toBe(
      true,
    );
    expect(sameAttention({ rogue: "spider", on: room }, { rogue: "spider", on: null })).toBe(false);
  });
});
