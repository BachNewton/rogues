/** What can be picked up, where it can go, and what putting it there does. */
import type { Uid } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { type ComponentName, EXAMPLES, findExample, runExample } from "../dev/examples.ts";
import { rowData } from "../view/Band.tsx";
import { nowData } from "../view/Now.tsx";
import { pilesData } from "../view/Pile.tsx";
import { spotOf } from "../view/Room.tsx";
import type { Scene } from "../view/scene.ts";
import {
  aimAt,
  canTake,
  onlyTarget,
  type Source,
  stopsOf,
  type Taken,
  targetsOf,
  turnDone,
} from "./acting.ts";
import { BASIC_ACTIONS } from "./basicActions.ts";

function scene(component: ComponentName, name: string, drop = 0): Scene {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  const steps = example.steps.slice(0, example.steps.length - drop);
  return runExample({ ...example, steps }).scene;
}

function card(s: Scene, defId: string): Source {
  const rogue = s.state.rogues.find((r) => r.id === s.state.pending?.players[0]);
  const uids = [...(rogue?.hand ?? []), ...(rogue?.inPlay ?? []).map((c) => c.uid)];
  return { kind: "card", card: uids.find((u) => s.state.cards[u]?.defId === defId) as Uid };
}

const places = (s: Scene, source: Source) => targetsOf(s, source).map((t) => t.place);
const picked = (s: Scene, source: Source, how: Taken["how"] = "click"): Taken => ({
  source,
  targets: targetsOf(s, source),
  how,
  over: null,
});

describe("where a thing goes", () => {
  const s = scene("Band", "full-turn");

  it("is into play for an item, and to the discard pile for scrapping one", () => {
    expect(places(s, card(s, "lockpicks"))).toEqual([{ at: "table" }, { at: "discard" }]);
  });

  it("is what a basic action is done to: an enemy, a lock's room, the rogue's own room to sneak", () => {
    const guard = s.state.enemies[0]?.uid;
    expect(places(s, { kind: "action", rogue: "spider", action: "attack" })).toEqual([
      { at: "enemy", enemy: guard },
    ]);
    const here = s.state.rogues[0]?.location;
    expect(places(s, { kind: "action", rogue: "spider", action: "sneak" })).toEqual([
      { at: "cell", cell: here },
    ]);
    const locks = s.state.pending?.options.filter((o) => o.kind === "pickLock");
    expect(places(s, { kind: "action", rogue: "spider", action: "pickLock" })).toEqual(
      locks?.map((o) => ({ at: "cell", cell: o.cell })),
    );
  });

  it("is a room for a piece, and the hand for the deck's top card", () => {
    const moves = s.state.pending?.options.filter((o) => o.kind === "move");
    expect(moves?.length).toBeGreaterThan(0);
    expect(places(s, { kind: "rogue", rogue: "spider" })).toEqual(
      moves?.map((o) => ({ at: "cell", cell: o.cell })),
    );
    expect(places(s, { kind: "deck", rogue: "spider" })).toEqual([{ at: "hand" }]);
  });

  it("is each room or enemy a card asks which of, with that answer", () => {
    const asks = scene("Room", "choice-odds", 1);
    const targets = targetsOf(asks, card(asks, "lockpicks"));
    expect(targets.map((t) => [t.place, t.answer?.cell])).toEqual([
      [{ at: "cell", cell: "C1" }, "C1"],
      [{ at: "cell", cell: "C2" }, "C2"],
    ]);
  });

  it("is nowhere for the deck and the actions of a rogue whose turn it isn't", () => {
    expect(s.seats).toContain("lydia");
    expect(places(s, { kind: "deck", rogue: "lydia" })).toEqual([]);
    for (const action of BASIC_ACTIONS)
      expect(places(s, { kind: "action", rogue: "lydia", action })).toEqual([]);
  });

  it("is nowhere for a partner's piece, or for a card off its rogue's turn", () => {
    expect(places(s, { kind: "rogue", rogue: "lydia" })).toEqual([]);
    const theirs = s.state.rogues[1]?.hand[0] as Uid;
    expect(places(s, { kind: "card", card: theirs })).toEqual([]);
  });
});

describe("a second click", () => {
  const s = scene("Band", "full-turn");

  it("does the only thing there is to do, and never scraps or moves", () => {
    const item = picked(s, card(s, "lockpicks"));
    expect(onlyTarget(item)?.place).toEqual({ at: "table" });
    const piece = picked(s, { kind: "rogue", rogue: "spider" });
    expect(onlyTarget({ ...piece, targets: piece.targets.slice(0, 1) })).toBeNull();
  });

  it("does nothing where there are several places", () => {
    const two = scene("Room", "choice-odds", 1);
    const lock = picked(two, { kind: "action", rogue: "spider", action: "pickLock" });
    expect(lock.targets).toHaveLength(2);
    expect(onlyTarget(lock)).toBeNull();
  });
});

describe("the places a held thing can go", () => {
  it("are lit, and the one it is over more so", () => {
    const s = scene("Room", "choice-odds", 1);
    const taken = picked(s, { kind: "action", rogue: "spider", action: "pickLock" });
    const at = (t: Taken, cell: string) => aimAt(t, (p) => p.at === "cell" && p.cell === cell);
    expect([at(taken, "C1"), at(taken, "C2"), at(taken, "B1")]).toEqual(["can", "can", null]);
    const over = { ...taken, over: taken.targets[1]?.key ?? null };
    expect([at(over, "C1"), at(over, "C2")]).toEqual(["can", "over"]);
  });
});

describe("what is marked while a thing is held", () => {
  const marked = (taken: Taken) =>
    taken.targets.filter((t) => aimAt(taken, (p) => p === t.place)).map((t) => t.place.at);

  it("is the box alone for a card that answers what it asks, and no room beside it", () => {
    const s = scene("Now", "propose-rescue");
    expect(spotOf(s)).not.toBeNull();
    const plan = picked(s, card(s, "all-according-to-plan"), "drag");
    expect(marked(plan)).toEqual(["now"]);
    expect(spotOf({ ...s, ui: { ...s.ui, taken: plan } })).toBeNull();
  });

  it("is the whole map for a card aimed at nothing, dragged or held up by a click", () => {
    const s = scene("Band", "full-turn");
    for (const how of ["drag", "click"] as const)
      expect(marked(picked(s, card(s, "hidden-cache"), how))).toEqual(["map"]);
  });

  it("is the discard pile for a card that can only be scrapped", () => {
    const s = scene("Band", "scrap-over");
    const shiv = picked(s, card(s, "shiv"));
    expect(shiv.targets.map((t) => t.place.at)).toEqual(["discard"]);
    expect(marked(shiv)).toEqual(["discard"]);
    expect(onlyTarget(shiv)).toBeNull();
  });

  it("is never the discard pile for a card with another place to go, until it is over it", () => {
    const s = scene("Band", "full-turn");
    const item = picked(s, card(s, "lockpicks"), "drag");
    expect(marked(item)).toEqual(["table"]);
    expect(marked({ ...item, over: item.targets[1]?.key ?? null })).toEqual(["table", "discard"]);
  });

  it("is a place on screen: the box is up wherever a card would go to it", () => {
    let seen = 0;
    for (const example of Object.values(EXAMPLES).flat()) {
      const { scene: s } = runExample({ ...example, ui: {} });
      if (s.step) continue;
      const uids = s.state.rogues
        .filter((r) => s.seats.includes(r.id))
        .flatMap((r) => [...r.hand, ...r.inPlay.map((c) => c.uid)]);
      const toBox = uids.some((uid) =>
        places(s, { kind: "card", card: uid }).some((p) => p.at === "now"),
      );
      if (!toBox) continue;
      seen++;
      expect(nowData(s), example.name).not.toBeNull();
    }
    expect(seen).toBeGreaterThan(10);
  });
});

describe("what stops a thing", () => {
  it("lets a piece that is kept be picked up, to show the rooms it can't go to", () => {
    const s = scene("Room", "chained");
    const piece: Source = { kind: "rogue", rogue: "lydia" };
    expect(targetsOf(s, piece)).toEqual([]);
    expect(stopsOf(s, piece).length).toBeGreaterThan(0);
    expect(canTake(s, piece)).toBe(true);
  });
});

describe("the deck and the actions in the band", () => {
  it("are dimmed exactly while they can't be picked up", () => {
    const seen = new Set<boolean>();
    for (const example of Object.values(EXAMPLES).flat()) {
      const { scene: s } = runExample({ ...example, ui: {} });
      for (const rogue of s.state.rogues.filter((r) => r.status === "active")) {
        const deck = canTake(s, { kind: "deck", rogue: rogue.id });
        expect(pilesData(s, rogue).deck.draw !== null, example.name).toBe(deck);
        for (const { action, ready } of rowData(s, rogue).actions)
          expect(ready, example.name).toBe(canTake(s, { kind: "action", rogue: rogue.id, action }));
        seen.add(deck);
      }
    }
    expect(seen.size).toBe(2);
  });
});

describe("a turn with nothing left to lose", () => {
  it("is one with no actions left, or nothing to do with them", () => {
    const done = (name: string) => turnDone(scene("Now", name).state, "spider");
    expect(done("turn-nothing-left")).toBe(true);
    expect(done("turn-free-left")).toBe(true);
    expect(done("turn-hold")).toBe(false);
  });
});
