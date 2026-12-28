import { Game } from "@rogues/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { showGame, useGame } from "../game/store.ts";
import { finishScenario, useOnline } from "../net/online.ts";
import { pressRogue } from "../ui/lobby.ts";
import { SETTINGS, type Setting } from "../ui/settings.ts";
import { titleItems, useUi } from "../ui/store.ts";
import { REPORT_INDEX, systemItems } from "../ui/systemMenu.ts";
import { closeProfile } from "../ui/title.ts";
import { useVolume, VOLUME } from "../ui/volume.ts";
import { useSettledObjectives } from "../view/settledObjectives.ts";
import { dispatch } from "./intents.ts";

// The online link, which the game menu's items reach, listens for the browser's network events as it loads.
vi.hoisted(() => {
  const listens = { addEventListener() {}, querySelector: () => null };
  vi.stubGlobal("window", listens);
  vi.stubGlobal("document", listens);
});

vi.mock("../net/online.ts", async (original) => ({
  ...(await original<typeof import("../net/online.ts")>()),
  finishScenario: vi.fn(),
}));

/** Puts an example's game on screen, as one in play: the player holds every rogue. */
function show(name: string, component = "Now"): void {
  const example = findExample(component, name);
  if (!example) throw new Error("No example");
  const { game, scene } = runExample(example);
  showGame(game, scene.rest);
  useGame.setState({ source: "replay" });
}

/** A game whose last answer resolved a test: its result rests in the "now" box. */
function withResult(): void {
  show("success");
}

describe("a result resting on the turn", () => {
  beforeEach(() => {
    withResult();
    useUi.setState({
      menu: null,
      taken: null,
      cursor: { zone: "map", cell: "B1" },
      cursorVisible: true,
    });
  });

  it("holds nothing up: an action can be picked up at once", () => {
    expect(useGame.getState().rest).not.toBeNull();
    dispatch({ type: "act", action: "pickLock" });
    expect(useUi.getState().taken?.source).toEqual({
      kind: "action",
      rogue: "spider",
      action: "pickLock",
    });
    expect(useGame.getState().rest).not.toBeNull();
  });

  it("is there until something else happens: nothing puts it away", () => {
    dispatch({ type: "back" });
    dispatch({ type: "move", dir: "right" });
    expect(useGame.getState().rest).not.toBeNull();
    dispatch({ type: "draw" });
    expect(useGame.getState().rest).not.toBeNull();
    dispatch({ type: "draw" });
    expect(useGame.getState().rest).toBeNull();
  });
});

describe("a choice with one answer", () => {
  const map = { zone: "map", cell: "B1" } as const;

  it("waits for confirm, which picks the one room, enemy or rogue", () => {
    for (const [name, answer] of [
      ["choice-one-room", "choice:B1"],
      ["choice-one-enemy", null],
      ["choice-one-rogue", "choice:spider"],
    ] as const) {
      show(name);
      useUi.setState({ menu: null, taken: null, menuIndex: 0, cursor: map, cursorVisible: true });
      const { state, game } = useGame.getState();
      expect(state.pending?.options, name).toHaveLength(1);
      const id = answer ?? state.pending?.options[0]?.id;
      // A key still held from the press before answers nothing.
      dispatch({ type: "confirm", held: true });
      expect(useGame.getState().state.pending, name).toEqual(state.pending);
      dispatch({ type: "confirm" });
      expect(game.commands.at(-1), name).toMatchObject({ option: id });
    }
  });

  it("waits for confirm on the one card it lights up", () => {
    show("choice-one-card");
    useUi.setState({ menu: null, taken: null, menuIndex: 0, cursor: map, cursorVisible: true });
    const { state, game } = useGame.getState();
    const [answer] = state.pending?.options ?? [];
    dispatch({ type: "confirm" });
    expect(useGame.getState().state.pending).toEqual(state.pending);
    useUi.setState({ cursor: { zone: "table", index: 0 } });
    dispatch({ type: "confirm" });
    expect(game.commands.at(-1)).toMatchObject({ option: answer?.id });
  });
});

describe("the log, open while the game is played", () => {
  beforeEach(() => {
    withResult();
    useUi.setState({
      menu: null,
      taken: null,
      leftPanel: "log",
      cursor: { zone: "map", cell: "B1" },
      cursorVisible: true,
    });
  });

  it("lets every other intent through", () => {
    dispatch({ type: "move", dir: "right" });
    expect(useUi.getState().cursor).not.toEqual({ zone: "map", cell: "B1" });
    dispatch({ type: "act", action: "pickLock" });
    expect(useUi.getState().taken).not.toBeNull();
    expect(useUi.getState().leftPanel).toBe("log");
  });

  it("is closed by back only once back has nothing else to close", () => {
    dispatch({ type: "act", action: "pickLock" });
    dispatch({ type: "back" });
    expect(useUi.getState().taken).toBeNull();
    expect(useUi.getState().leftPanel).toBe("log");
    dispatch({ type: "back" });
    expect(useUi.getState().leftPanel).toBeNull();
  });

  it("is opened and closed by its own key, whatever else is open", () => {
    dispatch({ type: "log" });
    expect(useUi.getState().leftPanel).toBeNull();
    useUi.getState().openMenu({ kind: "rogue", rogue: "spider" });
    dispatch({ type: "log" });
    expect(useUi.getState().leftPanel).toBe("log");
    expect(useUi.getState().menu?.kind).toBe("rogue");
  });

  it("gives its place to the objectives, and takes it back, each by its own key", () => {
    dispatch({ type: "objectives" });
    expect(useUi.getState().leftPanel).toBe("objectives");
    dispatch({ type: "log" });
    expect(useUi.getState().leftPanel).toBe("log");
    dispatch({ type: "objectives" });
    dispatch({ type: "objectives" });
    expect(useUi.getState().leftPanel).toBeNull();
  });

  it("is closed by back while a test waits, once the cursor is off the cards", () => {
    show("encounter-test");
    useUi.setState({ leftPanel: "log", cursor: { zone: "hand", index: 0 } });
    dispatch({ type: "back" });
    expect(useUi.getState().cursor.zone).toBe("map");
    expect(useUi.getState().leftPanel).toBe("log");
    dispatch({ type: "back" });
    expect(useUi.getState().leftPanel).toBeNull();
    expect(useGame.getState().state.pending?.kind).toBe("test");
  });
});

describe("the band, by keyboard and gamepad", () => {
  beforeEach(() => {
    show("turn");
    useUi.setState({
      menu: null,
      taken: null,
      leftPanel: null,
      pileOpen: null,
      cursor: { zone: "map", cell: "B1" },
      cursorVisible: true,
    });
  });

  it("is stepped along as one row: onto the hand first, then past its ends to the piles", () => {
    dispatch({ type: "hand", delta: 1 });
    expect(useUi.getState().cursor).toEqual({ zone: "hand", index: 0 });
    // Left of the hand is the one action that can be taken; with nothing in play, then the discard pile.
    dispatch({ type: "hand", delta: -1 });
    expect(useUi.getState().cursor).toEqual({ zone: "action", action: "pickLock" });
    dispatch({ type: "hand", delta: -1 });
    expect(useUi.getState().cursor).toEqual({ zone: "pile", pile: "discard" });
    dispatch({ type: "hand", delta: -1 });
    expect(useUi.getState().cursor).toEqual({ zone: "look" });
    dispatch({ type: "hand", delta: -1 });
    expect(useUi.getState().cursor).toEqual({ zone: "pile", pile: "deck" });
  });

  it("draws with a second confirm on the deck", () => {
    const hand = () => useGame.getState().state.rogues[0]?.hand.length;
    const before = hand();
    useUi.setState({ cursor: { zone: "pile", pile: "deck" } });
    dispatch({ type: "confirm" });
    expect(hand()).toBe(before);
    dispatch({ type: "confirm" });
    expect(hand()).toBe((before ?? 0) + 1);
  });

  it("opens the deck's list from its Look tab, and closes it with back", () => {
    useUi.setState({ cursor: { zone: "look" } });
    dispatch({ type: "confirm" });
    expect(useUi.getState().pileOpen).toBe("deck");
    dispatch({ type: "back" });
    expect(useUi.getState().pileOpen).toBeNull();
    expect(useUi.getState().cursor).toEqual({ zone: "look" });
  });

  it("opens the discard pile's list from the pile, and closes it from the pile", () => {
    useUi.setState({ cursor: { zone: "pile", pile: "discard" } });
    dispatch({ type: "confirm" });
    expect(useUi.getState().pileOpen).toBe("discard");
    dispatch({ type: "confirm" });
    expect(useUi.getState().pileOpen).toBeNull();
  });

  it("opens a pile's list while a test waits: it only shows things", () => {
    show("test");
    useUi.setState({ pileOpen: null, cursor: { zone: "pile", pile: "discard" } });
    dispatch({ type: "confirm" });
    expect(useUi.getState().pileOpen).toBe("discard");
    expect(useGame.getState().state.pending?.kind).toBe("test");
  });

  it("goes back to the map with up", () => {
    useUi.setState({ cursor: { zone: "pile", pile: "deck" } });
    dispatch({ type: "move", dir: "up" });
    expect(useUi.getState().cursor.zone).toBe("map");
  });
});

describe("acting with the keyboard", () => {
  const commands = () => useGame.getState().game.commands;
  const taken = () => useUi.getState().taken;
  /** Spider's turn with a guard in her room and two locked rooms in reach. */
  beforeEach(() => {
    show("turn");
    const { debug } = useGame.getState();
    debug({ op: "setLocks", cell: "B2", locks: 2 });
    debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    useUi.setState({
      menu: null,
      taken: null,
      ending: false,
      leftPanel: null,
      pileOpen: null,
      cursor: { zone: "map", cell: "B1" },
      cursorVisible: true,
    });
  });

  it("takes an action's key twice where it has one thing to do", () => {
    const before = commands().length;
    dispatch({ type: "act", action: "attack" });
    expect(taken()).toMatchObject({ how: "click", over: null });
    expect(commands()).toHaveLength(before);
    dispatch({ type: "act", action: "attack" });
    expect(commands().at(-1)).toMatchObject({ option: expect.stringMatching(/^attack:/) });
    expect(taken()).toBeNull();
  });

  it("aims with the arrows where it has several, and does it with confirm", () => {
    dispatch({ type: "act", action: "pickLock" });
    // Not aimed yet: confirm has nothing to say which.
    const before = commands().length;
    dispatch({ type: "confirm" });
    expect(commands()).toHaveLength(before);
    dispatch({ type: "move", dir: "right" });
    dispatch({ type: "confirm" });
    expect(commands().at(-1)).toMatchObject({ option: "pickLock:B2" });
  });

  it("puts back what is held up with back, and by going on to something else", () => {
    dispatch({ type: "act", action: "pickLock" });
    dispatch({ type: "back" });
    expect(taken()).toBeNull();
    dispatch({ type: "act", action: "pickLock" });
    dispatch({ type: "act", action: "sneak" });
    expect(taken()?.source).toEqual({ kind: "action", rogue: "spider", action: "sneak" });
    dispatch({ type: "hand", delta: 1 });
    expect(taken()).toBeNull();
  });

  it("plays a card with two confirms: the first holds it up", () => {
    const before = commands().length;
    useUi.setState({ cursor: { zone: "hand", index: 0 } });
    dispatch({ type: "confirm" });
    expect(taken()?.source.kind).toBe("card");
    expect(commands()).toHaveLength(before);
    dispatch({ type: "confirm" });
    expect(commands()).toHaveLength(before + 1);
  });

  it("moves from a room next door, picking the piece up aimed at it", () => {
    useGame.getState().debug({ op: "setLocks", cell: "B1", locks: 0 });
    useGame.getState().debug({ op: "setLocks", cell: "B2", locks: 0 });
    useUi.setState({ cursor: { zone: "map", cell: "B2" } });
    dispatch({ type: "confirm" });
    expect(taken()?.source).toEqual({ kind: "rogue", rogue: "spider" });
    dispatch({ type: "confirm" });
    expect(commands().at(-1)).toMatchObject({ option: "move:B2" });
  });

  it("asks once more before a turn with actions left ends, and forgets it was asked on anything else", () => {
    const acting = () => useGame.getState().state.activeRogue;
    dispatch({ type: "endTurn" });
    expect(useUi.getState().ending).toBe(true);
    dispatch({ type: "back" });
    expect(useUi.getState().ending).toBe(false);
    dispatch({ type: "endTurn" });
    dispatch({ type: "hand", delta: 1 });
    dispatch({ type: "endTurn" });
    expect(acting()).toBe("spider");
    dispatch({ type: "endTurn" });
    expect(acting()).toBe("lydia");
  });
});

describe("holding the turn", () => {
  const acting = () => useGame.getState().state.activeRogue;

  it("passes it on with no step to move on from, and does nothing once the turn is taken", () => {
    show("turn");
    expect(acting()).toBe("spider");
    dispatch({ type: "holdTurn" });
    expect(acting()).toBe("lydia");
    expect(useGame.getState().step).toBeNull();
    dispatch({ type: "draw" });
    dispatch({ type: "draw" });
    dispatch({ type: "holdTurn" });
    expect(acting()).toBe("lydia");
    // Lydia has actions left, so ending the turn takes a second press. Spider still has his to come.
    dispatch({ type: "endTurn" });
    expect(acting()).toBe("lydia");
    dispatch({ type: "endTurn" });
    expect(acting()).toBe("spider");
  });
});

describe("a step the rules played, on screen", () => {
  /** The threat phase after both turns end, with Heightened Security and a guard to come. */
  function playThreat(): void {
    const example = findExample("Now", "step-encounter");
    if (!example) throw new Error("No example");
    const game = new Game(example.setup);
    game.keepHands();
    showGame(game, null);
    useGame.setState({ source: "replay" });
    for (const id of ["endTurn", "endTurn"]) {
      const option = useGame.getState().state.pending?.options.find((o) => o.id === id);
      if (option) useGame.getState().choose(option);
    }
  }

  beforeEach(() => {
    playThreat();
    useUi.setState({
      menu: null,
      taken: null,
      cursor: { zone: "map", cell: "B1" },
      cursorVisible: true,
    });
  });

  /** Lets the steps that pass do so, and confirms those that wait. */
  function through(): void {
    while (useGame.getState().step) {
      if (useGame.getState().step?.hold) dispatch({ type: "confirm" });
      else useGame.getState().advance();
    }
  }

  it("is moved on from by confirm only when it waits, never by a held key, and picks nothing up meanwhile", () => {
    const first = useGame.getState().step;
    expect(first).toMatchObject({ hold: false });
    dispatch({ type: "confirm" });
    dispatch({ type: "confirm", held: true });
    expect(useGame.getState().step).toBe(first);
    expect(useUi.getState().taken).toBeNull();
    while (!useGame.getState().step?.hold) useGame.getState().advance();
    const waiting = useGame.getState().step;
    for (let i = 0; i < 20; i++) dispatch({ type: "confirm", held: true });
    expect(useGame.getState().step).toBe(waiting);
    // Each press moves on, once its step has been seen.
    through();
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("is not moved on from by back", () => {
    const first = useGame.getState().step?.n;
    dispatch({ type: "back" });
    expect(useGame.getState().step?.n).toBe(first);
  });

  it("keeps a press meant for the last step from answering what follows", () => {
    through();
    // One press too many, straight after: it takes no action.
    const commands = useGame.getState().game.commands.length;
    dispatch({ type: "confirm" });
    expect(useGame.getState().game.commands).toHaveLength(commands);
  });

  it("never answers anything with a held key", () => {
    through();
    vi.useFakeTimers();
    vi.advanceTimersByTime(5000);
    const commands = useGame.getState().game.commands.length;
    dispatch({ type: "confirm", held: true });
    expect(useGame.getState().game.commands).toHaveLength(commands);
    // The cursor is on Spider's room, whose own action it takes.
    dispatch({ type: "confirm" });
    expect(useGame.getState().game.commands.at(-1)).toMatchObject({ option: "location:scrounge" });
    vi.useRealTimers();
  });
});

describe("an opening hand", () => {
  let later = 0;
  const hand = () => useGame.getState().state.rogues[0]?.hand ?? [];
  const spider = () => useGame.getState().game.state.rogues[0];

  beforeEach(() => {
    // Well clear of any step an earlier test moved on from: a press just after one answers nothing.
    later += 60_000;
    vi.useFakeTimers({ now: Date.now() + later });
    show("opening");
    useUi.setState({
      menu: null,
      taken: null,
      marked: [],
      menuIndex: 0,
      cursor: { zone: "hand", index: 1 },
    });
    useUi.setState({ cursorVisible: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("marks the card under the cursor on confirm, and unmarks it on the next, sending nothing", () => {
    const [, second] = hand();
    dispatch({ type: "confirm" });
    expect(useUi.getState().marked).toEqual([second]);
    dispatch({ type: "confirm" });
    expect(useUi.getState().marked).toEqual([]);
    expect(useGame.getState().game.commands).toHaveLength(0);
  });

  it("is replaced by the box's button with the cards marked, which then come off, and the new hand holds until moved on from", () => {
    const [first, second] = hand();
    dispatch({ type: "confirm" });
    dispatch({ type: "hand", delta: -1 });
    dispatch({ type: "confirm" });
    expect(useUi.getState().marked).toEqual([second, first]);
    // Back leaves the cards for the box's button.
    dispatch({ type: "back" });
    dispatch({ type: "confirm" });
    expect(useGame.getState().game.commands).toEqual([
      { type: "choose", player: "spider", option: "replace", cards: [first, second] },
    ]);
    expect(useUi.getState().marked).toEqual([]);
    expect(spider()?.hand).not.toContain(first);
    expect(spider()?.deck).toContain(second);
    // Spider's new hand is a step of its own, on screen until the player has seen it.
    const { step, state } = useGame.getState();
    expect(step?.hold).toBe(true);
    expect(step?.events[0]).toEqual({ type: "handReplaced", rogue: "spider", count: 2 });
    expect(state.pending).toBeNull();
    // A press while the cards are still coming only brings them in; once they're in, it moves on.
    dispatch({ type: "confirm" });
    expect(useGame.getState().step?.n).toBe(step?.n);
    dispatch({ type: "confirm" });
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.pending?.players).toEqual(["lydia"]);
  });

  it("is kept by the button with nothing marked, with no step to move on from", () => {
    dispatch({ type: "back" });
    dispatch({ type: "confirm" });
    expect(useGame.getState().game.commands).toEqual([
      { type: "choose", player: "spider", option: "replace", cards: [] },
    ]);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.pending?.players).toEqual(["lydia"]);
  });
});

describe("backing out of an action still being built up to", () => {
  beforeEach(() => {
    useUi.setState({
      menu: null,
      taken: null,
      leftPanel: "log",
      cursor: { zone: "hand", index: 0 },
    });
  });

  it("is what back does on a test the rogue chose, once the cursor is off the cards, before the log closes", () => {
    show("test-boosted");
    const { game } = useGame.getState();
    const commands = game.commands.length;
    expect(useGame.getState().held).not.toBeNull();
    dispatch({ type: "back" });
    expect(useUi.getState().cursor.zone).toBe("map");
    expect(useGame.getState().state.pending?.kind).toBe("test");
    dispatch({ type: "back" });
    // The lock pick and the Skillful added to it are both taken back.
    expect(useGame.getState().state.pending?.kind).toBe("action");
    expect(useGame.getState().game.commands).toHaveLength(commands - 2);
    expect(useGame.getState().held).toBeNull();
    expect(useUi.getState().leftPanel).toBe("log");
  });

  it("is what back does on a choice the action asks: which room, which enemy, which stat, whom", () => {
    for (const name of ["choice-one-room", "choice-one-enemy", "choice-odds", "choice"]) {
      show(name);
      useUi.setState({ cursor: { zone: "map", cell: "B1" } });
      expect(useGame.getState().state.pending?.kind, name).toBe("choice");
      dispatch({ type: "back" });
      expect(useGame.getState().state.pending?.kind, name).toBe("action");
      expect(useGame.getState().held, name).toBeNull();
    }
  });

  it("is what back does with the list open that the choice is answered in, and the list closes with it", () => {
    show("choice-pile-none");
    useUi.setState({ cursor: { zone: "map", cell: "B1" }, pileOpen: "discard" });
    dispatch({ type: "back" });
    expect(useGame.getState().state.pending?.kind).toBe("action");
    // A list that answers nothing is only closed.
    useUi.setState({ pileOpen: "discard" });
    dispatch({ type: "back" });
    expect(useUi.getState().pileOpen).toBeNull();
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("isn't offered on a test the rogue didn't choose: back never skips it", () => {
    show("encounter-test");
    useUi.setState({ cursor: { zone: "map", cell: "B1" } });
    expect(useGame.getState().held).toBeNull();
    const commands = useGame.getState().game.commands.length;
    dispatch({ type: "back" });
    expect(useGame.getState().state.pending?.kind).toBe("test");
    expect(useGame.getState().game.commands).toHaveLength(commands);
  });
});

describe("the end of the scenario", () => {
  afterEach(() => {
    useSettledObjectives.setState({ playing: false });
    vi.useRealTimers();
  });

  it("goes back to the lobby on confirm, only once the settled objectives' cards are done", () => {
    show("escaped", "GameOver");
    // Well clear of any step an earlier test moved on from.
    vi.useFakeTimers({ now: Date.now() + 3_600_000 });
    useSettledObjectives.setState({ playing: true });
    dispatch({ type: "confirm" });
    expect(finishScenario).not.toHaveBeenCalled();
    useSettledObjectives.setState({ playing: false });
    dispatch({ type: "confirm" });
    expect(finishScenario).toHaveBeenCalledOnce();
  });
});

describe("players and seats", () => {
  const room = {
    room: "K7QM",
    connection: "online",
    at: "game",
    seats: [],
    chosen: false,
    players: [],
    me: "me",
  } as const;
  const other = (seats: string[]) => ({
    id: "b",
    who: "b",
    name: "Sarah",
    seats,
    chosen: true,
    build: "",
  });
  const at = (online: Partial<ReturnType<typeof useOnline.getState>>) => {
    show("turn");
    useOnline.setState({ ...room, seats: [], players: [], ...online });
    useUi.setState({ system: "players" });
  };
  afterEach(() => {
    useOnline.setState({ room: null, at: null, connection: "offline", seats: [], chosen: false });
    useUi.setState({ system: null });
  });

  const now = () => [useUi.getState().system, useOnline.getState().seats];

  it("confirm goes to the game, holding what the player holds", () => {
    at({ seats: ["lydia"], chosen: true });
    // Start, still held down, isn't an answer.
    dispatch({ type: "confirm", held: true });
    expect(now()).toEqual(["players", ["lydia"]]);
    dispatch({ type: "confirm" });
    expect(now()).toEqual([null, ["lydia"]]);
  });

  it("going with no rogue takes none, and is choosing to watch", () => {
    at({ players: [other([])] });
    dispatch({ type: "confirm" });
    expect(now()).toEqual([null, []]);
    expect(useOnline.getState().chosen).toBe(true);
  });

  it("back and Esc put down the rogue picked up before they go to the game", () => {
    for (const type of ["back", "systemMenu"] as const) {
      at({ players: [other([])] });
      pressRogue("lydia");
      dispatch({ type });
      expect([...now(), useUi.getState().lifted]).toEqual(["players", [], null]);
      dispatch({ type });
      expect(now()).toEqual([null, []]);
    }
  });
});

describe("the title screen", () => {
  beforeEach(() => {
    useGame.setState({ source: "none" });
    useOnline.setState({ room: null, name: "Sam" });
    useUi.setState({ title: "menu", titleIndex: 0, profile: null, cursorVisible: true });
  });

  it("opens the list of campaigns, and goes back to the choices", () => {
    dispatch({ type: "move", dir: "down" });
    dispatch({ type: "confirm" });
    expect(useUi.getState().title).toBe("join");
    dispatch({ type: "back" });
    expect(useUi.getState().title).toBe("menu");
    dispatch({ type: "move", dir: "up" });
    expect(useUi.getState().titleIndex).toBe(0);
  });

  it("steps down to Settings with Credits beside it, and round to New campaign", () => {
    const at = () => titleItems()[useUi.getState().titleIndex];
    dispatch({ type: "move", dir: "right" });
    expect(at()).toBe("new");
    dispatch({ type: "move", dir: "down" });
    dispatch({ type: "move", dir: "down" });
    expect(at()).toBe("settings");
    dispatch({ type: "move", dir: "right" });
    expect(at()).toBe("credits");
    dispatch({ type: "move", dir: "right" });
    expect(at()).toBe("settings");
    dispatch({ type: "move", dir: "down" });
    expect(at()).toBe("new");
    dispatch({ type: "move", dir: "up" });
    expect(at()).toBe("settings");
  });

  it("opens Credits for a player with no name too, and Esc or back closes them", () => {
    useOnline.setState({ name: "" });
    const titleIndex = titleItems().indexOf("credits");
    for (const type of ["back", "systemMenu"] as const) {
      useUi.setState({ titleIndex });
      dispatch({ type: "confirm" });
      expect(useUi.getState()).toMatchObject({ title: "credits", profile: null });
      dispatch({ type });
      expect(useUi.getState()).toMatchObject({ title: "menu", titleIndex });
    }
  });

  it("asks a player with no name for one, then goes on to what they pressed", () => {
    useOnline.setState({ name: "" });
    useUi.setState({ titleIndex: 1 });
    dispatch({ type: "confirm" });
    expect(useUi.getState()).toMatchObject({ title: "menu", profile: { next: "join" } });
    closeProfile();
    expect(useUi.getState()).toMatchObject({ title: "menu", profile: null });
    dispatch({ type: "confirm" });
    useOnline.setState({ name: "Sam" });
    closeProfile();
    expect(useUi.getState()).toMatchObject({ title: "join", profile: null });
  });
});

describe("the game menu", () => {
  beforeEach(() => {
    show("turn");
    useUi.getState().setSystem("menu");
    useUi.setState({ cursorVisible: true });
  });
  afterEach(() => {
    useUi.getState().setSystem(null);
  });

  it("lists Settings and Credits for a game with no room, and no report item", () => {
    expect(systemItems().map((item) => item.id)).toEqual(["settings", "credits"]);
  });

  it("reaches the header's report button by going up from the first item, and opens the report from it", () => {
    expect(useUi.getState().systemIndex).toBe(0);
    dispatch({ type: "move", dir: "up" });
    expect(useUi.getState().systemIndex).toBe(REPORT_INDEX);
    // Up again goes round to the last item; down from there comes back to the button.
    dispatch({ type: "move", dir: "up" });
    expect(useUi.getState().systemIndex).toBe(systemItems().length - 1);
    dispatch({ type: "move", dir: "down" });
    expect(useUi.getState().systemIndex).toBe(REPORT_INDEX);
    dispatch({ type: "confirm" });
    expect(useUi.getState().system).toBe("report");
  });
});

describe("Settings", () => {
  const list = SETTINGS as Setting[];
  const steps: number[] = [];
  const setting: Setting = { id: "test", row: () => null, step: (by) => steps.push(by) };
  const offered = () => [
    systemItems().some((item) => item.id === "settings"),
    titleItems().includes("settings"),
  ];
  /** Left and right change the setting, and nothing else is reached but back. */
  const change = () => {
    steps.length = 0;
    for (const dir of ["right", "right", "left", "down"] as const) dispatch({ type: "move", dir });
    dispatch({ type: "confirm" });
    expect(steps).toEqual([1, 1, -1]);
  };
  let before: Setting[] = [];
  beforeEach(() => {
    before = list.splice(0);
    show("turn");
    useUi.setState({ title: "menu", titleIndex: 0, profile: null, cursorVisible: true });
  });
  afterEach(() => {
    list.splice(0, list.length, ...before);
    useUi.setState({ system: null, title: "menu", titleIndex: 0 });
  });

  it("is offered in the game menu and on the title screen only while there is a setting", () => {
    expect(offered()).toEqual([false, false]);
    list.push(setting);
    expect(offered()).toEqual([true, true]);
  });

  it("in the game menu, has the arrow keys until back closes the menu", () => {
    list.push(setting);
    useUi.getState().setSystem("menu");
    dispatch({ type: "confirm" });
    expect(useUi.getState().system).toBe("settings");
    change();
    expect(useUi.getState().system).toBe("settings");
    dispatch({ type: "back" });
    expect(useUi.getState().system).toBeNull();
  });

  it("on the title screen, is beside Credits and has the arrow keys until back closes it", () => {
    list.push(setting);
    useGame.setState({ source: "none" });
    useOnline.setState({ room: null, name: "" });
    const at = () => titleItems()[useUi.getState().titleIndex];
    dispatch({ type: "move", dir: "up" });
    expect(at()).toBe("settings");
    dispatch({ type: "move", dir: "right" });
    expect(at()).toBe("credits");
    dispatch({ type: "move", dir: "left" });
    dispatch({ type: "confirm" });
    expect(useUi.getState()).toMatchObject({ title: "settings", profile: null });
    change();
    expect(useUi.getState().title).toBe("settings");
    expect(at()).toBe("settings");
    dispatch({ type: "back" });
    expect(useUi.getState().title).toBe("menu");
  });

  it("has the sound: left and right change the volume, and confirm mutes and unmutes", () => {
    list.push(...before);
    useUi.getState().setSystem("settings");
    dispatch({ type: "move", dir: "right" });
    expect(useVolume.getState()).toMatchObject({ volume: 0.8, muted: false });
    dispatch({ type: "confirm" });
    expect(useVolume.getState()).toMatchObject({ volume: 0.8, muted: true });
    // A held key was meant for something else.
    dispatch({ type: "confirm", held: true });
    expect(useVolume.getState().muted).toBe(true);
    // Changing the volume is asking to hear it.
    dispatch({ type: "move", dir: "left" });
    expect(useVolume.getState()).toMatchObject({ volume: 0.7, muted: false });
    useVolume.getState().setVolume(VOLUME.normal);
  });
});
