import type { Command } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { commandOutcome, matchesLog, sameCommand } from "./sync.ts";

const pick = (option: string): Command => ({ type: "choose", player: "spider", option });
const setup = { seed: 1, rogues: ["spider", "lydia"] };

describe("keeping a client in step with its room", () => {
  it("keeps its own command when the room relays it back", () => {
    expect(commandOutcome([pick("a"), pick("b")], 1, 1, pick("b"))).toBe("keep");
  });

  it("applies another player's command", () => {
    expect(commandOutcome([pick("a")], 1, 1, pick("b"))).toBe("apply");
  });

  it("rebuilds when another command beat its own to that place", () => {
    expect(commandOutcome([pick("a"), pick("mine")], 1, 1, pick("theirs"))).toBe("rebuild");
  });

  it("rebuilds when another command reached the room before its own undo or back-out", () => {
    // The room told it of three commands; it cut its game back to one, and the room took a fourth.
    expect(commandOutcome([pick("a")], 3, 3, pick("theirs"))).toBe("rebuild");
  });

  it("asks for the whole game when a command isn't the next one", () => {
    expect(commandOutcome([pick("a")], 1, 3, pick("b"))).toBe("resync");
    expect(commandOutcome([pick("a")], 1, 0, pick("a"))).toBe("resync");
  });

  it("matches the room's log only exactly, so commands that never arrived are dropped", () => {
    const log = { epoch: 0, setup, commands: [pick("a")] };
    expect(matchesLog({ setup, commands: [pick("a")] }, log)).toBe(true);
    expect(matchesLog({ setup, commands: [pick("a"), pick("lost")] }, log)).toBe(false);
    expect(matchesLog({ setup: { ...setup, seed: 2 }, commands: [pick("a")] }, log)).toBe(false);
  });

  it("compares commands by content", () => {
    expect(sameCommand(pick("a"), pick("a"))).toBe(true);
    expect(sameCommand(pick("a"), { type: "choose", player: "lydia", option: "a" })).toBe(false);
    expect(sameCommand(pick("a"), undefined)).toBe(false);
  });
});
