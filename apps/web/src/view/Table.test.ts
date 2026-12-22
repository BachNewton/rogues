/** The partners' side of the "now" box, their seats and what the one the game is on is reading; and their marks on the map. */
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { roomData } from "./Room.tsx";
import { readingData, tableData } from "./Table.tsx";

function scene(component: string, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

describe("what a partner is reading", () => {
  const reading = (name: string) => {
    const s = scene("Now", name);
    return readingData(s, tableData(s));
  };

  it("is the very enemy they point at, not another of its kind in the room", () => {
    const { enemies } = scene("Now", "partner-enemy").state;
    expect(enemies.map((e) => [e.defId, e.location, e.damage])).toEqual([
      ["imperial-guard", "B1", 1],
      ["imperial-guard", "B1", 0],
    ]);
    expect(reading("partner-enemy")).toMatchObject({
      defId: "imperial-guard",
      name: "Imperial Guard",
    });
    expect(reading("partner-enemy")?.rows.at(-1)).toEqual({ label: "Health", side: "2 of 2" });
  });

  it("is a room's menu they have open: what it offers them", () => {
    const menu = reading("partner-menu");
    expect(menu).toMatchObject({ defId: null, name: "Cell Block A" });
    expect(menu?.rows.map((r) => r.label)).toContain("Attack Varick, the Prison Warden");
  });

  it("is nothing for a card in their hand", () => {
    expect(reading("partner-card")).toBeNull();
    expect(reading("partner-card-menu")).toBeNull();
  });
});

describe("a partner's side of the table", () => {
  const seats = (name: string) => tableData(scene("Now", name));

  it("is there for a partner whose move it is, and never for this player", () => {
    expect(seats("turn-not-yours").map((s) => s.who.id)).toEqual(["spider"]);
    expect(seats("turn")).toEqual([]);
    expect(seats("opening-waiting")).toEqual([]);
  });

  it("is asked by a test, not by their own turn", () => {
    expect(seats("turn-not-yours").map((s) => s.asked)).toEqual([false]);
    expect(seats("test-held-not-yours").map((s) => s.asked)).toEqual([true]);
  });

  it("lifts the back of the card they point at, and marks one whose menu is open", () => {
    const marks = (name: string) => seats(name)[0]?.hand.map((c) => [c.lifted, c.menu]);
    const rest = [false, false];
    expect(marks("partner-card")?.slice(0, 3)).toEqual([rest, [true, false], rest]);
    expect(marks("partner-card-menu")?.slice(0, 3)).toEqual([rest, [true, true], rest]);
  });
});

describe("the partners' marks on a room", () => {
  it("are one for each partner on it, strong for the one whose move it is", () => {
    const s = scene("Room", "two-watchers");
    const { watchers } = roomData(s, "B1");
    expect(watchers.map((w) => [w.who.id, w.strong])).toEqual([
      ["spider", true],
      ["zara", false],
    ]);
    expect(roomData(s, "B2").watchers).toEqual([]);
  });

  it("are on the room an enemy they point at stands in", () => {
    expect(roomData(scene("Now", "partner-enemy"), "B1").watchers).toHaveLength(1);
  });
});
