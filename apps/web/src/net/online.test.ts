/** A tab arriving in a room, and being sent away from one, over a stand-in for the browser's WebSocket. */
import { type Command, Game, toReplay } from "@rogues/engine";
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
import { joinGame, leaveGame, newGame } from "../ui/rooms.ts";
import { useUi } from "../ui/store.ts";
import { holdSeats, reconnect, useOnline } from "./online.ts";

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
  const page = { href: "http://localhost/", search: "", protocol: "http:", host: "localhost" };
  const go = (_: unknown, __: unknown, url: URL) =>
    Object.assign(page, { href: url.href, search: url.search });
  const listens = { addEventListener() {}, querySelector: () => null };
  vi.stubGlobal("window", listens);
  vi.stubGlobal("document", listens);
  vi.stubGlobal("location", page);
  vi.stubGlobal("history", { pushState: go, replaceState: go });
  vi.stubGlobal("WebSocket", FakeWebSocket);
  return { sockets };
});

const latest = () => sockets.at(-1) as (typeof sockets)[number];
const hears = (message: ServerMessage) => latest().onmessage?.({ data: JSON.stringify(message) });
const said = () => latest().sent.map((data) => (JSON.parse(data) as ClientMessage).type);

/** In the room K7QM, with its game on screen. */
function inRoom(): void {
  joinGame("K7QM");
  hears({ type: "stamp", stamp: STAMP });
  const { setup, commands } = toReplay(new Game({ seed: 1, rogues: ["spider", "lydia"] }));
  hears({ type: "game", epoch: 0, setup, commands, place: { n: 0, step: 0 } });
}

afterEach(() => leaveGame());

describe("a game made on this version", () => {
  it("is joined once the room has said its stamp", () => {
    joinGame("K7QM");
    expect(said()).toEqual([]);
    inRoom();
    expect(said()[0]).toBe("hello");
    expect(useOnline.getState()).toMatchObject({ connection: "online", outdated: false });
  });
});

describe("a new game", () => {
  it("puts its maker on the seats holding nothing, and confirm takes them all once the room has answered", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ code: "K7QM" }));
    await newGame(["spider", "lydia"]);
    expect(useUi.getState().system).toBe("players");
    dispatch({ type: "confirm" });
    expect(useOnline.getState()).toMatchObject({ connection: "connecting", seats: [] });
    hears({ type: "stamp", stamp: STAMP });
    const { setup, commands } = toReplay(new Game({ seed: 1, rogues: ["spider", "lydia"] }));
    hears({ type: "game", epoch: 0, setup, commands, place: { n: 0, step: 0 } });
    expect(useOnline.getState()).toMatchObject({ connection: "online", chosen: false });
    dispatch({ type: "confirm" });
    expect(useOnline.getState().seats).toEqual(["spider", "lydia"]);
    dispatch({ type: "systemMenu" });
    expect(useUi.getState().system).toBeNull();
  });
});

describe("what a player is on", () => {
  const me: Player = { id: "me", name: "Alex", seats: ["spider"], chosen: true, build: "" };
  const attention = () =>
    latest()
      .sent.map((data) => JSON.parse(data) as ClientMessage)
      .filter((message) => message.type === "attention");

  it("is sent only while someone else is in the room, who is told it as they arrive", () => {
    inRoom();
    holdSeats(["spider"]);
    hears({ type: "presence", players: [me], you: "me" });
    useUi.setState({ shownRogue: "spider" });
    useUi.getState().setHover({ kind: "location", cell: "B1" });
    expect(attention()).toEqual([]);

    const sarah: Player = { ...me, id: "sarah", name: "Sarah", seats: ["lydia"] };
    hears({ type: "presence", players: [me, sarah], you: "me" });
    const on = { target: { kind: "location", cell: "B1" }, how: "point" };
    expect(attention()).toEqual([{ type: "attention", rogue: "spider", on }]);

    // Alone again: nothing more is sent.
    hears({ type: "presence", players: [me], you: "me" });
    useUi.getState().setHover({ kind: "location", cell: "B2" });
    expect(attention()).toHaveLength(1);
  });
});

describe("the place everyone in the room is at", () => {
  const example = findExample("Now", "step-encounter");
  if (!example) throw new Error("No example");
  /** A round just ended: no enemy moves or attacks, the Alarm rises, then Spider's encounter waits, then Lydia's. */
  const { setup, commands } = toReplay(runExample(example).game);
  const n = commands.length - 1;
  /** This tab comes into the room holding these seats, with everyone at this step. */
  function comes(seats: string[], step: number): void {
    // Nothing of the game is there before the room sends it.
    useGame.getState().loadReplay({ setup: { ...setup, seed: 7 }, commands: [] });
    joinGame("K7QM");
    hears({ type: "stamp", stamp: STAMP });
    hears({ type: "game", epoch: 0, setup, commands, place: { n, step } });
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
    hears({ type: "stamp", stamp: STAMP });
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
    hears({ type: "stamp", stamp: STAMP });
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
      joinGame("K7QM");
      hears({ type: "stamp", stamp: STAMP });
      const before = commands.slice(0, n);
      hears({ type: "game", epoch: 0, setup, commands: before, place: { n, step: 0 } });
      holdSeats(["spider", "lydia"]);
      const ending = useGame.getState().state.pending?.options.find((o) => o.id === last.option);
      if (!ending) throw new Error("Lydia can't end the turn");
      useGame.getState().choose(ending);
      while (waitsFor() === null) press();
      press();
      expect(places()).toEqual([]);
      hears({ type: "command", epoch: 0, n, command: beaten ? other : last });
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

describe("a game made on another version", () => {
  it("is never joined, and stays closed when the tab would reconnect", () => {
    joinGame("K7QM");
    hears({ type: "stamp", stamp: "another" });
    expect(said()).toEqual([]);
    expect(latest().closed).toBe(true);
    expect(useOnline.getState()).toMatchObject({ room: "K7QM", outdated: true });
    const made = sockets.length;
    reconnect();
    expect(sockets).toHaveLength(made);
  });

  it("is left for the title screen by its button, confirm, back or Esc", () => {
    for (const type of ["confirm", "back", "systemMenu"] as const) {
      joinGame("K7QM");
      hears({ type: "stamp", stamp: "another" });
      dispatch({ type: "endTurn" });
      expect(useOnline.getState().outdated, type).toBe(true);
      dispatch({ type });
      expect(useOnline.getState(), type).toMatchObject({ room: null, outdated: false });
      expect(useGame.getState().source, type).toBe("none");
      expect(useUi.getState().system, type).toBeNull();
      expect(location.search, type).toBe("");
    }
  });
});

describe("a game that is gone", () => {
  it("sends its players to the title screen, which says it was deleted", () => {
    inRoom();
    expect(useUi.getState().system).toBe("players");
    latest().onclose?.({ code: CLOSE_DELETED });
    expect(useGame.getState().source).toBe("none");
    expect(useUi.getState()).toMatchObject({
      system: null,
      title: "menu",
      titleNotice: "The game K7QM was deleted.",
    });
    expect(location.search).toBe("");
  });

  it("says there is no such game when the code names none", () => {
    joinGame("K7QM");
    latest().onclose?.({ code: CLOSE_NO_ROOM });
    expect(useUi.getState().titleNotice).toBe("There is no game K7QM.");
  });
});

describe("asking before deleting, on the title screen", () => {
  it("goes back to the list on Esc, and from there to the two choices", () => {
    useUi.getState().setTitle("join");
    useUi.getState().setDeleting({
      code: "K7QM",
      stamp: STAMP,
      rogues: ["spider"],
      round: 1,
      over: false,
      players: [],
      lastPlayed: 0,
      played: true,
    });
    dispatch({ type: "systemMenu" });
    expect(useUi.getState()).toMatchObject({ title: "join", deleting: null });
    dispatch({ type: "systemMenu" });
    expect(useUi.getState().title).toBe("menu");
  });
});
