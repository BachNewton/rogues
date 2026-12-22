/** Which option the player is weighing, from where their pointer or cursor is; and what of it the other players hear. */
import type { GameState, Option } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { attentionOf } from "../net/attention.ts";
import type { Scene } from "../view/scene.ts";
import { type WeighingUi, weighedOption } from "./weighing.ts";

function scene(name: string): Scene {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

const RESTING: WeighingUi = {
  hover: null,
  over: null,
  pointing: null,
  dragging: null,
  menu: null,
  menuIndex: 0,
  cursor: { zone: "map", cell: "B1" },
  cursorVisible: false,
  viewRogue: null,
  shownRogue: "spider",
};

const at = (s: Scene, ui: Partial<WeighingUi>): Option | null =>
  weighedOption(s, { ...RESTING, pointing: "pointer", ...ui });

function card(state: GameState, defId: string): number {
  const spider = state.rogues[0];
  const uids = [...(spider?.hand ?? []), ...(spider?.inPlay ?? []).map((c) => c.uid)];
  return uids.find((uid) => state.cards[uid]?.defId === defId) ?? -1;
}

describe("the option being weighed", () => {
  it("is what a click on a card would choose, and the same with the keyboard's cursor on it", () => {
    const s = scene("propose-boost");
    const uid = card(s.state, "skillful");
    const index = s.state.rogues[0]?.hand.indexOf(uid) ?? -1;
    const pointed = at(s, { hover: { kind: "card", card: uid } });
    expect(pointed?.card).toBe(uid);
    const cursor = { cursor: { zone: "hand" as const, index }, cursorVisible: true };
    expect(at(s, { ...cursor, pointing: "cursor" })).toBe(pointed);
  });

  it("is a menu's row under the pointer or the cursor, and nothing while the menu is only open", () => {
    const s = scene("turn");
    const menu = { menu: { kind: "cell" as const, cell: "B1" } };
    expect(at(s, menu)).toBeNull();
    expect(at(s, { ...menu, over: "pickLock:B1" })?.kind).toBe("pickLock");
    expect(at(s, { ...menu, cursorVisible: true, pointing: "cursor" })).not.toBeNull();
  });

  it("is the answer on the room or the enemy pointed at, and nothing on a room during a turn", () => {
    const asked = scene("propose-enemy");
    const [guard, servitor] = asked.state.enemies;
    const hover = (e: typeof guard) =>
      e && ({ kind: "enemy", cell: "B1", defId: e.defId, enemy: e.uid } as const);
    expect(at(asked, { hover: hover(guard) ?? null })?.enemy).toBe(guard?.uid);
    expect(at(asked, { hover: hover(servitor) ?? null })?.enemy).toBe(servitor?.uid);
    expect(at(scene("turn"), { hover: { kind: "location", cell: "B1" } })).toBeNull();
  });

  it("is with whichever the player used last, the pointer or the cursor", () => {
    const s = scene("propose-boost");
    const ui = {
      hover: { kind: "card" as const, card: card(s.state, "skillful") },
      cursor: { zone: "table" as const, index: 0 },
      cursorVisible: true,
    };
    const defOf = (o: Option | null) => s.state.cards[o?.card ?? -1]?.defId;
    expect(defOf(at(s, ui))).toBe("skillful");
    expect(defOf(at(s, { ...ui, pointing: "cursor" }))).toBe("good-luck-charm");
  });

  it("is none under a pointer that hasn't moved since a result came in", () => {
    const s = scene("propose-over-result");
    expect(at(s, { over: "pickLock:B1" })).not.toBeNull();
    expect(at(s, { over: "pickLock:B1", pointing: null })).toBeNull();
  });

  it("is a dragged card's, except over the discard pile, where letting go scraps it", () => {
    const s = scene("propose-boost");
    const uid = card(s.state, "skillful");
    expect(at(s, { dragging: { uid, zones: ["play"], over: null } })?.card).toBe(uid);
    expect(at(s, { dragging: { uid, zones: ["discard"], over: "discard" } })).toBeNull();
  });
});

describe("what the other players hear", () => {
  it("is what the player is on, with the option they are weighing there", () => {
    const s = scene("turn");
    const menu = { kind: "cell" as const, cell: "B1" };
    const on = (ui: Partial<WeighingUi>) =>
      attentionOf({ ...RESTING, pointing: "pointer", ...ui }, s)?.on;
    const target = { kind: "location", cell: "B1" };
    expect(on({ menu })).toEqual({ target, how: "menu" });
    expect(on({ menu, over: "pickLock:B1" })).toEqual({
      target,
      how: "menu",
      option: "pickLock:B1",
    });
  });

  it("is an answer's button too, which is nothing on the table", () => {
    const s = scene("choice-odds");
    const on = attentionOf(
      { ...RESTING, pointing: "pointer", shownRogue: "zara", over: "choice:will" },
      s,
    )?.on;
    expect(on).toEqual({ target: { kind: "answer" }, how: "point", option: "choice:will" });
  });
});
