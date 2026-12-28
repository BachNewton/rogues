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
import { pressRogue, takeRogue } from "../ui/lobby.ts";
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
  hears({ type: "stamp", stamp, epoch: 0, playing });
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
    // Nothing to play on that page: it can't be chosen.
    dispatch({ type: "confirm" });
    expect(useOnline.getState().book).toEqual({ page: "next", open: true });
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

  it("has room for four rogues, whoever takes them", () => {
    inLobby(["spider", "lydia"], ["zara"]);
    takeRogue("falo");
    takeRogue("grav");
    expect(useOnline.getState().seats).toEqual(["falo"]);
  });

  it("is where everyone goes from a scenario that is over", () => {
    inRoom();
    finishScenario();
    expect(heard().at(-1)).toEqual({ type: "finish", epoch: 0 });
    const tale = { scenario: "jailbreak", at: 0, rogues: ["spider"], people: [], done: [] };
    const book = { page: "jailbreak", open: true };
    hears({ type: "lobby", epoch: 1, book, tales: [tale] });
    expect(useOnline.getState()).toMatchObject({ at: "lobby", tales: [tale] });
    expect(useUi.getState().system).toBeNull();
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
