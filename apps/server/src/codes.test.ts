import { describe, expect, it } from "vitest";
import { CODE_COUNT, codeFor } from "./codes.ts";
import { isRoomCode } from "./protocol.ts";

describe("room codes", () => {
  it("are four characters from the unambiguous alphabet", () => {
    for (const index of [0, 1, 2, 999, CODE_COUNT - 1])
      expect(isRoomCode(codeFor(index))).toBe(true);
  });

  it("never repeat until every code has been used", () => {
    const seen = new Set<string>();
    for (let index = 0; index < CODE_COUNT; index++) seen.add(codeFor(index));
    expect(seen.size).toBe(CODE_COUNT);
  });

  it("don't look sequential", () => {
    expect(codeFor(0).slice(0, 3)).not.toBe(codeFor(1).slice(0, 3));
  });

  it("are checked by shape", () => {
    expect(isRoomCode("K7QM")).toBe(true);
    for (const bad of ["K7Q", "K7QMX", "k7qm", "O0I1", "K7Q-"]) expect(isRoomCode(bad)).toBe(false);
  });
});
