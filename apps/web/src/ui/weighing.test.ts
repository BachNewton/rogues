/** Which option the player is weighing, from where their pointer or cursor is; and what of it the other players hear. */
import type { GameState, Option } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { attentionOf } from "../net/attention.ts";
import type { Scene } from "../view/scene.ts";
import { type Taken, targetsOf } from "./acting.ts";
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
  taken: null,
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

  it("is a room's own action under the pointer", () => {
    const s = scene("turn");
    const own = s.state.pending?.options.find((o) => o.kind === "locationAction");
    expect(own).toBeDefined();
    expect(at(s, { over: own?.id ?? null })).toBe(own);
  });

  it("is the answer on the room or the enemy pointed at, and nothing on a room during a turn", () => {
    const asked = scene("propose-enemy");
    const [guard, servitor] = asked.state.enemies;
    const hover = (e: typeof guard) => e && ({ kind: "enemy", enemy: e.uid } as const);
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

  it("is what the thing held up would do where it is aimed, or in the only place it can go", () => {
    const example = findExample("Room", "choice-odds");
    if (!example) throw new Error("No example");
    // Before the card that asks which: two locked rooms in reach.
    const s = runExample({ ...example, steps: example.steps.slice(0, -1) }).scene;
    const lock = { kind: "action", rogue: "spider", action: "pickLock" } as const;
    const targets = targetsOf(s, lock);
    const taken: Taken = { source: lock, targets, how: "click", over: null };
    expect(targets.map((t) => t.place)).toEqual([
      { at: "cell", cell: "C1" },
      { at: "cell", cell: "C2" },
    ]);
    expect(at(s, { taken })).toBeNull();
    expect(at(s, { taken: { ...taken, over: targets[1]?.key ?? null } })?.cell).toBe("C2");
    expect(at(s, { taken: { ...taken, targets: targets.slice(0, 1) } })?.cell).toBe("C1");
  });

  it("is a held card's, except over the discard pile, where letting go scraps it", () => {
    const s = scene("turn");
    const uid = card(s.state, "lockpicks");
    const source = { kind: "card", card: uid } as const;
    const targets = targetsOf(s, source);
    const taken: Taken = { source, targets, how: "drag", over: null };
    expect(targets.map((t) => t.place.at)).toEqual(["table", "discard"]);
    expect(at(s, { taken })?.kind).toBe("play");
    expect(at(s, { taken: { ...taken, over: targets[1]?.key ?? null } })).toBeNull();
  });
});

describe("what the other players hear", () => {
  it("is what the player is on, with the option they are weighing there", () => {
    const s = scene("turn");
    const on = (ui: Partial<WeighingUi>) =>
      attentionOf({ ...RESTING, pointing: "pointer", ...ui }, s)?.on;
    const lock = { kind: "action", rogue: "spider", action: "pickLock" } as const;
    const [target] = targetsOf(s, lock);
    if (!target) throw new Error("No lock to pick");
    const taken: Taken = { source: lock, targets: [target], how: "drag", over: target.key };
    expect(on({ taken })).toEqual({
      target: { kind: "location", cell: "B1" },
      how: "drag",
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
