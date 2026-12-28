/** What events came to, in as few words as it can be told. */
import type { GameEvent } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { figures } from "./figures.ts";

const example = findExample("Now", "opening");
if (!example) throw new Error("No example");
const { state } = runExample(example).scene;
const told = (events: GameEvent[], about: string | null = "spider") =>
  figures(state, events, about);

const discard = (card: number): GameEvent => ({
  type: "cardMoved",
  card,
  from: { kind: "deck", rogue: "spider" },
  to: { kind: "discard", rogue: "spider" },
});

describe("what happened, in figures", () => {
  it("names only a rogue the box doesn't already name", () => {
    const events: GameEvent[] = [
      { type: "damage", rogue: "spider", amount: 2, source: "danger" },
      { type: "damage", rogue: "lydia", amount: 1, source: "danger" },
    ];
    expect(told(events)).toEqual(["−2 health", "Lydia −1 health"]);
    expect(told(events, null)).toEqual(["Spider −2 health", "Lydia −1 health"]);
  });

  it("adds up what is of a kind, and keeps what came apart from what went", () => {
    expect(told([discard(1), discard(2), discard(3)])).toEqual(["−3 cards"]);
    expect(
      told([
        { type: "gear", rogue: "spider", amount: 2 },
        { type: "gear", rogue: "spider", amount: -1 },
      ]),
    ).toEqual(["+2 gear", "−1 gear"]);
  });

  it("counts locks", () => {
    expect(told([{ type: "locks", cell: "B1", change: -1 }])).toEqual(["−1 lock"]);
    expect(told([{ type: "locks", cell: "B1", change: 2 }])).toEqual(["+2 locks"]);
  });

  it("doesn't count a card that was played as lost", () => {
    expect(told([{ type: "played", rogue: "spider", card: 1 }, discard(1)])).toEqual([]);
  });

  it("leaves out what the map and the cards show", () => {
    expect(
      told([
        { type: "enemyMoved", enemy: 1, from: "B1", to: "B2" },
        { type: "enemyDamaged", enemy: 1, amount: 1 },
        { type: "moved", rogue: "spider", from: "B1", to: "B2" },
        { type: "alarm", level: 3 },
      ]),
    ).toEqual([]);
  });

  it("tells a death, and a blow that did nothing", () => {
    expect(told([{ type: "damagePrevented", rogue: "spider" }])).toEqual(["No damage"]);
    expect(told([{ type: "died", rogue: "spider" }])).toEqual(["Died"]);
  });
});
