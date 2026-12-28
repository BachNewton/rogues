/** The list of campaigns and the rooms they are in, through the Worker's own routes, on a stand-in for its runtime. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Lobby } from "./lobby.ts";
import { CLOSE_DELETED, CLOSE_NO_ROOM, type RoomSummary, type ServerMessage } from "./protocol.ts";
import { Room } from "./room.ts";
import { FakeSocket, FakeState, stateOf } from "./testing/workers.ts";
import worker, { type Env } from "./worker.ts";

/** The site: its Worker, the list of campaigns, and every room asked for so far. */
function site() {
  const rooms = new Map<string, { room: Room; state: FakeState }>();
  let lobby: Lobby;
  const at = (code: string) => {
    const known = rooms.get(code);
    if (known) return known;
    const state = new FakeState();
    const made = { state, room: new Room(stateOf(state), env) };
    rooms.set(code, made);
    return made;
  };
  const env = {
    LOBBY: { getByName: () => lobby },
    ROOMS: { getByName: (code: string) => at(code).room },
  } as unknown as Env;
  lobby = new Lobby(stateOf(new FakeState()), env);

  const request = (method: string, path: string) =>
    worker.fetch?.(
      new Request(`http://localhost${path}`, { method }) as Parameters<typeof worker.fetch>[0],
      env,
    ) as Promise<Response>;

  const list = async (path = "") =>
    (await (await request("GET", `/api/rooms${path}`)).json()) as RoomSummary[];
  /** Makes a campaign, in its lobby. */
  const make = async () =>
    ((await (await request("POST", "/api/rooms")).json()) as { code: string }).code;

  return {
    at,
    lobby,
    request,
    list,
    /** The codes of the campaigns someone is in. */
    occupied: async () => (await list()).map((r) => r.code),
    /** Those listed for a device that remembers these. */
    listedFor: async (...codes: string[]) => (await list(`?codes=${codes}`)).map((r) => r.code),
    make,
    /** Connects to a room; the server's end of the connection. */
    async connect(code: string): Promise<FakeSocket> {
      await at(code).room.fetch();
      return lastPair[1] as FakeSocket;
    },
    /** Says something to a room on a connection. */
    say: (code: string, ws: FakeSocket, message: unknown) =>
      at(code).room.webSocketMessage(ws as unknown as WebSocket, JSON.stringify(message)),
  };
}

type Site = ReturnType<typeof site>;

/** Begins a scenario from the lobby, on this version. */
const start = (the: Site, code: string, ws: FakeSocket, stamp = "now", epoch = 0) =>
  the.say(code, ws, {
    type: "start",
    epoch,
    stamp,
    setup: { seed: 1, scenario: "jailbreak", rogues: ["spider", "lydia"] },
    status: { round: 1, done: null },
  });

/** A campaign with a scenario begun by one player, and their connection. */
async function begun(the: Site, stamp = "now") {
  const code = await the.make();
  const ws = await the.connect(code);
  await the.say(code, ws, HELLO);
  await start(the, code, ws, stamp);
  return { code, ws };
}

const HELLO = {
  type: "hello",
  have: null,
  epoch: null,
  who: "alex",
  name: "Alex",
  seats: ["spider"],
  chosen: true,
  build: "abc",
};

/** The last pair of ends made for a connection: the client's, then the server's. */
let lastPair: FakeSocket[] = [];

beforeEach(() => {
  vi.stubGlobal(
    "WebSocketPair",
    class {
      0 = new FakeSocket();
      1 = new FakeSocket();
      constructor() {
        lastPair = [this[0], this[1]];
      }
    },
  );
  // Node's Response refuses the status of an accepted upgrade.
  vi.stubGlobal(
    "Response",
    class extends Response {
      constructor(body?: BodyInit | null, init?: ResponseInit) {
        super(body, init?.status === 101 ? {} : init);
      }
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("the list of campaigns", () => {
  it("has those someone is in, then those the device names", async () => {
    const the = site();
    const busy = await the.make();
    const left = await the.make();
    expect(await the.occupied()).toEqual([]);
    const ws = await the.connect(busy);
    await the.say(busy, ws, HELLO);
    expect(await the.occupied()).toEqual([busy]);
    expect(await the.listedFor(left, "ZZZZ")).toEqual([busy, left]);
    expect(await the.listedFor(left, busy)).toEqual([busy, left]);
  });

  it("says how far each is, who has played it, and with which rogues", async () => {
    const the = site();
    const { code, ws } = await begun(the);
    expect((await the.list())[0]).toMatchObject({
      code,
      stamp: "now",
      scenario: "jailbreak",
      round: 1,
      finished: false,
      rogues: ["spider", "lydia"],
      people: [{ who: "alex", name: "Alex" }],
    });
    await the.at(code).room.webSocketClose(ws as unknown as WebSocket, 1000, "");
    expect(await the.occupied()).toEqual([]);
    expect((await the.list(`?codes=${code}`))[0]).toMatchObject({ players: [], round: 1 });
  });
});

describe("a connection to a room", () => {
  it("hears its scenario's stamp and how many play it first, and joins only once it says hello", async () => {
    const the = site();
    const { code } = await begun(the, "older");
    const ws = await the.connect(code);
    expect(ws.sent).toEqual([{ type: "stamp", stamp: "older", epoch: 1, playing: 1 }]);
    expect((await the.list())[0]?.players).toHaveLength(1);
    await the.say(code, ws, { ...HELLO, who: "sarah", name: "Sarah" });
    expect(ws.sent.map((m) => m.type)).toEqual(["stamp", "game", "presence"]);
    expect((await the.list())[0]?.players.map((p) => p.name)).toEqual(["Alex", "Sarah"]);
  });
});

describe("a campaign's lobby", () => {
  /** A lobby with two players in it, who have heard nothing since. */
  async function two() {
    const the = site();
    const code = await the.make();
    const [alex, sarah] = [await the.connect(code), await the.connect(code)];
    await the.say(code, alex, HELLO);
    await the.say(code, sarah, { ...HELLO, who: "sarah", name: "Sarah", seats: ["zara"] });
    const quiet = () => {
      alex.sent.length = 0;
      sarah.sent.length = 0;
    };
    const say = (ws: FakeSocket, message: unknown) => the.say(code, ws, message);
    const types = (ws: FakeSocket) => ws.sent.map((m) => m.type);
    quiet();
    return { ...the, the, code, alex, sarah, say, quiet, types };
  }
  const command = (n: number, epoch: number, status: unknown) => ({
    type: "command",
    epoch,
    n,
    command: { type: "choose" },
    status,
  });

  it("shows everyone the storybook as anyone leaves it, and whoever comes later", async () => {
    const { code, alex, sarah, say, connect } = await two();
    const book = { page: "jailbreak", open: false };
    await say(sarah, { type: "book", book });
    for (const ws of [alex, sarah])
      expect(ws.sent).toEqual([{ type: "lobby", epoch: 0, book, tales: [] }]);
    const late = await connect(code);
    await say(late, HELLO);
    expect(late.sent.map((m) => m.type)).toEqual(["stamp", "lobby", "presence"]);
    expect(late.sent[1]).toMatchObject({ book });
  });

  it("begins one scenario when two press Start at once, and turns no page under it", async () => {
    const { the, code, alex, sarah, say, types } = await two();
    await start(the, code, alex);
    await start(the, code, sarah);
    await say(sarah, { type: "book", book: { page: null, open: true } });
    expect(types(alex)).toEqual(["game", "presence"]);
    expect(sarah.sent[0]).toMatchObject({ type: "game", epoch: 1, stamp: "now", commands: [] });
    // Zara isn't in it: whoever held her is watching.
    const { players } = sarah.sent[1] as Extract<ServerMessage, { type: "presence" }>;
    expect(players.map((p) => [p.name, p.seats, p.chosen])).toEqual([
      ["Alex", ["spider"], true],
      ["Sarah", [], true],
    ]);
  });

  it("has everyone back when a scenario is over, with what came of it on its page", async () => {
    const { the, code, alex, sarah, say, quiet, list, at } = await two();
    await start(the, code, alex);
    await say(sarah, { type: "seats", name: "Sarah", seats: ["lydia"] });
    await say(alex, command(0, 1, { round: 6, done: ["escape"] }));
    quiet();
    await say(alex, { type: "finish", epoch: 1 });
    await say(sarah, { type: "finish", epoch: 1 });
    for (const ws of [alex, sarah]) {
      expect(ws.sent).toHaveLength(1);
      expect(ws.sent[0]).toMatchObject({
        type: "lobby",
        epoch: 2,
        book: { page: "jailbreak", open: true },
        tales: [
          {
            scenario: "jailbreak",
            rogues: ["spider", "lydia"],
            people: [
              { who: "alex", name: "Alex" },
              { who: "sarah", name: "Sarah" },
            ],
            done: ["escape"],
          },
        ],
      });
    }
    expect((await list())[0]).toMatchObject({ stamp: null, round: null, finished: true });
    // Nothing of its log is left for the next one.
    quiet();
    await start(the, code, alex, "now", 2);
    expect(alex.sent[0]).toMatchObject({ type: "game", epoch: 3, commands: [] });
    // And the next one's is its own, cut back or picked up after the room has slept.
    await say(alex, command(0, 3, { round: 1, done: null }));
    await say(alex, { ...command(1, 3, { round: 1, done: null }), command: { type: "second" } });
    await say(alex, { type: "undo", epoch: 3, n: 2, keep: 1, status: { round: 1, done: null } });
    expect(alex.sent.findLast((m) => m.type === "game")).toMatchObject({
      epoch: 4,
      commands: [{ type: "choose" }],
    });
    const woken = new Room(stateOf(at(code).state), {} as Env);
    expect(woken).toMatchObject({ length: 1 });
  });

  it("keeps the players and the tales when a scenario begun on another version is ended", async () => {
    const the = site();
    const { code, ws } = await begun(the, "older");
    await the.say(code, ws, command(0, 1, { round: 3, done: null }));
    await the.at(code).room.webSocketClose(ws as unknown as WebSocket, 1000, "");
    // From a client that can't join it: before any hello.
    const newer = await the.connect(code);
    await the.say(code, newer, { type: "finish", epoch: 1 });
    await the.say(code, newer, HELLO);
    expect(newer.sent.map((m) => m.type)).toEqual(["stamp", "lobby", "presence"]);
    expect(newer.sent[1]).toMatchObject({ tales: [], book: { page: "jailbreak", open: true } });
    expect((await the.list())[0]).toMatchObject({ stamp: null, finished: false });
  });

  it("is there after the room has slept", async () => {
    const { code, at, alex, say } = await two();
    await say(alex, { type: "book", book: { page: "jailbreak", open: false } });
    const woken = new Room(stateOf(at(code).state), {} as Env);
    expect(woken).toMatchObject({ campaign: { book: { page: "jailbreak", open: false } } });
  });
});

describe("the place everyone in a room is at", () => {
  /** A room with two players in it, and what the second has heard since. */
  async function two() {
    const the = site();
    const { code, ws: leader } = await begun(the);
    const other = await the.connect(code);
    await the.say(code, other, { ...HELLO, seats: ["lydia"] });
    other.sent.length = 0;
    leader.sent.length = 0;
    const press = (n: number, step: number, epoch = 1) =>
      the.say(code, leader, { type: "place", epoch, place: { n, step } });
    const command = (n: number) =>
      the.say(code, leader, {
        type: "command",
        epoch: 1,
        n,
        command: { type: "choose" },
        status: { round: 1, done: null },
      });
    /** What a player who arrives now is told. */
    const arrives = async (have: number | null = null, epoch: number | null = null) => {
      const ws = await the.connect(code);
      await the.say(code, ws, { ...HELLO, have, epoch });
      return ws.sent.find((m) => m.type === "game" || m.type === "synced");
    };
    await command(0);
    leader.sent.length = 0;
    other.sent.length = 0;
    return { ...the, code, leader, other, press, command, arrives };
  }

  it("goes to everyone else with a leader's press, and to whoever arrives later", async () => {
    const { leader, other, press, command, arrives } = await two();
    expect(await arrives()).toMatchObject({ place: { n: 0, step: 0 } });
    await command(1);
    other.sent.length = 0;
    leader.sent.length = 0;
    await press(1, 3);
    expect(other.sent).toEqual([{ type: "place", epoch: 1, place: { n: 1, step: 3 } }]);
    expect(leader.sent).toEqual([]);
    expect(await arrives()).toMatchObject({ type: "game", place: { n: 1, step: 3 } });
    expect(await arrives(1, 1)).toMatchObject({ type: "synced", place: { n: 1, step: 3 } });
  });

  it("never goes back, nor moves for a press that a command or an undo overtook", async () => {
    const { code, leader, other, press, command, say, arrives } = await two();
    await command(1);
    await press(1, 3);
    other.sent.length = 0;
    await press(1, 3);
    await press(1, 2);
    await press(0, 9);
    await command(2);
    await press(1, 4);
    expect(other.sent.map((m) => m.type)).toEqual(["command"]);
    // Nobody has been moved on in the new command yet.
    expect(await arrives()).toMatchObject({ place: { n: 1, step: 3 } });
    await say(code, leader, {
      type: "undo",
      epoch: 1,
      n: 3,
      keep: 2,
      status: { round: 1, done: null },
    });
    await press(1, 5);
    expect(await arrives()).toMatchObject({ epoch: 2, place: { n: 2, step: 0 } });
  });

  it("is kept by the room itself: it is there after the room has slept", async () => {
    const { code, at, press, command } = await two();
    await command(1);
    await press(1, 2);
    const woken = new Room(stateOf(at(code).state), {} as Env);
    expect(woken).toMatchObject({ campaign: { game: { place: { n: 1, step: 2 } } } });
  });
});

describe("deleting a campaign", () => {
  it("removes what it stored and its listing, and leaves the others", async () => {
    const { make, at, request, listedFor } = site();
    const gone = await make();
    const kept = await make();
    expect((await request("DELETE", `/api/rooms/${gone}`)).status).toBe(204);
    expect(await listedFor(gone, kept)).toEqual([kept]);
    expect(at(gone).state.tables()).toEqual([]);
    expect(at(kept).state.tables()).not.toEqual([]);
  });

  it("tells everyone in it why their connection closed", async () => {
    const { make, connect, say, request } = site();
    const code = await make();
    const sockets = [await connect(code), await connect(code)];
    for (const ws of sockets) await say(code, ws, HELLO);
    await request("DELETE", `/api/rooms/${code}`);
    expect(sockets.map((ws) => ws.closed?.code)).toEqual([CLOSE_DELETED, CLOSE_DELETED]);
  });

  it("leaves a code that names no room, whatever arrives late", async () => {
    const { make, at, connect, say, request, listedFor, list, lobby } = site();
    const code = await make();
    const ws = await connect(code);
    await say(code, ws, HELLO);
    const [summary] = await list();
    await request("DELETE", `/api/rooms/${code}`);
    // The closing connection's own events, a last command, and an update already on its way to the list.
    await say(code, ws, { type: "command", epoch: 0, n: 0, command: {}, status: {} });
    await at(code).room.webSocketClose(ws as unknown as WebSocket, CLOSE_DELETED, "");
    await lobby.update(summary as RoomSummary);
    expect(await listedFor(code)).toEqual([]);
    expect((await connect(code)).closed?.code).toBe(CLOSE_NO_ROOM);
  });

  it("does nothing, and is no failure, when the campaign is gone already", async () => {
    const { make, request, listedFor } = site();
    const code = await make();
    await request("DELETE", `/api/rooms/${code}`);
    expect((await request("DELETE", `/api/rooms/${code}`)).status).toBe(204);
    expect((await request("DELETE", "/api/rooms/nope")).status).toBe(404);
    expect((await request("GET", `/api/rooms/${code}`)).status).toBe(405);
    expect(await listedFor(code)).toEqual([]);
  });
});
