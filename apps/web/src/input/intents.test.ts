import { beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { showGame, useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { dispatch } from "./intents.ts";

// The online link listens for the browser's network events as it loads.
vi.hoisted(() => {
  const listens = { addEventListener() {} };
  vi.stubGlobal("window", listens);
  vi.stubGlobal("document", listens);
});

/** A game whose last answer resolved a test: its result is in the Resolution panel. */
function withResult(): void {
  const example = findExample("ResolutionPanel", "success");
  if (!example) throw new Error("No example");
  const { game, scene } = runExample(example);
  showGame(game, scene.lastResult);
}

describe("a finished test's result", () => {
  beforeEach(() => {
    withResult();
    useUi.setState({ menu: null, cursor: { zone: "map", cell: "B1" }, cursorVisible: true });
  });

  it("is put away by confirm, its Done, before the room under the cursor opens its menu", () => {
    expect(useGame.getState().lastResult).not.toBeNull();
    dispatch({ type: "confirm" });
    expect(useGame.getState().lastResult).toBeNull();
    expect(useUi.getState().menu).toBeNull();
    dispatch({ type: "confirm" });
    expect(useUi.getState().menu).toEqual({ kind: "cell", cell: "B1" });
  });

  it("is put away by back", () => {
    dispatch({ type: "back" });
    expect(useGame.getState().lastResult).toBeNull();
  });

  it("stays while the cursor moves over the map", () => {
    dispatch({ type: "move", dir: "right" });
    expect(useGame.getState().lastResult).not.toBeNull();
  });
});
