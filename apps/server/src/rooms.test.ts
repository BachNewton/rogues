/** The list of games and the rooms in it, through the Worker's own routes, on a stand-in for its runtime. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LISTED_FOR_MS, Lobby } from "./lobby.ts";
import { CLOSE_DELETED, CLOSE_NO_ROOM, type HostRequest, type RoomSummary } from "./protocol.ts";
import { Room } from "./room.ts";
import { FakeSocket, FakeState, stateOf } from "./testing/workers.ts";
import worker, { type Env } from "./worker.ts";

/** The site: its Worker, the list of games, and every room asked for so far. */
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

  const request = (method: string, path: string, body?: unknown) =>
    worker.fetch?.(
      new Request(`http://localhost${path}`, {
        method,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }) as Parameters<typeof worker.fetch>[0],
      env,
    ) as Promise<Response>;

  return {
    at,
    lobby,
    request,
    list: async () => (await (await request("GET", "/api/rooms")).json()) as RoomSummary[],
    codes: async () =>
      ((await (await request("GET", "/api/rooms")).json()) as RoomSummary[]).map((r) => r.code),
    /** Makes a game, with one command played unless told otherwise. */
    async make(stamp: string, commands: unknown[] = [{ type: "choose" }]): Promise<string> {
      const game = {
        stamp,
        setup: { seed: 1, rogues: ["spider", "lydia"] },
        commands,
        status: { round: 1, over: false },
      } as unknown as HostRequest;
      const response = await request("POST", "/api/rooms", game);
      return ((await response.json()) as { code: string }).code;
    },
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

const HELLO = {
  type: "hello",
  have: null,
  epoch: null,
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

describe("the list of games", () => {
  it("carries the stamp of the client that made each game", async () => {
    const { make, list } = site();
    await make("one");
    await make("two");
    expect((await list()).map((r) => r.stamp).sort()).toEqual(["one", "two"]);
  });

  it("lists games someone is in first, then those left, and never one left unplayed", async () => {
    const { make, connect, say, codes } = site();
    const busy = await make("now");
    const left = await make("now");
    await make("now", []);
    const ws = await connect(busy);
    await say(busy, ws, HELLO);
    expect(await codes()).toEqual([busy, left]);
  });

  it("drops a game nobody has played for two weeks", async () => {
    const { make, codes } = site();
    vi.useFakeTimers({ toFake: ["Date"] });
    const code = await make("now");
    vi.setSystemTime(Date.now() + LISTED_FOR_MS - 1000);
    expect(await codes()).toEqual([code]);
    vi.setSystemTime(Date.now() + 2000);
    expect(await codes()).toEqual([]);
  });

  it("refuses a game with no stamp", async () => {
    const { request, codes } = site();
    const setup = { seed: 1, rogues: ["spider"] };
    const body = { setup, commands: [], status: { round: 1, over: false } };
    expect((await request("POST", "/api/rooms", body)).status).toBe(400);
    expect(await codes()).toEqual([]);
  });
});

describe("a connection to a room", () => {
  it("hears the room's stamp first, and joins only once it says hello", async () => {
    const { make, connect, say, list } = site();
    const code = await make("older");
    const ws = await connect(code);
    expect(ws.sent).toEqual([{ type: "stamp", stamp: "older" }]);
    expect((await list())[0]?.players).toEqual([]);
    await say(code, ws, HELLO);
    expect(ws.sent.map((m) => m.type)).toEqual(["stamp", "game", "presence"]);
    expect((await list())[0]?.players.map((p) => p.name)).toEqual(["Alex"]);
  });
});

describe("deleting a game", () => {
  it("removes what it stored and its listing, and leaves the others", async () => {
    const { make, at, request, codes } = site();
    const gone = await make("now");
    const kept = await make("now");
    expect((await request("DELETE", `/api/rooms/${gone}`)).status).toBe(204);
    expect(await codes()).toEqual([kept]);
    expect(at(gone).state.tables()).toEqual([]);
    expect(at(kept).state.tables()).not.toEqual([]);
  });

  it("tells everyone in it why their connection closed", async () => {
    const { make, connect, say, request } = site();
    const code = await make("now");
    const sockets = [await connect(code), await connect(code)];
    for (const ws of sockets) await say(code, ws, HELLO);
    await request("DELETE", `/api/rooms/${code}`);
    expect(sockets.map((ws) => ws.closed?.code)).toEqual([CLOSE_DELETED, CLOSE_DELETED]);
  });

  it("leaves a code that names no room, whatever arrives late", async () => {
    const { make, at, connect, say, request, codes, list, lobby } = site();
    const code = await make("now");
    const ws = await connect(code);
    await say(code, ws, HELLO);
    const [summary] = await list();
    await request("DELETE", `/api/rooms/${code}`);
    // The closing connection's own events, a last command, and an update already on its way to the list.
    await say(code, ws, { type: "command", epoch: 0, n: 1, command: {}, status: {} });
    await at(code).room.webSocketClose(ws as unknown as WebSocket, CLOSE_DELETED, "");
    await lobby.update(summary as RoomSummary);
    expect(await codes()).toEqual([]);
    expect((await connect(code)).closed?.code).toBe(CLOSE_NO_ROOM);
  });

  it("does nothing, and is no failure, when the game is gone already", async () => {
    const { make, request, codes } = site();
    const code = await make("now");
    await request("DELETE", `/api/rooms/${code}`);
    expect((await request("DELETE", `/api/rooms/${code}`)).status).toBe(204);
    expect((await request("DELETE", "/api/rooms/nope")).status).toBe(404);
    expect((await request("GET", `/api/rooms/${code}`)).status).toBe(405);
    expect(await codes()).toEqual([]);
  });
});
