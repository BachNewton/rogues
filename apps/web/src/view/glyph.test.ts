import { allCardDefs, type WaitingFor } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { waitingGlyph } from "./Glyph.tsx";

/** Every moment a card in the content waits for, as the engine words it. */
function waits(): Record<string, WaitingFor> {
  const out: Record<string, WaitingFor> = {};
  for (const def of allCardDefs()) {
    if (def.category !== "player") continue;
    if (def.fast?.waitsFor && def.fast.trigger !== "ownTurn")
      out[def.name] = { trigger: def.fast.trigger, label: def.fast.waitsFor };
    for (const a of def.abilities ?? [])
      if (a.waitsFor && a.timing !== "action" && a.timing !== "free")
        out[`${def.name} (${a.label})`] = { trigger: a.timing, label: a.waitsFor };
  }
  return out;
}

describe("waiting glyphs", () => {
  it("tells apart the tests a card waits for", () => {
    expect(waitingGlyph({ trigger: "beforeTest", label: "an attack" })).toBe("attack");
    expect(waitingGlyph({ trigger: "beforeTest", label: "a lock pick" })).toBe("lock");
    expect(waitingGlyph({ trigger: "beforeTest", label: "any test before the roll" })).toBe("test");
    expect(waitingGlyph({ trigger: "afterRoll", label: "a failing test at your location" })).toBe(
      "test",
    );
  });

  it("shows what each card in the content waits for", () => {
    const glyphs = Object.fromEntries(
      Object.entries(waits()).map(([name, w]) => [name, waitingGlyph(w)]),
    );
    expect(glyphs).toMatchObject({
      "Brute Force": "attack",
      Finesse: "lock",
    });
  });
});
