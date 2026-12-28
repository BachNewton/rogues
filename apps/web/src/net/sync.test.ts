import { type Command, commandId, logIds } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { commandOutcome, lastId, showsRefused } from "./sync.ts";

const pick = (option: string): Command => ({ type: "choose", player: "spider", option });
const setup = { seed: 1, rogues: ["spider", "lydia"] };
const log = (...options: string[]) => {
  const commands = options.map(pick);
  return { setup, commands, last: lastId({ setup, commands }) };
};
/** What `option` does, relayed by a room whose log was `told` before it, to a client whose game is `local`. */
const outcome = (local: ReturnType<typeof log>, told: ReturnType<typeof log>, option: string) =>
  commandOutcome(local, told, commandId(told.last, pick(option)), pick(option));

describe("a command's id", () => {
  it("stands for everything before it, setup included, and is the same on every client", () => {
    const ids = logIds(log("a", "b"));
    expect(new Set(ids).size).toBe(3);
    expect(ids[2]).toBe(commandId(ids[1] as string, pick("b")));
    expect(logIds(JSON.parse(JSON.stringify(log("a", "b"))))).toEqual(ids);
    expect(lastId(log("x", "b"))).not.toBe(ids[2]);
    expect(lastId({ ...log("a", "b"), setup: { ...setup, seed: 2 } })).not.toBe(ids[2]);
  });
});

describe("keeping a client in step with its room", () => {
  it("keeps its own command when the room relays it back", () => {
    expect(outcome(log("a", "b"), log("a"), "b")).toBe("keep");
    expect(outcome(log("a", "b", "c"), log("a"), "b")).toBe("keep");
  });

  it("applies another player's command", () => {
    expect(outcome(log("a"), log("a"), "b")).toBe("apply");
  });

  it("rebuilds when another command beat its own to that place", () => {
    expect(outcome(log("a", "mine"), log("a"), "theirs")).toBe("rebuild");
  });

  it("rebuilds when another command reached the room before its own undo or restart", () => {
    // The room told it of three commands; it cut its game back to one, and the room took a fourth.
    expect(outcome(log("a"), log("a", "b", "c"), "theirs")).toBe("rebuild");
    // It may have played on from there since, up to as many commands as the room has.
    expect(outcome(log("a", "x", "y"), log("a", "b", "c"), "theirs")).toBe("rebuild");
    // A restart from the start of a game is as long as the game it replaced.
    const restarted = { ...log(), setup: { ...setup, seed: 2 } };
    expect(outcome(restarted, log(), "theirs")).toBe("rebuild");
  });

  it("asks for the whole game when a command doesn't follow the log it was told of", () => {
    const missed = commandId(lastId(log("a", "b")), pick("c"));
    expect(commandOutcome(log("a"), log("a"), missed, pick("c"))).toBe("resync");
  });

  it("knows a refused change it still shows from one that has been corrected", () => {
    const id = lastId(log("a", "mine"));
    expect(showsRefused(log("a", "mine", "next"), log("a"), id)).toBe(true);
    expect(showsRefused(log("a", "theirs"), log("a", "theirs"), id)).toBe(false);
    expect(showsRefused(log("a", "theirs", "next"), log("a", "theirs"), id)).toBe(false);
    // An undo back to "a", which the room refused.
    expect(showsRefused(log("a"), log("a", "b"), lastId(log("a")))).toBe(true);
  });
});
