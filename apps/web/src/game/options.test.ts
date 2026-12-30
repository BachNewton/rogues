import { Game } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { roomData } from "../view/Room.tsx";
import { cellOptions, drawOption, generalOptions, isRoomAction, scrapOption } from "./options.ts";

function start() {
  const game = new Game({
    seed: 3,
    rogues: ["spider", "lydia"],
    arrange: {
      decks: {
        spider: [
          "crowbar",
          "rusty-sword",
          "shiv",
          "lockpicks",
          "hidden-cache",
          "smash-in-the-door",
        ],
      },
      pools: { cells: ["barlos-cell", "holding-cells"] },
    },
  });
  game.keepHands();
  return game;
}

describe("option grouping", () => {
  it("puts lock picks under their cell and draw, hold and end turn under general", () => {
    const game = start();
    game.debug({ op: "setLocks", cell: "B2", locks: 2 });
    const prompt = game.state.pending;
    expect(cellOptions(game.state, prompt, "B1").map((o) => o.id)).toContain("pickLock:B1");
    expect(cellOptions(game.state, prompt, "B2").map((o) => o.id)).toEqual(["pickLock:B2"]);
    expect(generalOptions(prompt).map((o) => o.id)).toEqual(["draw", "hold", "endTurn"]);
  });

  it("puts what can be done about a room's enemies and dangers under the room", () => {
    const game = new Game({ seed: 1, scenario: "warrens", rogues: ["spider"] });
    game.keepHands();
    game.debug({ op: "spawnEnemy", defId: "street-tough", cell: "G4" });
    game.debug({ op: "attachDanger", cell: "G4", defId: "razor-wire" });
    const { state } = game;
    const own = cellOptions(state, state.pending, "G4").filter(isRoomAction);
    expect(own.map((o) => o.kind).sort()).toEqual(["dangerAction", "enemyAction"]);
    expect(cellOptions(state, state.pending, "F4").some(isRoomAction)).toBe(false);
  });

  it("has how far along subverting a boss is beside the action that does it", () => {
    const steps = (name: string) => {
      const example = findExample("Room", name);
      if (!example) throw new Error(`No example ${name}`);
      return roomData(runExample(example).scene, "B6").actions.map((a) => [a.label, a.steps]);
    };
    expect(steps("warrens-boss")).toEqual([["Subvert Seva: 4 gear", { done: 1, of: 2 }]]);
    expect(steps("warrens-boss-four")).toEqual([["Subvert Kella", undefined]]);
  });

  it("finds the option that scraps a card, which is dropping it on the discard pile", () => {
    const game = start();
    const uid = game.state.rogues[0]?.hand[0] as number;
    expect(scrapOption(game.state.pending, uid)?.id).toBe(`scrap:${uid}`);
  });

  it("offers the draw to the rogue whose turn it is, and no one else", () => {
    const game = start();
    const active = game.state.activeRogue ?? undefined;
    const other = game.state.rogues.find((r) => r.id !== active)?.id;
    expect(drawOption(game.state.pending, active)?.id).toBe("draw");
    expect(drawOption(game.state.pending, other)).toBeNull();
  });

  it("puts attacks under the enemy's cell", () => {
    const game = start();
    game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    const ids = cellOptions(game.state, game.state.pending, "B1").map((o) => o.kind);
    expect(ids).toContain("attack");
    expect(ids).toContain("sneak");
  });
});
