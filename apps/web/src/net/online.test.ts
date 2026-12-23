/** A tab arriving in a room, and being sent away from one, over a stand-in for the browser's WebSocket. */
import { Game, toReplay } from "@rogues/engine";
import {
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type Player,
  type ServerMessage,
} from "@rogues/server/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STAMP } from "../build.ts";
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
  hears({ type: "game", epoch: 0, setup, commands });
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
    hears({ type: "game", epoch: 0, setup, commands });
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
