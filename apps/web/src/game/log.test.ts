import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { logRounds } from "./log.ts";

function log(name: string) {
  const example = findExample("Log", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  return { state: scene.state, rounds: logRounds(scene.state) };
}

/** A round as its headings and lines read. */
function read(round: ReturnType<typeof logRounds>[number]) {
  return round.sections.map((s) => ({
    title: s.title ?? (s.rogue ? `${s.rogue}'s turn` : null),
    lines: s.lines.map((l) => (l.test ? `${l.text} | ${l.test.sum} | ${l.test.success}` : l.text)),
  }));
}

describe("the log", () => {
  it("starts with round 1: its refresh, then the first rogue's turn, empty until they act", () => {
    const { rounds } = log("start");
    expect(rounds.map((r) => r.title)).toEqual(["Round 1"]);
    expect(read(rounds[0] as (typeof rounds)[number])).toEqual([
      { title: "Refresh", lines: ["Spider: +1 gear", "Lydia: +1 gear"] },
      { title: "spider's turn", lines: [] },
    ]);
  });

  it("tells a turn with who, where and each test's sum against what it needed", () => {
    const { rounds } = log("turn");
    const turn = read(rounds[0] as (typeof rounds)[number]).at(-1);
    expect(turn?.title).toBe("spider's turn");
    expect(turn?.lines).toEqual([
      "Spider: −1 gear",
      "Spider played Good Luck Charm",
      "Spider · Pick a lock · Cell Block A | 1 + 2 + 2 Dexterity = 5 vs 8 | false",
      "Spider used Good Luck Charm",
      "Spider · Pick a lock · Cell Block A | 5 + 4 + 2 Dexterity + 1 Good Luck Charm = 12 vs 8 | true",
      "1 lock removed at Cell Block A",
      "Spider moved from Cell Block A to Trapped Hallway",
      "Revealed Trapped Hallway",
    ]);
  });

  it("groups each round under its phases and turns, in order, and leaves out a phase where nothing happened", () => {
    const { rounds } = log("rounds");
    expect(rounds.map((r) => r.title)).toEqual(["Round 1", "Round 2"]);
    const [first, second] = rounds.map(read);
    expect(first?.map((s) => s.title)).toEqual([
      "Refresh",
      "spider's turn",
      "lydia's turn",
      "Threat phase",
    ]);
    expect(first?.[2]?.lines).toEqual([]);
    expect(first?.[3]?.lines.some((l) => l.includes("Encumbered"))).toBe(true);
    expect(second?.map((s) => s.title)).toEqual(["Refresh", "spider's turn"]);
  });

  it("keeps every line's place in the engine's log, in order", () => {
    const { state, rounds } = log("rounds");
    const places = rounds.flatMap((r) => r.sections.flatMap((s) => s.lines.map((l) => l.index)));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(new Set(places).size).toBe(places.length);
    expect(Math.max(...places)).toBeLessThan(state.log.length);
  });
});
