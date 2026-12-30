/** A tab arriving in a room, and being sent away from one, over a stand-in for the browser's WebSocket. */
import { type Command, commandId, Game, logIds, type Replay, toReplay } from "@rogues/engine";
import {
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type Player,
  type ServerMessage,
} from "@rogues/server/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STAMP } from "../build.ts";
import { findExample, runExample } from "../dev/examples.ts";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { commit, type Taken, type Target, targetsOf } from "../ui/acting.ts";
import { pressRogue, tableOf, takeRogue } from "../ui/lobby.ts";
import { leaveGame, newCampaign, openCampaign } from "../ui/rooms.ts";
import { useUi } from "../ui/store.ts";
import { finishScenario, holdSeats, reconnect, useOnline } from "./online.ts";

/** The connections made, latest last. */
const { sockets } = vi.hoisted(() => {
  const sockets: {
    readyState: number;
    sent: string[];
    closed: boolean;
    onmessage?: (event: { data: string }) => void;
    onclose?: (event: { code: number }) => void;
  }[] = [];
  class FakeWebSocket {
    static OPEN = 1;
    readyState = 1;
    sent: string[] = [];
    closed = false;
    constructor() {
      sockets.push(this);
    }
    send(data: string) {
      this.sent.push(data);
    }
    close() {
      this.closed = true;
    }
  }
  const page = {
    href: "http://localhost/",
    search: "",
    protocol: "http:",
    host: "localhost",
    reload: vi.fn(),
  };
  const go = (_: unknown, __: unknown, url: URL) =>
    Object.assign(page, { href: url.href, search: url.search });
  const listens = { addEventListener() {}, querySelector: () => null };
  vi.stubGlobal("window", listens);
  vi.stubGlobal("document", listens);
  vi.stubGlobal("location", page);
  vi.stubGlobal("history", { pushState: go, replaceState: go });
  vi.stubGlobal("WebSocket", FakeWebSocket);
  for (const storage of ["localStorage", "sessionStorage"]) {
    const kept = new Map<string, string>();
    vi.stubGlobal(storage, {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => kept.set(key, value),
      clear: () => kept.clear(),
    });
  }
  return { sockets };
});

const latest = () => sockets.at(-1) as (typeof sockets)[number];
const hears = (message: ServerMessage) => latest().onmessage?.({ data: JSON.stringify(message) });
/** The room's first words: the stamp of its scenario, null in the lobby, and how many are playing. */
const says = (stamp: string | null, playing = 0) =>
  hears({ type: "stamp", stamp, epoch: 0, last: null, playing });
const heard = () => latest().sent.map((data) => JSON.parse(data) as ClientMessage);
const said = () => latest().sent.map((data) => (JSON.parse(data) as ClientMessage).type);

/** In the room K7QM, with its game on screen. */
function inRoom(): void {
  openCampaign("K7QM");
  says(STAMP);
  const { setup, commands } = toReplay(new Game({ seed: 1, rogues: ["spider", "lydia"] }));
  hears({ type: "game", epoch: 0, stamp: STAMP, setup, commands, place: { n: 0, step: 0 } });
}

afterEach(() => {
  leaveGame();
  localStorage.clear();
  sessionStorage.clear();
});

describe("a scenario begun on this version", () => {
  it("is joined once the room has said its stamp", () => {
    openCampaign("K7QM");
    expect(said()).toEqual([]);
    inRoom();
    expect(said()[0]).toBe("hello");
    expect(useOnline.getState()).toMatchObject({ connection: "online", outdated: null });
  });
});

/** In the room K7QM's lobby, with these others in it, holding what they hold. */
function inLobby(...others: string[][]): void {
  openCampaign("K7QM");
  says(null);
  hears({ type: "lobby", epoch: 4, book: { page: "jailbreak", open: false }, tales: [] });
  present(...others);
}
function present(...others: string[][]): void {
  const { seats, chosen } = useOnline.getState();
  const player = (id: string, held: string[]): Player => ({
    id,
    who: id,
    name: id,
    seats: held,
    chosen,
    build: "",
  });
  const players = [player("me", seats), ...others.map((held, i) => player(`other ${i}`, held))];
  hears({ type: "presence", players, you: "me" });
}

describe("the lobby", () => {
  it("is where a new campaign starts, with the storybook open", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ code: "K7QM" }));
    await newCampaign();
    expect(location.search).toBe("?room=K7QM");
    says(null);
    hears({ type: "lobby", epoch: 0, book: { page: null, open: true }, tales: [] });
    expect(useOnline.getState()).toMatchObject({ at: "lobby", connection: "online" });
    dispatch({ type: "move", dir: "left" });
    expect(said()).not.toContain("book");
    dispatch({ type: "move", dir: "right" });
    expect(useOnline.getState().book).toEqual({ page: "warrens", open: true });
    dispatch({ type: "move", dir: "right" });
    // Nothing to play on that page: it can't be chosen.
    dispatch({ type: "confirm" });
    expect(useOnline.getState().book).toEqual({ page: "next", open: true });
    dispatch({ type: "move", dir: "left" });
    dispatch({ type: "move", dir: "left" });
    dispatch({ type: "confirm" });
    expect(useOnline.getState().book).toEqual({ page: "jailbreak", open: false });
  });

  it("starts the scenario with every rogue taken, by whoever, and only once one is", () => {
    inLobby([]);
    dispatch({ type: "confirm" });
    expect(said()).not.toContain("start");
    pressRogue("whisper");
    pressRogue("whisper");
    present(["spider", "zara"]);
    dispatch({ type: "confirm" });
    const start = heard().find((m) => m.type === "start");
    expect(start).toMatchObject({
      epoch: 4,
      stamp: STAMP,
      setup: { scenario: "jailbreak", rogues: ["whisper", "spider", "zara"] },
    });
    // It begins for everyone at once, from the room, each with the rogues they had.
    expect(useOnline.getState().at).toBe("lobby");
    if (start?.type !== "start") throw new Error("Not started");
    const { setup } = start;
    hears({
      type: "game",
      epoch: 5,
      stamp: STAMP,
      setup,
      commands: [],
      place: { n: 0, step: 0 },
    });
    expect(useOnline.getState()).toMatchObject({ at: "game", seats: ["whisper"], chosen: true });
    expect(useGame.getState().game.setup).toEqual(setup);
  });

  it("starts the scenario that was chosen, on its own map", () => {
    inLobby(["spider"]);
    hears({ type: "lobby", epoch: 4, book: { page: "warrens", open: false }, tales: [] });
    present(["spider"]);
    dispatch({ type: "confirm" });
    const start = heard().find((m) => m.type === "start");
    if (start?.type !== "start") throw new Error("Not started");
    const { setup } = start;
    expect(setup).toMatchObject({ scenario: "warrens", rogues: ["spider"] });
    const place = { n: 0, step: 0 };
    hears({ type: "game", epoch: 5, stamp: STAMP, setup, commands: [], place });
    expect(useOnline.getState().at).toBe("game");
    expect(useGame.getState().game.state.scenario).toBe("warrens");
  });

  it("a click picks a rogue up, a second takes them, and the same again gives them back", () => {
    inLobby(["spider"]);
    const at = () => [useUi.getState().lifted, useOnline.getState().seats];
    pressRogue("zara");
    expect(at()).toEqual(["zara", []]);
    dispatch({ type: "back" });
    expect(at()).toEqual([null, []]);
    pressRogue("zara");
    pressRogue("zara");
    expect(at()).toEqual([null, ["zara"]]);
    pressRogue("zara");
    pressRogue("zara");
    expect(at()).toEqual([null, []]);
  });

  it("a rogue someone else takes is no longer in hand, nor there to take", () => {
    inLobby([]);
    pressRogue("zara");
    present(["zara"]);
    expect(useUi.getState().lifted).toBeNull();
    pressRogue("zara");
    takeRogue("zara");
    expect(useUi.getState().lifted).toBeNull();
    expect(useOnline.getState().seats).toEqual([]);
  });

  it("a rogue two take at once is held by both, and each can give them back", () => {
    inLobby([]);
    takeRogue("zara");
    present(["zara"]);
    expect(tableOf(useOnline.getState()).map((a) => a.seats)).toEqual([["zara"], ["zara"]]);
    pressRogue("zara");
    pressRogue("zara");
    expect(tableOf(useOnline.getState()).map((a) => a.seats)).toEqual([[], ["zara"]]);
  });

  it("offers no rogue while the room can't say who holds them", () => {
    inLobby(["zara"]);
    latest().onclose?.({ code: 1006 });
    takeRogue("zara");
    takeRogue("falo");
    expect(useOnline.getState().seats).toEqual([]);
  });

  it("has room for four rogues, whoever takes them", () => {
    inLobby(["spider", "lydia"], ["zara"]);
    takeRogue("falo");
    takeRogue("grav");
    expect(useOnline.getState().seats).toEqual(["falo"]);
  });
});

describe("the end of a scenario", () => {
  const tale = { scenario: "jailbreak", at: 0, rogues: ["spider"], people: [], done: [] };
  const book = { page: "jailbreak", open: true };
  const roomGoesBack = () => hears({ type: "lobby", epoch: 1, book, tales: [tale] });
  const escaped = findExample("GameOver", "escaped");
  if (!escaped) throw new Error("No example of the end");
  const { setup, commands } = toReplay(runExample(escaped).game);
  const place = { n: commands.length, step: 0 };
  const finishes = () => heard().filter((m) => m.type === "finish");
  const at = () => useOnline.getState().at;

  /** In the room K7QM as Spider, with its scenario over but for its last `less` commands. */
  function ended(less = 0): void {
    openCampaign("K7QM");
    says(STAMP);
    const so = commands.slice(0, commands.length - less);
    hears({ type: "game", epoch: 0, stamp: STAMP, setup, commands: so, place });
    holdSeats(["spider"]);
    present(["lydia"]);
  }

  it("goes back to the lobby for the first player who asks, once the room is there", () => {
    ended();
    finishScenario();
    expect(finishes()).toEqual([
      { type: "finish", epoch: 0, after: logIds({ setup, commands }).at(-1) },
    ]);
    expect(at()).toBe("game");
    roomGoesBack();
    expect(useOnline.getState()).toMatchObject({ at: "lobby", tales: [tale], seats: ["spider"] });
    expect(useUi.getState().system).toBeNull();
  });

  it("stays on screen for everyone else, whatever happens in the lobby, until they ask too", () => {
    ended();
    roomGoesBack();
    expect(at()).toBe("game");
    expect(useGame.getState().state.result).not.toBeNull();
    hears({ type: "lobby", epoch: 1, book: { page: "next", open: true }, tales: [tale] });
    expect(at()).toBe("game");
    finishScenario();
    // The scenario is written down already: there is nothing to tell the room.
    expect(finishes()).toEqual([]);
    expect(useOnline.getState()).toMatchObject({
      at: "lobby",
      book: { page: "next" },
      tales: [tale],
    });
    // In the lobby like anyone else.
    roomGoesBack();
    expect(at()).toBe("lobby");
  });

  it("takes back both of two who ask at once", () => {
    ended();
    finishScenario();
    // Another's was first.
    roomGoesBack();
    hears({ type: "refused", epoch: 1, last: null, id: null });
    expect(at()).toBe("lobby");
    expect(said().filter((type) => type === "hello")).toHaveLength(1);
  });

  it("isn't left for an ask that came to nothing", () => {
    ended();
    finishScenario();
    // An undo of someone's was first, and then the scenario ended again.
    hears({ type: "refused", epoch: 0, last: "another", id: null });
    hears({ type: "game", epoch: 0, stamp: STAMP, setup, commands, place });
    roomGoesBack();
    expect(at()).toBe("game");
  });

  it("is left for the next scenario by whoever is still on it", () => {
    ended();
    useUi.setState({ leftPanel: "log", viewRogue: "spider" });
    roomGoesBack();
    const next = { ...setup, seed: 9 };
    hears({
      type: "game",
      epoch: 2,
      stamp: STAMP,
      setup: next,
      commands: [],
      place: { n: 0, step: 0 },
    });
    expect(useOnline.getState()).toMatchObject({ at: "game", seats: ["spider"], chosen: true });
    expect(useGame.getState().game.setup).toEqual(next);
    expect(useGame.getState().state.result).toBeNull();
    expect(useUi.getState().viewRogue).toBeNull();
    // It is played like any other.
    useGame.getState().debug({ op: "setAlarm", value: 3 });
    expect(heard().at(-1)).toMatchObject({ type: "command", epoch: 2 });
  });

  it("is still there after the connection dropped and came back", () => {
    ended();
    roomGoesBack();
    latest().onclose?.({ code: 1006 });
    reconnect();
    says(null);
    roomGoesBack();
    expect(useOnline.getState()).toMatchObject({ at: "game", connection: "online" });
  });

  it("isn't gone back to by a page that reloads: it lands in the lobby, where the room is", () => {
    ended();
    roomGoesBack();
    leaveGame();
    openCampaign("K7QM");
    says(null);
    roomGoesBack();
    expect(at()).toBe("lobby");
  });

  it("goes past the steps still on screen when someone who has seen them all goes back", () => {
    ended(1);
    const last = commands.at(-1) as Command;
    const { epoch, id } = {
      epoch: 0,
      id: commandId(logIds({ setup, commands: commands.slice(0, -1) }).at(-1) as string, last),
    };
    hears({ type: "command", epoch, id, command: last });
    roomGoesBack();
    expect(useGame.getState()).toMatchObject({ step: null });
    expect(useGame.getState().state.result).not.toBeNull();
    expect(at()).toBe("game");
  });

  it("has everyone still in play go to the lobby with the room", () => {
    inRoom();
    roomGoesBack();
    expect(at()).toBe("lobby");
  });
});

describe("coming back to a campaign", () => {
  /** Held these there, then closed the tab: only the device remembers. */
  function leftWith(...rogues: string[]): void {
    inLobby();
    for (const rogue of rogues) takeRogue(rogue);
    leaveGame();
    sessionStorage.clear();
  }

  it("takes back the rogues the player had, but for those someone has taken since", () => {
    leftWith("whisper", "zara");
    inLobby(["zara"]);
    expect(useOnline.getState()).toMatchObject({ seats: ["whisper"], chosen: true });
    expect(useOnline.getState().seats).toEqual(["whisper"]);
  });

  it("takes back only those in the scenario being played, and else asks for a seat", () => {
    leftWith("lydia", "zara");
    inRoom();
    present();
    expect(useOnline.getState()).toMatchObject({ seats: ["lydia"], chosen: true });
    leaveGame();
    sessionStorage.clear();
    inRoom();
    present(["lydia"]);
    expect(useOnline.getState()).toMatchObject({ seats: [], chosen: false });
    expect(useUi.getState().system).toBe("players");
    // They take the one nobody has, not the one someone does, and go to the game when they say.
    takeRogue("lydia");
    takeRogue("spider");
    expect(useOnline.getState()).toMatchObject({ seats: ["spider"], chosen: true });
    expect(useUi.getState().system).toBe("players");
    dispatch({ type: "confirm" });
    expect(useUi.getState().system).toBeNull();
  });
});

describe("what a player is on", () => {
  const me: Player = {
    id: "me",
    who: "me",
    name: "Alex",
    seats: ["spider"],
    chosen: true,
    build: "",
  };
  const attention = () =>
    latest()
      .sent.map((data) => JSON.parse(data) as ClientMessage)
      .filter((message) => message.type === "attention");

  /** Pick lock, picked up and held over a room. */
  const heldOver = (cell: string): Taken => {
    const place = { at: "cell", cell } as const;
    const target = { key: cell, place, option: { id: `pickLock:${cell}` }, answer: null };
    return {
      source: { kind: "action", rogue: "spider", action: "pickLock" },
      targets: [target as Target],
      how: "drag",
      over: cell,
    };
  };

  it("is sent only while someone else is in the room, who is told it as they arrive", () => {
    inRoom();
    holdSeats(["spider"]);
    hears({ type: "presence", players: [me], you: "me" });
    useUi.setState({ shownRogue: "spider", taken: heldOver("B1") });
    expect(attention()).toEqual([]);

    const sarah: Player = { ...me, id: "sarah", name: "Sarah", seats: ["lydia"] };
    hears({ type: "presence", players: [me, sarah], you: "me" });
    const on = { kind: "location", cell: "B1" };
    expect(attention()).toEqual([{ type: "attention", rogue: "spider", on }]);

    // Alone again: nothing more is sent.
    hears({ type: "presence", players: [me], you: "me" });
    useUi.setState({ taken: heldOver("B2") });
    expect(attention()).toHaveLength(1);
  });

  it("says nothing of where the pointer or the cursor is", () => {
    useUi.setState({ taken: null });
    inRoom();
    holdSeats(["spider"]);
    const sarah: Player = { ...me, id: "sarah", name: "Sarah", seats: ["lydia"] };
    hears({ type: "presence", players: [me, sarah], you: "me" });
    useUi.setState({ shownRogue: "spider" });
    useUi.getState().setHover({ kind: "location", cell: "B1" });
    useUi.getState().setHover({ kind: "card", card: 3 });
    useUi.setState({
      cursor: { zone: "map", cell: "B2" },
      cursorVisible: true,
      pointing: "cursor",
    });
    // Picked up and over nothing yet: still nothing to say.
    useUi.setState({ taken: { ...heldOver("B1"), over: null } });
    expect(attention()).toEqual([]);
  });
});

describe("the place everyone in the room is at", () => {
  const example = findExample("Now", "step-threat");
  if (!example) throw new Error("No example");
  /** A round just ended: no enemy moves or attacks, the Alarm rises, then Spider's threat waits, then Lydia's. */
  const { setup, commands } = toReplay(runExample(example).game);
  const n = commands.length - 1;
  /** This tab comes into the room holding these seats, with everyone at this step. */
  function comes(seats: string[], step: number): void {
    // Nothing of the game is there before the room sends it.
    useGame.getState().loadReplay({ setup: { ...setup, seed: 7 }, commands: [] });
    openCampaign("K7QM");
    says(STAMP);
    hears({ type: "game", epoch: 0, stamp: STAMP, setup, commands, place: { n, step } });
    holdSeats(seats);
  }
  const waitsFor = () => {
    const { step } = useGame.getState();
    return step?.hold ? step.leader : null;
  };
  const places = () =>
    latest()
      .sent.map((data) => JSON.parse(data) as ClientMessage)
      .flatMap((m) => (m.type === "place" ? [m.place] : []));
  /** Lets the motion on screen end, then presses Continue. */
  function press(): void {
    vi.advanceTimersByTime(20_000);
    useGame.getState().acknowledge();
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is where a tab comes in, or comes back after a reload: at the step still waiting", () => {
    comes(["lydia"], 0);
    expect(waitsFor()).toBe("spider");
    // It is simply there: the game up to it isn't played as motion.
    expect(useGame.getState().transition).toBeNull();
    comes(["lydia"], 4);
    expect(waitsFor()).toBe("lydia");
    comes(["lydia"], 5);
    expect(useGame.getState().step).toBeNull();
    expect(useGame.getState().state.pending?.kind).toBe("action");
  });

  it("is moved on by the leader's press, said to the room once", () => {
    comes(["spider"], 0);
    press();
    expect(places()).toEqual([{ n, step: 4 }]);
    expect(waitsFor()).toBe("lydia");
    press();
    expect(places()).toHaveLength(1);
  });

  it("moves this screen when the leader's press arrives, and only then", () => {
    comes(["lydia"], 0);
    press();
    expect(waitsFor()).toBe("spider");
    hears({ type: "place", epoch: 1, place: { n, step: 4 } });
    expect(waitsFor()).toBe("spider");
    hears({ type: "place", epoch: 0, place: { n, step: 4 } });
    expect(waitsFor()).toBe("lydia");
  });

  it("comes back to the leader whose press never reached the room, to be pressed again", () => {
    comes(["spider"], 0);
    press();
    expect(waitsFor()).toBe("lydia");
    // The connection had died under it: the room never heard.
    latest().onclose?.({ code: 1006 });
    reconnect();
    says(STAMP);
    hears({
      type: "synced",
      epoch: 0,
      from: commands.length,
      commands: [],
      place: { n, step: 0 },
    });
    expect(waitsFor()).toBe("spider");
    press();
    expect(places()).toEqual([{ n, step: 4 }]);
  });

  it("goes on to where the others got while this one was away", () => {
    comes(["lydia"], 0);
    latest().onclose?.({ code: 1006 });
    reconnect();
    says(STAMP);
    const missed = { type: "synced", epoch: 0, from: commands.length, commands: [] } as const;
    hears({ ...missed, commands: [], place: { n, step: 4 } });
    expect(waitsFor()).toBe("lydia");
  });

  it("is said only once the room has the command it is in, and not at all if another took its place", () => {
    const last = commands[n];
    if (last?.type !== "choose") throw new Error("No end of the turn");
    const other: Command = { ...last, option: "draw" };
    for (const beaten of [false, true]) {
      useGame.getState().loadReplay({ setup: { ...setup, seed: 7 }, commands: [] });
      openCampaign("K7QM");
      says(STAMP);
      const before = commands.slice(0, n);
      hears({
        type: "game",
        epoch: 0,
        stamp: STAMP,
        setup,
        commands: before,
        place: { n, step: 0 },
      });
      holdSeats(["spider", "lydia"]);
      const ending = useGame.getState().state.pending?.options.find((o) => o.id === last.option);
      if (!ending) throw new Error("Lydia can't end the turn");
      useGame.getState().choose(ending);
      while (waitsFor() === null) press();
      press();
      expect(places()).toEqual([]);
      const command = beaten ? other : last;
      const id = commandId(logIds({ setup, commands: before })[n] as string, command);
      hears({ type: "command", epoch: 0, id, command });
      expect(places().length > 0).toBe(!beaten);
    }
  });

  it("can't be moved while offline", () => {
    comes(["spider"], 0);
    latest().onclose?.({ code: 1006 });
    press();
    expect(waitsFor()).toBe("spider");
  });
});

describe("a game that isn't the room's", () => {
  const example = findExample("Band", "full-turn");
  if (!example) throw new Error("No example");
  /** Spider's turn, with a card in hand that asks which room or enemy. Kyle, this player, and Sarah both hold Spider. */
  const { setup, commands } = toReplay(runExample(example).game);
  const base: Replay = { setup, commands };
  const last = (log: Replay) => logIds(log).at(-1) as string;
  const plus = (log: Replay, ...more: Command[]): Replay => ({
    setup: log.setup,
    commands: [...log.commands, ...more],
  });
  /** The room sends the whole of a game. */
  const sends = (log: Replay, epoch = 0) =>
    hears({
      type: "game",
      epoch,
      stamp: STAMP,
      ...structuredClone(log),
      place: { n: log.commands.length, step: 0 },
    });
  /** The room relays the last command of `log`, or tells this client it refused what ended with `id`. */
  const relays = (log: Replay, epoch = 0) =>
    hears({
      type: "command",
      epoch,
      id: last(log),
      command: log.commands.at(-1) as Command,
    });
  const refuses = (id: string | null, log: Replay, epoch = 0) =>
    hears({ type: "refused", epoch, last: last(log), id });
  const now = () => toReplay(useGame.getState().game);
  const option = (id: string) => {
    const found = useGame.getState().state.pending?.options.find((o) => o.id === id);
    if (!found) throw new Error(`Can't ${id}`);
    return found;
  };
  /** Everything said since the hello that is a change to the log. */
  const changes = () =>
    heard().filter((m) => ["command", "undo", "newGame", "finish"].includes(m.type));
  const hellos = () => heard().filter((m) => m.type === "hello");

  function comes(log = base): void {
    useGame.getState().loadReplay({ setup: { ...setup, seed: 7 }, commands: [] });
    openCampaign("K7QM");
    says(STAMP);
    sends(log);
    holdSeats(["spider"]);
  }
  const draw: Command = { type: "choose", player: "spider", option: "draw" };
  /** What Sarah does: it is hers that the room takes. */
  const hers = plus(base, draw);
  /** A command no engine accepts. */
  const nonsense: Command = { type: "choose", player: "spider", option: "nonsense" };

  it("drops both commands of a drag when another's beat the first, and gives the card back", () => {
    comes();
    const { state } = useGame.getState();
    const hand = [...(state.rogues[0]?.hand ?? [])];
    const aimed = hand
      .flatMap((card) => targetsOf(useGame.getState(), { kind: "card", card }))
      .find((target) => target.answer);
    if (!aimed) throw new Error("No card asks for a target");
    commit(aimed);
    const mine = now();
    const n = commands.length;
    expect(mine.commands).toHaveLength(n + 2);
    // Each says what it was made after: the second, the first.
    const ids = logIds(mine);
    expect(changes()).toMatchObject([
      { type: "command", after: ids[n], id: ids[n + 1] },
      { type: "command", after: ids[n + 1], id: ids[n + 2] },
    ]);
    relays(hers);
    expect(now()).toEqual(hers);
    refuses(ids[n + 1] as string, hers);
    refuses(ids[n + 2] as string, hers);
    expect(now()).toEqual(hers);
    expect(useGame.getState().state.rogues[0]?.hand).toEqual(expect.arrayContaining(hand));
    expect(hellos()).toHaveLength(1);
    // He plays on from there.
    useGame.getState().choose(option("draw"));
    expect(changes().at(-1)).toMatchObject({ after: last(hers), command: draw });
  });

  it("drops both of two answers when a teammate's beat the first, at a prompt several answer at once", () => {
    const three = { ...setup, seed: 3, rogues: ["spider", "lydia", "zara"] };
    const opening = { setup: three, commands: [] };
    comes(opening);
    holdSeats(["spider", "zara"]);
    const answers = useGame.getState().state.pending?.options ?? [];
    const keeps = (rogue: string) => {
      const found = answers.find((o) => o.player === rogue);
      if (!found) throw new Error(`Nothing for ${rogue}`);
      return found;
    };
    const lydias = new Game(three).state.pending?.options.find((o) => o.player === "lydia");
    useGame.getState().choose(keeps("spider"));
    useGame.getState().choose(keeps("zara"));
    const ids = logIds(now());
    expect(ids).toHaveLength(3);
    const beaten = plus(opening, { type: "choose", player: "lydia", option: lydias?.id ?? "" });
    relays(beaten);
    refuses(ids[1] as string, beaten);
    refuses(ids[2] as string, beaten);
    expect(now()).toEqual(beaten);
  });

  it("is corrected when a command beat an undo or a restart, whatever was played since", () => {
    for (const lost of ["undo", "newGame"] as const) {
      comes();
      useGame.getState()[lost]();
      const id = last(now());
      expect(changes().at(-1)).toMatchObject({ type: lost, after: last(base), id });
      relays(hers);
      refuses(id, hers);
      expect(now(), lost).toEqual(hers);
    }
  });

  it("is corrected when an undo or a restart beat a command", () => {
    const undone = { setup, commands: commands.slice(0, -1) };
    for (const won of [undone, { setup: { ...setup, seed: 9 }, commands: [] }]) {
      comes();
      useGame.getState().choose(option("draw"));
      const id = last(now());
      sends(won, 1);
      refuses(id, won, 1);
      expect(now()).toEqual(won);
      expect(hellos()).toHaveLength(1);
    }
  });

  it("is corrected by the refusal alone, when nothing else said a command never got there", () => {
    comes();
    useGame.getState().choose(option("draw"));
    refuses(last(now()), base);
    expect(now()).toEqual(base);
    // An answer to something long corrected touches nothing made since.
    useGame.getState().choose(option("draw"));
    const mine = now();
    refuses("another", base);
    expect(now()).toEqual(mine);
  });

  it("asks for the whole game, and takes no input until it has it", () => {
    const further = plus(hers, draw);
    const finds: [string, () => void][] = [
      ["a command that doesn't follow", () => relays(further)],
      ["a refusal on another log", () => refuses(null, further)],
    ];
    for (const [how, find] of finds) {
      comes();
      find();
      expect(hellos().at(-1), how).toMatchObject({ have: null, last: null, epoch: null });
      useGame.getState().choose(option("draw"));
      useGame.getState().undo();
      useGame.getState().newGame();
      finishScenario();
      expect(changes(), how).toEqual([]);
      expect(now(), how).toEqual(base);
      sends(further);
      expect(now(), how).toEqual(further);
      useGame.getState().undo();
      expect(changes().at(-1), how).toMatchObject({ type: "undo", after: last(further) });
    }
  });

  it("is healed on reconnecting, though it has as many commands as the room", () => {
    comes(plus(base, draw));
    latest().onclose?.({ code: 1006 });
    reconnect();
    says(STAMP);
    // It says which log it has, not only how long: the room answers with its own.
    expect(hellos()).toMatchObject([
      { have: commands.length + 1, last: last(plus(base, draw)), epoch: 0 },
    ]);
    const end = useGame.getState().game.state.pending?.options.find((o) => o.kind === "endTurn");
    if (!end) throw new Error("No end of the turn");
    const other = plus(base, { ...draw, option: end.id });
    sends(other);
    expect(now()).toEqual(other);
    expect(useOnline.getState()).toMatchObject({ connection: "online", divergence: null });
  });

  it("cuts back a log no engine plays, on coming in, reloading or reconnecting, and takes no input until then", () => {
    const poisoned = plus(base, nonsense, draw);
    const cut = {
      type: "undo",
      epoch: 0,
      after: last(poisoned),
      id: last(base),
      keep: commands.length,
    };
    const heals = () => {
      expect(useOnline.getState().divergence).toMatch(/diverged/);
      const said = changes().length;
      expect(changes().at(-1)).toMatchObject(cut);
      useGame.getState().choose(option("draw"));
      useGame.getState().undo();
      expect(changes()).toHaveLength(said);
      sends(base, 1);
      expect(now()).toEqual(base);
      expect(useOnline.getState().divergence).toBeNull();
      useGame.getState().choose(option("draw"));
      expect(changes().at(-1)).toMatchObject({ type: "command", epoch: 1, after: last(base) });
    };
    // Coming in, which is what a reload does.
    comes(poisoned);
    heals();
    // In play: first the whole game, in case it is only this client's that is wrong.
    comes();
    relays(plus(base, nonsense));
    expect(changes()).toEqual([]);
    expect(hellos().at(-1)).toMatchObject({ have: null });
    sends(poisoned);
    heals();
    // The connection dropped before the cut reached the room.
    comes(poisoned);
    latest().onclose?.({ code: 1006 });
    reconnect();
    says(STAMP);
    const place = { n: poisoned.commands.length, step: 0 };
    hears({ type: "synced", epoch: 0, from: poisoned.commands.length, commands: [], place });
    expect(hellos().at(-1)).toMatchObject({ have: null });
    sends(poisoned);
    heals();
  });

  it("asks how the lobby stands when a start is refused on another one", () => {
    inLobby();
    hears({ type: "refused", epoch: 4, last: null, id: "start" });
    expect(hellos()).toHaveLength(1);
    hears({ type: "refused", epoch: 6, last: null, id: "start" });
    expect(hellos()).toHaveLength(2);
  });
});

describe("a scenario begun on another version", () => {
  /** Opens it once more after the reload that comes first, in case the page is the older one. */
  function opened(playing = 0): void {
    openCampaign("K7QM");
    says("another", playing);
    openCampaign("K7QM");
    says("another", playing);
  }

  it("reloads the page once, to have the newest version, and then says so", () => {
    const reload = vi.mocked(location.reload).mockClear();
    openCampaign("K7QM");
    says("another");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(useOnline.getState().outdated).toBeNull();
    openCampaign("K7QM");
    says("another");
    expect(reload).toHaveBeenCalledTimes(1);
    expect(useOnline.getState().outdated).toEqual({ playing: 0 });
  });

  it("is never joined, and stays closed when the tab would reconnect", () => {
    opened(2);
    expect(said()).toEqual([]);
    expect(latest().closed).toBe(true);
    expect(useOnline.getState()).toMatchObject({ room: "K7QM", outdated: { playing: 2 } });
    const made = sockets.length;
    reconnect();
    expect(sockets).toHaveLength(made);
  });

  it("says so too in a lobby where someone starts one, once the page has reloaded for it", () => {
    const reload = vi.mocked(location.reload).mockClear();
    const { setup, commands } = toReplay(new Game({ seed: 1, rogues: ["spider"] }));
    const starts = () =>
      hears({
        type: "game",
        epoch: 5,
        stamp: "another",
        setup,
        commands,
        place: { n: 0, step: 0 },
      });
    inLobby(["spider"]);
    starts();
    expect(reload).toHaveBeenCalledTimes(1);
    inLobby(["spider"]);
    starts();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(latest().closed).toBe(true);
    expect(useOnline.getState().outdated).toEqual({ playing: 1 });
  });

  it("is ended by confirm when nobody is playing it, which goes to the lobby", () => {
    opened();
    dispatch({ type: "confirm" });
    says("another");
    expect(said()).toEqual(["finish", "hello"]);
    hears({ type: "lobby", epoch: 1, book: { page: "jailbreak", open: true }, tales: [] });
    expect(useOnline.getState()).toMatchObject({ at: "lobby", outdated: null });
  });

  it("isn't ended under someone who began playing it meanwhile", () => {
    opened();
    dispatch({ type: "confirm" });
    says("another", 1);
    expect(said()).toEqual([]);
    expect(useOnline.getState().outdated).toEqual({ playing: 1 });
  });

  it("is left for the title screen by back or Esc, and by confirm while others play it", () => {
    for (const type of ["confirm", "back", "systemMenu"] as const) {
      opened(1);
      dispatch({ type: "endTurn" });
      expect(useOnline.getState().outdated, type).not.toBeNull();
      dispatch({ type });
      expect(useOnline.getState(), type).toMatchObject({ room: null, outdated: null });
      expect(useGame.getState().source, type).toBe("none");
      expect(useUi.getState().system, type).toBeNull();
      expect(location.search, type).toBe("");
    }
  });
});

describe("a campaign that is gone", () => {
  it("sends its players to the title screen, which says it was deleted", () => {
    inRoom();
    present();
    expect(useUi.getState().system).toBe("players");
    latest().onclose?.({ code: CLOSE_DELETED });
    expect(useGame.getState().source).toBe("none");
    expect(useUi.getState()).toMatchObject({
      system: null,
      title: "menu",
      titleNotice: "The campaign K7QM was deleted.",
    });
    expect(location.search).toBe("");
  });

  it("says there is no such campaign when the code names none", () => {
    openCampaign("K7QM");
    latest().onclose?.({ code: CLOSE_NO_ROOM });
    expect(useUi.getState().titleNotice).toBe("There is no campaign K7QM.");
  });
});

describe("asking before deleting, on the title screen", () => {
  it("goes back to the list on Esc, and from there to the choices", () => {
    useUi.getState().setTitle("join");
    useUi.getState().setDeleting({
      code: "K7QM",
      stamp: STAMP,
      scenario: "jailbreak",
      rogues: ["spider"],
      round: 1,
      finished: false,
      players: [],
      people: [],
      lastPlayed: 0,
    });
    dispatch({ type: "systemMenu" });
    expect(useUi.getState()).toMatchObject({ title: "join", deleting: null });
    dispatch({ type: "systemMenu" });
    expect(useUi.getState().title).toBe("menu");
  });
});
