/** What this player tells the room they are on, and what is kept of what the others say. */
import type { RogueId } from "@rogues/engine";
import { afterEach, describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { type Source, type Target, targetsOf } from "../ui/acting.ts";
import type { WeighingUi } from "../ui/weighing.ts";
import {
  attentionArrived,
  attentionOf,
  clearAttention,
  keepAttentionOf,
  sameAttention,
  useAttention,
} from "./attention.ts";

const RESTING: WeighingUi = {
  hover: null,
  over: null,
  pointing: null,
  taken: null,
  menuIndex: 0,
  cursor: { zone: "map", cell: "B1" },
  cursorVisible: false,
  viewRogue: null,
  shownRogue: "spider",
};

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
/** What they are on, less the option it would choose. */
const on = (ui: Partial<WeighingUi>) => {
  const said = attentionOf({ ...RESTING, ...ui }, scene)?.on;
  return said && { target: said.target, how: said.how };
};
const [first = -1, second = -1] = spider.hand;

describe("what this player is on", () => {
  it("is nothing while they point at nothing", () => {
    expect(attentionOf(RESTING, scene)).toEqual({ rogue: "spider", on: null });
  });

  it("is said for the rogue on their screen, and only for one they hold", () => {
    expect(attentionOf({ ...RESTING, shownRogue: null }, scene)).toBeNull();
    const seats: RogueId[] = ["lydia"];
    expect(attentionOf(RESTING, { ...scene, seats })).toBeNull();
  });

  it("is what they have picked up, before the pointer, before the cursor", () => {
    const cursor = { cursor: { zone: "hand" as const, index: 1 }, cursorVisible: true };
    expect(on(cursor)).toEqual({ target: { kind: "card", card: second }, how: "point" });
    const hover = { ...cursor, hover: { kind: "card" as const, card: first } };
    expect(on(hover)).toEqual({ target: { kind: "card", card: first }, how: "point" });
    const held = (source: Source, over: Target | null = null) => ({
      ...hover,
      taken: { source, targets: over ? [over] : [], how: "drag" as const, over: over?.key ?? null },
    });
    expect(on(held({ kind: "card", card: second }))).toEqual({
      target: { kind: "card", card: second },
      how: "drag",
    });
    // An action or a piece is nothing on the others' screens until it is aimed at something.
    const [lock] = targetsOf(scene, { kind: "action", rogue: "spider", action: "pickLock" });
    if (!lock) throw new Error("No lock to pick");
    const picking = { kind: "action", rogue: "spider", action: "pickLock" } as const;
    expect(on(held(picking))?.how).toBe("point");
    expect(on(held(picking, lock))).toEqual({
      target: { kind: "location", cell: lock.option.cell },
      how: "drag",
    });
  });

  it("is the deck while its top card is dragged, never which card that is", () => {
    const taken = {
      source: { kind: "deck", rogue: "spider" },
      targets: [],
      how: "drag",
      over: null,
    } as const;
    expect(on({ taken: { ...taken, targets: [] } })).toEqual({
      target: { kind: "pile", pile: "deck" },
      how: "drag",
    });
  });

  it("is what the cursor is on, wherever that is, and nothing while it is hidden", () => {
    const at = (cursor: WeighingUi["cursor"]) => on({ cursor, cursorVisible: true })?.target;
    expect(at({ zone: "map", cell: "B2" })).toEqual({ kind: "location", cell: "B2" });
    expect(at({ zone: "table", index: 0 })).toEqual({ kind: "card", card: spider.inPlay[0]?.uid });
    expect(at({ zone: "pile", pile: "discard" })).toEqual({ kind: "pile", pile: "discard" });
    expect(at({ zone: "hand", index: 99 })).toBeUndefined();
    expect(on({ cursor: { zone: "pile", pile: "deck" } })).toBeNull();
  });
});

describe("what the others are on", () => {
  afterEach(clearAttention);
  const others = () => useAttention.getState().others;
  const room = { target: { kind: "location", cell: "B1" }, how: "drag" } as const;

  it("is the latest said for a rogue, by whoever holds it, until that player is on nothing", () => {
    attentionArrived("a", "spider", { ...room, how: "point" });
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
