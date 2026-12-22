import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Clip } from "./clip.ts";
import { plan, sample, type Timeline } from "./plan.ts";

/** A take that draws a frame every 0.1s for `end` seconds. */
function take(end: number, captions: number[], acts: number[]): Timeline {
  return {
    frames: Array.from({ length: Math.round(end * 10) }, (_, i) => i / 10),
    captions: captions.map((at, i) => ({ text: `caption ${i}`, at })),
    acts,
    end,
  };
}

describe("a film's plan", () => {
  it("plays each caption's stretch once, at the game's speed", () => {
    const segments = plan([take(6, [0, 2], [3])], null);
    expect(segments.map((s) => [s.caption, s.slower, s.length])).toEqual([
      [0, 1, 2],
      [1, 1, 4],
    ]);
  });

  it("keeps what happens before the first caption, under no caption", () => {
    const segments = plan([take(6, [1], [])], null);
    expect(segments.map((s) => [s.caption, s.length])).toEqual([
      [-1, 1],
      [0, 5],
    ]);
  });

  it("replays a stretch the player acts in, slower, from just before the act", () => {
    const [intro, real, slow, ...rest] = plan([take(6, [0, 2], [3])], 4);
    expect(rest).toEqual([]);
    expect(intro?.replayed).toBe(false);
    expect(real).toMatchObject({ caption: 1, slower: 1, replayed: true, length: 4 });
    expect(slow).toMatchObject({ caption: 1, slower: 4, replayed: true });
    expect(slow?.takes[0]?.from).toBeCloseTo(2.85);
    // From 0.15s before the act to the end of the scene, four times slower.
    expect(slow?.length).toBeCloseTo((0.15 + 3) * 4);
  });

  it("ends a slow replay soon after the screen stops changing", () => {
    const still = { ...take(10, [0], [1]), frames: [0, 1, 1.5] };
    const slow = plan([still], 4).find((s) => s.slower === 4);
    expect(slow?.length).toBeCloseTo((0.15 + 0.5 + 0.4) * 4);
  });

  it("lines two takes up on the act, however long each took to reach it", () => {
    const before = take(6, [0, 1], [2]);
    const after = take(8, [0, 1.5], [3.5]);
    const [, acted] = plan([before, after], null);
    // One second before the act in both: all the faster take has.
    expect(acted?.takes).toEqual([
      { from: 1, until: 6 },
      { from: 2.5, until: 8 },
    ]);
    expect(acted?.length).toBeCloseTo(1 + 4.5);
  });

  it("refuses takes that said different things", () => {
    expect(() => plan([take(6, [0, 1], []), take(6, [0], [])], null)).toThrow(/don't match/);
  });

  it("shows each frame until the next, and holds a take that ends early", () => {
    const segments = plan([take(1, [0], [])], null);
    const shown = sample(segments, 0, [0, 0.5], 10);
    expect(shown).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
    const slow = sample([{ ...segments[0], slower: 2, length: 2 } as never], 0, [0, 0.5], 10);
    expect(slow).toHaveLength(20);
    expect(slow.filter((f) => f === 0)).toHaveLength(10);
  });
});

describe("the clips", () => {
  const names = readdirSync(join(import.meta.dirname, "clips"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => f.slice(0, -3));

  it.each(names)("%s is a clip", async (name) => {
    const { default: clip } = (await import(`./clips/${name}.ts`)) as { default: Clip };
    expect(clip.about).not.toBe("");
    expect(clip.start.example ?? clip.start.report).toBeTruthy();
    expect(typeof clip.play).toBe("function");
  });
});
