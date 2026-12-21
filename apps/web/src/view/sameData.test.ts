import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { roomData } from "./Room.tsx";
import { sameData } from "./sameData.ts";

describe("telling whether a view's data changed", () => {
  it("compares plain data through and through", () => {
    expect(sameData({ a: [1, { b: null }], c: "x" }, { a: [1, { b: null }], c: "x" })).toBe(true);
    expect(sameData({ a: [1, { b: null }] }, { a: [1, { b: 0 }] })).toBe(false);
    expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameData([1, 2], [1, 2, 3])).toBe(false);
    expect(sameData([], {})).toBe(false);
    expect(sameData(null, {})).toBe(false);
  });

  it("finds a room the same in two snapshots of one game, and changed once something in it changes", () => {
    const example = findExample("Room", "one-rogue");
    if (!example?.cell) throw new Error("No example");
    const { game, scene } = runExample(example);
    const again = { ...scene, state: game.snapshot() };
    expect(roomData(again, example.cell)).not.toBe(roomData(scene, example.cell));
    expect(sameData(roomData(again, example.cell), roomData(scene, example.cell))).toBe(true);
    const cursor = { ...scene, ui: { ...scene.ui, cursorVisible: true } };
    const here = {
      ...cursor,
      ui: { ...cursor.ui, cursor: { zone: "map" as const, cell: example.cell } },
    };
    expect(sameData(roomData(here, example.cell), roomData(scene, example.cell))).toBe(false);
  });
});
