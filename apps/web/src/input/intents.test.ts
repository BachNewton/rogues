import { beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { showGame, useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { dispatch } from "./intents.ts";

// The online link, which the game menu's items reach, listens for the browser's network events as it loads.
vi.hoisted(() => {
  const listens = { addEventListener() {} };
  vi.stubGlobal("window", listens);
  vi.stubGlobal("document", listens);
});

/** Puts an example's game on screen, as one in play: the player holds every rogue. */
function show(name: string): void {
  const example = findExample("ResolutionPanel", name);
  if (!example) throw new Error("No example");
  const { game, scene } = runExample(example);
  showGame(game, scene.lastResult);
  useGame.setState({ source: "replay" });
}

/** A game whose last answer resolved a test: its result is in the Resolution panel. */
function withResult(): void {
  show("success");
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

describe("the log, open while the game is played", () => {
  beforeEach(() => {
    withResult();
    useUi.setState({
      menu: null,
      logOpen: true,
      cursor: { zone: "map", cell: "B1" },
      cursorVisible: true,
    });
  });

  it("lets every other intent through", () => {
    dispatch({ type: "move", dir: "right" });
    expect(useUi.getState().cursor).not.toEqual({ zone: "map", cell: "B1" });
    dispatch({ type: "confirm" });
    expect(useGame.getState().lastResult).toBeNull();
    dispatch({ type: "confirm" });
    expect(useUi.getState().menu?.kind).toBe("cell");
    expect(useUi.getState().logOpen).toBe(true);
  });

  it("is closed by back only once back has nothing else to close or put away", () => {
    useUi.getState().openMenu({ kind: "cell", cell: "B1" });
    dispatch({ type: "back" });
    expect(useUi.getState().menu).toBeNull();
    expect(useUi.getState().logOpen).toBe(true);
    dispatch({ type: "back" });
    expect(useGame.getState().lastResult).toBeNull();
    expect(useUi.getState().logOpen).toBe(true);
    dispatch({ type: "back" });
    expect(useUi.getState().logOpen).toBe(false);
  });

  it("is opened and closed by its own key, whatever else is open", () => {
    dispatch({ type: "log" });
    expect(useUi.getState().logOpen).toBe(false);
    useUi.getState().openMenu({ kind: "cell", cell: "B1" });
    dispatch({ type: "log" });
    expect(useUi.getState().logOpen).toBe(true);
    expect(useUi.getState().menu?.kind).toBe("cell");
  });

  it("is closed by back while a test waits, once the cursor is off the cards", () => {
    show("encounter-test");
    useUi.setState({ logOpen: true, cursor: { zone: "hand", index: 0 } });
    dispatch({ type: "back" });
    expect(useUi.getState().cursor.zone).toBe("map");
    expect(useUi.getState().logOpen).toBe(true);
    dispatch({ type: "back" });
    expect(useUi.getState().logOpen).toBe(false);
    expect(useGame.getState().state.pending?.kind).toBe("test");
  });
});

describe("backing out of a test", () => {
  beforeEach(() => {
    useUi.setState({ menu: null, logOpen: true, cursor: { zone: "hand", index: 0 } });
  });

  it("is what back does on a test the rogue chose, once the cursor is off the cards, before the log closes", () => {
    show("test-boosted");
    const { game } = useGame.getState();
    const commands = game.commands.length;
    expect(useGame.getState().canBackOut).toBe(true);
    dispatch({ type: "back" });
    expect(useUi.getState().cursor.zone).toBe("map");
    expect(useGame.getState().state.pending?.kind).toBe("test");
    dispatch({ type: "back" });
    // The lock pick and the Skillful added to it are both taken back.
    expect(useGame.getState().state.pending?.kind).toBe("action");
    expect(useGame.getState().game.commands).toHaveLength(commands - 2);
    expect(useGame.getState().canBackOut).toBe(false);
    expect(useUi.getState().logOpen).toBe(true);
  });

  it("isn't offered on a test the rogue didn't choose: back never skips it", () => {
    show("encounter-test");
    useUi.setState({ cursor: { zone: "map", cell: "B1" } });
    expect(useGame.getState().canBackOut).toBe(false);
    const commands = useGame.getState().game.commands.length;
    dispatch({ type: "back" });
    expect(useGame.getState().state.pending?.kind).toBe("test");
    expect(useGame.getState().game.commands).toHaveLength(commands);
  });
});

describe("choosing the team", () => {
  beforeEach(() => {
    useGame.setState({ source: "none" });
    useUi.setState({ title: "team", team: [], titleIndex: 0, teamTile: 0, cursorVisible: true });
  });

  it("adds the rogue under the cursor, in the order chosen, and takes them out again", () => {
    dispatch({ type: "confirm" });
    dispatch({ type: "move", dir: "right" });
    dispatch({ type: "move", dir: "right" });
    dispatch({ type: "confirm" });
    expect(useUi.getState().team).toEqual(["spider", "zara"]);
    dispatch({ type: "move", dir: "left" });
    dispatch({ type: "move", dir: "left" });
    dispatch({ type: "confirm" });
    expect(useUi.getState().team).toEqual(["zara"]);
  });

  it("goes down to Start and back up to the rogue it left", () => {
    dispatch({ type: "move", dir: "left" });
    expect(useUi.getState().titleIndex).toBe(3);
    dispatch({ type: "move", dir: "down" });
    expect(useUi.getState().titleIndex).toBe(4);
    dispatch({ type: "move", dir: "right" });
    expect(useUi.getState().titleIndex).toBe(4);
    dispatch({ type: "move", dir: "up" });
    expect(useUi.getState().titleIndex).toBe(3);
  });

  it("doesn't start with no rogue chosen, and back returns to the title's choices", () => {
    useUi.setState({ titleIndex: 4 });
    dispatch({ type: "confirm" });
    expect(useUi.getState().title).toBe("team");
    expect(useUi.getState().titleNotice).toBeNull();
    dispatch({ type: "back" });
    expect(useUi.getState().title).toBe("menu");
  });
});
