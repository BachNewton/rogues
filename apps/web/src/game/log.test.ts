import { getCardDef } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { logRounds } from "./log.ts";

function log(name: string) {
  const example = findExample("Log", name);
  if (!example) throw new Error(`No example ${name}`);
  const { scene } = runExample(example);
  const rounds = logRounds(scene.state);
  return {
    state: scene.state,
    rounds,
    /** A round as its headings and lines read. */
    read(title: string) {
      const round = rounds.find((r) => r.title === title);
      if (!round) throw new Error(`No ${title} in the log`);
      return round.sections.map((s) => ({
        title: s.title ?? (s.rogue ? `${s.rogue}'s turn` : null),
        lines: s.lines.map((l) =>
          l.test
            ? `${l.text} | ${l.test.sum} | ${l.test.success}`
            : l.times > 1
              ? `${l.text} ×${l.times}`
              : l.text,
        ),
      }));
    },
  };
}

describe("the log", () => {
  it("says when a move is free and when a room can't be left, and nothing when either ends", () => {
    const lines = log("for-now")
      .read("Round 1")
      .flatMap((s) => s.lines);
    const first = lines.findIndex((l) => l.startsWith("1 lock removed"));
    expect(lines.slice(first).filter((l) => !/Revealed|drew|gear/.test(l))).toEqual([
      "1 lock removed at Barlo's Cell",
      "Lydia's next move this turn costs no action",
      "Lydia moved from Empty Hall to Barlo's Cell",
      "Lydia played Lure",
      "Lure keeps Lydia and enemies in Barlo's Cell",
    ]);
  });

  it("starts with the hands dealt, then round 1: the opening hands settled and the first rogue's turn, empty until they act", () => {
    const { rounds, read } = log("start");
    expect(rounds.map((r) => r.title)).toEqual(["Setup", "Round 1"]);
    expect(read("Setup")).toEqual([
      { title: null, lines: ["Spider drew a card ×5", "Lydia drew a card ×5"] },
    ]);
    expect(read("Round 1")).toEqual([
      { title: "Opening hands", lines: ["Spider kept their hand", "Lydia kept their hand"] },
      { title: "spider's turn", lines: [] },
    ]);
  });

  it("tells a turn with who, where and each test's sum against what it needed", () => {
    const turn = log("turn").read("Round 1").at(-1);
    expect(turn?.title).toBe("spider's turn");
    expect(turn?.lines).toEqual([
      // The Good Luck Charm the example gives Spider, as the engine logged it.
      "Spider drew a card",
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
    const { rounds, read } = log("rounds");
    expect(rounds.map((r) => r.title)).toEqual(["Setup", "Round 1", "Round 2"]);
    const first = read("Round 1");
    expect(first.map((s) => s.title)).toEqual([
      "Opening hands",
      "spider's turn",
      "lydia's turn",
      "Threat phase",
    ]);
    expect(first[2]?.lines).toEqual([]);
    expect(first[3]?.lines.some((l) => l.includes("Encumbered"))).toBe(true);
    expect(read("Round 2").map((s) => s.title)).toEqual(["Refresh", "spider's turn"]);
  });

  it("says who held their turn, and begins it again when it comes back", () => {
    expect(log("held").read("Round 1").slice(1)).toEqual([
      { title: "spider's turn", lines: ["Spider held their turn"] },
      { title: "lydia's turn", lines: ["Lydia held their turn"] },
      { title: "zara's turn", lines: [] },
      { title: "spider's turn", lines: [] },
    ]);
  });

  it("says a card was discarded, unless it was played, and where an enemy appeared", () => {
    const played = log("turn").read("Round 1").at(-1)?.lines ?? [];
    expect(played.some((l) => l.includes("discarded"))).toBe(false);
    const threat = log("enemy-appears").read("Round 1").at(-1);
    expect(threat?.title).toBe("Threat phase");
    expect(threat?.lines).toContain("Imperial Guard appeared at Cell Block A");
    // Scrapping a card discards it with nothing logged before to say why.
    const example = findExample("Log", "start");
    if (!example) throw new Error("No example");
    const { game } = runExample(example);
    const scrap = game.state.pending?.options.find((o) => o.kind === "scrap");
    if (!scrap || scrap.card === undefined) throw new Error("Nothing to scrap");
    const name = getCardDef(game.state.cards[scrap.card]?.defId ?? "").name;
    game.choose(scrap.player, scrap.id);
    const lines = logRounds(game.snapshot()).flatMap((r) =>
      r.sections.flatMap((s) => s.lines.map((l) => l.text)),
    );
    expect(lines).toContain(`Spider discarded ${name}`);
  });

  it("says an objective was achieved or lost, after what settled it", () => {
    const lines = (name: string) => {
      const example = findExample("Objectives", name);
      if (!example) throw new Error("No example");
      return logRounds(runExample(example).scene.state)
        .flatMap((r) => r.sections.flatMap((s) => s.lines.map((l) => l.text)))
        .slice(-2);
    };
    expect(lines("done")).toEqual(["Spider escaped", "Objective achieved: Escape"]);
    expect(lines("lost")).toEqual([
      "Imperial Official was killed",
      "Objective lost: Value of Life",
    ]);
  });

  it("keeps every line's place in the engine's log, in order", () => {
    const { state, rounds } = log("rounds");
    const places = rounds.flatMap((r) => r.sections.flatMap((s) => s.lines.map((l) => l.index)));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(new Set(places).size).toBe(places.length);
    expect(Math.max(...places)).toBeLessThan(state.log.length);
  });
});
