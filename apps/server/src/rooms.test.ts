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
    id: ROOT,
    status: { round: 1, done: null },
  });

/** The id of a scenario's setup. To the room, ids are only strings. */
const ROOT = "setup";
/** The id a log of `n` commands ends with, when each was made by `command`. */
const endOf = (n: number) => (n === 0 ? ROOT : `c${n - 1}`);
/** Command `n` of a log that only `command` has added to. */
const command = (n: number, epoch: number, status: unknown = { round: 1, done: null }) => ({
  type: "command",
  epoch,
  after: endOf(n),
  id: endOf(n + 1),
  command: { type: "choose" },
  status,
});
/** Cuts such a log of `n` commands back to its first `keep`. */
const undo = (n: number, keep: number, epoch: number) => ({
  type: "undo",
  epoch,
  after: endOf(n),
  id: endOf(keep),
  keep,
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
  last: null,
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

describe("when a campaign was last played", () => {
  it("is its last command, or a scenario begun or ended since, whatever was played before", async () => {
    vi.useFakeTimers();
    const the = site();
    vi.setSystemTime(1000);
    const { code, ws } = await begun(the);
    const lastPlayed = async () => {
      await the.say(code, ws, { type: "seats", name: "Alex", seats: ["spider"] });
      return (await the.list())[0]?.lastPlayed;
    };
    const plays = (n: number, epoch: number) => the.say(code, ws, command(n, epoch));
    expect(await lastPlayed()).toBe(1000);
    vi.setSystemTime(2000);
    await plays(0, 1);
    vi.setSystemTime(3000);
    await plays(1, 1);
    expect(await lastPlayed()).toBe(3000);
    vi.setSystemTime(4000);
    await the.say(code, ws, { type: "finish", epoch: 1, after: endOf(2) });
    expect(await lastPlayed()).toBe(4000);
    // The room woken between scenarios has an empty log, though the last one's commands are still stored.
    expect(new Room(stateOf(the.at(code).state), {} as Env)).toMatchObject({ length: 0 });
    vi.setSystemTime(5000);
    await start(the, code, ws, "now", 2);
    vi.setSystemTime(6000);
    await plays(0, 3);
    expect(await lastPlayed()).toBe(6000);
  });
});

describe("a connection to a room", () => {
  it("hears its scenario's stamp and how many play it first, and joins only once it says hello", async () => {
    const the = site();
    const { code } = await begun(the, "older");
    const ws = await the.connect(code);
    expect(ws.sent).toEqual([{ type: "stamp", stamp: "older", epoch: 1, last: ROOT, playing: 1 }]);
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

  it("is where the room is once a player goes back from a scenario that is over, with what came of it on its page", async () => {
    const { the, code, alex, sarah, say, quiet, list, at } = await two();
    await start(the, code, alex);
    await say(sarah, { type: "seats", name: "Sarah", seats: ["lydia"] });
    await say(alex, command(0, 1, { round: 6, done: ["escape"] }));
    quiet();
    await say(alex, { type: "finish", epoch: 1, after: endOf(1) });
    await say(sarah, { type: "finish", epoch: 1, after: endOf(1) });
    // The second changes nothing: she is told so, after what the first did.
    expect(sarah.sent.splice(1)).toEqual([{ type: "refused", epoch: 2, last: null, id: null }]);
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
    await say(alex, undo(2, 1, 3));
    expect(alex.sent.findLast((m) => m.type === "game")).toMatchObject({
      epoch: 4,
      commands: [{ type: "choose" }],
    });
    const woken = new Room(stateOf(at(code).state), {} as Env);
    expect(woken).toMatchObject({ length: 1, last: endOf(1) });
  });

  it("writes a scenario down once, and starts the next for whoever hasn't gone back too", async () => {
    const { the, code, alex, sarah, say, quiet, types, connect } = await two();
    await start(the, code, alex);
    await say(sarah, { type: "seats", name: "Sarah", seats: ["lydia"] });
    await say(alex, command(0, 1, { round: 6, done: ["escape"] }));
    await say(alex, { type: "finish", epoch: 1, after: endOf(1) });
    // Sarah reads on, saying nothing. A page that loads now is told of the lobby.
    const late = await connect(code);
    await say(late, HELLO);
    expect(late.sent[1]).toMatchObject({ type: "lobby", tales: [{ done: ["escape"] }] });
    quiet();
    await start(the, code, alex, "now", 2);
    expect(types(sarah)).toEqual(["game", "presence"]);
    const { players } = sarah.sent[1] as Extract<ServerMessage, { type: "presence" }>;
    expect(players.find((p) => p.name === "Sarah")).toMatchObject({ seats: ["lydia"] });
    // Her own way back comes too late to end the one that has begun.
    await say(sarah, { type: "finish", epoch: 1, after: endOf(1) });
    expect(sarah.sent.at(-1)).toMatchObject({ type: "refused", epoch: 3 });
    await say(alex, command(0, 3, { round: 2, done: [] }));
    await say(alex, { type: "finish", epoch: 3, after: endOf(1) });
    expect(alex.sent.at(-1)).toMatchObject({ type: "lobby", tales: [{}, {}] });
  });

  it("keeps the players and the tales when a scenario begun on another version is ended", async () => {
    const the = site();
    const { code, ws } = await begun(the, "older");
    await the.say(code, ws, command(0, 1, { round: 3, done: null }));
    await the.at(code).room.webSocketClose(ws as unknown as WebSocket, 1000, "");
    // From a client that can't join it: before any hello.
    const newer = await the.connect(code);
    const [stamp] = newer.sent as [Extract<ServerMessage, { type: "stamp" }>];
    await the.say(code, newer, { type: "finish", epoch: 1, after: stamp.last });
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

describe("a change made on a log that has moved on", () => {
  /** Kyle and Sarah in a scenario of two commands, who have heard nothing since. */
  async function two() {
    const the = site();
    const { code, ws: kyle } = await begun(the);
    const sarah = await the.connect(code);
    const say = (ws: FakeSocket, message: unknown) => the.say(code, ws, message);
    await say(sarah, { ...HELLO, who: "sarah", name: "Sarah", seats: ["lydia"] });
    for (const n of [0, 1]) await say(kyle, command(n, 1));
    const quiet = () => {
      kyle.sent.length = 0;
      sarah.sent.length = 0;
    };
    quiet();
    /** The log as the room has it stored, and what it ends with. */
    const stored = () => {
      const { sql } = the.at(code).state.storage;
      return sql
        .exec("SELECT id FROM log ORDER BY n")
        .toArray()
        .map((row) => row.id);
    };
    return { ...the, code, kyle, sarah, say, quiet, stored };
  }
  /** A command someone makes, by name, after the one with the id `after`. */
  const made = (id: string, after: string, epoch = 1) => ({ ...command(0, epoch), id, after });
  const refused = (id: string | null, last: string, epoch = 1) => ({
    type: "refused",
    epoch,
    last,
    id,
  });

  it("drops both commands of a gesture when another's beat the first, though the second's place is free", async () => {
    const { kyle, sarah, say, stored } = await two();
    await say(sarah, made("pass", endOf(2)));
    await say(kyle, made("dodge", endOf(2)));
    await say(kyle, made("on that attack", "dodge"));
    expect(stored()).toEqual(["c0", "c1", "pass"]);
    const pass = { type: "command", epoch: 1, id: "pass", command: { type: "choose" } };
    expect(sarah.sent).toEqual([pass]);
    expect(kyle.sent).toEqual([pass, refused("dodge", "pass"), refused("on that attack", "pass")]);
    // Both can play on from there.
    await say(kyle, made("next", "pass"));
    expect(stored()).toEqual(["c0", "c1", "pass", "next"]);
  });

  it("takes both commands of a gesture nobody beat", async () => {
    const { kyle, say, stored } = await two();
    await say(kyle, made("dodge", endOf(2)));
    await say(kyle, made("on that attack", "dodge"));
    expect(stored()).toEqual(["c0", "c1", "dodge", "on that attack"]);
  });

  it("drops an undo that a command beat, and a command that an undo beat", async () => {
    const { kyle, sarah, say, quiet, stored } = await two();
    await say(sarah, made("pass", endOf(2)));
    await say(kyle, undo(2, 1, 1));
    expect(stored()).toEqual(["c0", "c1", "pass"]);
    expect(kyle.sent.at(-1)).toEqual(refused(endOf(1), "pass"));
    quiet();
    await say(kyle, { ...undo(3, 2, 1), after: "pass" });
    await say(sarah, made("late", "pass"));
    await say(sarah, made("later", "late"));
    expect(stored()).toEqual(["c0", "c1"]);
    expect(sarah.sent.map((m) => m.type)).toEqual(["game", "refused", "refused"]);
    expect(sarah.sent.at(-1)).toEqual(refused("later", endOf(2), 2));
  });

  it("drops a restart that a command beat, and a command that a restart beat", async () => {
    const { kyle, sarah, say, code, at } = await two();
    const restart = { ...undo(2, 0, 1), type: "newGame", id: "again", setup: { seed: 2 } };
    await say(sarah, made("pass", endOf(2)));
    await say(kyle, restart);
    expect(kyle.sent.at(-1)).toEqual(refused("again", "pass"));
    expect(at(code).room).toMatchObject({ length: 3, last: "pass" });
    await say(kyle, { ...restart, after: "pass" });
    await say(sarah, made("late", "pass"));
    expect(sarah.sent.at(-1)).toEqual(refused("late", "again", 2));
    expect(at(code).room).toMatchObject({ length: 0, last: "again" });
    // A room that has slept knows what an empty log ends with.
    expect(new Room(stateOf(at(code).state), {} as Env)).toMatchObject({ last: "again" });
  });

  it("drops a start that another beat, commands of the scenario before, and an end made on a command that lost", async () => {
    const { kyle, sarah, say, code, at, stored } = await two();
    await say(sarah, made("pass", endOf(2)));
    // The end of the game Kyle saw came of a command the room never took.
    await say(kyle, made("last", endOf(2)));
    await say(kyle, { type: "finish", epoch: 1, after: "last" });
    expect(kyle.sent.at(-1)).toEqual(refused(null, "pass"));
    expect(at(code).room).toMatchObject({ last: "pass" });
    await say(sarah, { type: "finish", epoch: 1, after: "pass" });
    const setup = { seed: 3, rogues: ["spider"] };
    const start = (id: string) => ({
      type: "start",
      epoch: 2,
      stamp: "now",
      id,
      setup,
      status: {},
    });
    await say(sarah, start("hers"));
    await say(kyle, start("his"));
    await say(kyle, made("late", "pass"));
    expect(at(code).room).toMatchObject({ length: 0, last: "hers" });
    expect(stored()).toEqual(["c0", "c1", "pass"]);
  });

  it("sends the whole game to a client whose log is as long but not the same", async () => {
    const { code, connect, say } = await two();
    const hears = async (have: number, last: string) => {
      const ws = await connect(code);
      await say(ws, { ...HELLO, have, last, epoch: 1 });
      return ws.sent[1];
    };
    expect(await hears(2, "another")).toMatchObject({ type: "game", commands: [{}, {}] });
    expect(await hears(1, "another")).toMatchObject({ type: "game" });
    expect(await hears(3, "another")).toMatchObject({ type: "game" });
    expect(await hears(2, endOf(2))).toMatchObject({ type: "synced", from: 2, commands: [] });
    expect(await hears(1, endOf(1))).toMatchObject({ type: "synced", from: 1, commands: [{}] });
    expect(await hears(0, ROOT)).toMatchObject({ type: "synced", from: 0, commands: [{}, {}] });
  });
});

describe("a change that couldn't be stored", () => {
  /** What the room holds in memory of its own record and its log. */
  const memory = (room: Room) => {
    const { campaign, length, last } = room as unknown as Record<string, unknown>;
    return structuredClone({ campaign, length, last });
  };
  const status = { round: 2, done: null };
  const inPlay: Record<string, object> = {
    command: command(1, 1),
    undo: undo(1, 0, 1),
    newGame: { ...undo(1, 0, 1), type: "newGame", id: "again", setup: { rogues: ["zara"] } },
    finish: { type: "finish", epoch: 1, after: endOf(1) },
    place: { type: "place", epoch: 1, after: endOf(1), place: { n: 0, step: 1 } },
    "who takes part": { type: "seats", name: "Alexandra", seats: ["spider"] },
  };
  const inLobby: Record<string, object> = {
    book: { type: "book", book: { page: "jailbreak", open: false } },
    start: { type: "start", epoch: 0, stamp: "now", setup: { rogues: [] }, id: ROOT, status },
  };

  it.each([
    ...Object.entries(inPlay).map(([name, message]) => [name, message, true] as const),
    ...Object.entries(inLobby).map(([name, message]) => [name, message, false] as const),
  ])("leaves the room as it was: %s", async (_, message, playing) => {
    const the = site();
    const code = await the.make();
    const ws = await the.connect(code);
    await the.say(code, ws, HELLO);
    if (playing) {
      await start(the, code, ws);
      await the.say(code, ws, command(0, 1));
    }
    const { room, state } = the.at(code);
    const before = memory(room);
    const { sql } = state.storage;
    const { exec } = sql;
    // The log's rows can still be deleted: only what follows fails.
    sql.exec = (query, ...values) => {
      if (query.startsWith("INSERT")) throw new Error("No rows left to write today");
      return exec(query, ...values);
    };
    await expect(the.say(code, ws, message)).rejects.toThrow("No rows left");
    sql.exec = exec;
    expect(memory(room)).toEqual(before);
    expect(memory(new Room(stateOf(state), {} as Env))).toEqual(before);
    // And the same again goes through.
    await the.say(code, ws, message);
    expect(memory(room)).not.toEqual(before);
    expect(memory(new Room(stateOf(state), {} as Env))).toEqual(memory(room));
  });

  it("leaves the room as it was: how the scenario stands", async () => {
    const the = site();
    const { code, ws } = await begun(the);
    const { room, state } = the.at(code);
    const { sql } = state.storage;
    const { exec } = sql;
    sql.exec = (query, ...values) => {
      if (query.startsWith("INSERT INTO campaign")) throw new Error("No rows left to write today");
      return exec(query, ...values);
    };
    await expect(the.say(code, ws, command(0, 1, status))).rejects.toThrow("No rows left");
    sql.exec = exec;
    // The command was stored, and everyone has it; its report wasn't.
    expect(room).toMatchObject({ length: 1, campaign: { game: { status: { round: 1 } } } });
    await the.say(code, ws, command(1, 1, status));
    expect((await the.list())[0]).toMatchObject({ round: 2 });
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
      the.say(code, leader, { type: "place", epoch, after: endOf(n + 1), place: { n, step } });
    const plays = (n: number) => the.say(code, leader, command(n, 1));
    /** What a player who arrives now is told. */
    const arrives = async (have: number | null = null, epoch: number | null = null) => {
      const ws = await the.connect(code);
      await the.say(code, ws, { ...HELLO, have, last: have === null ? null : endOf(have), epoch });
      return ws.sent.find((m) => m.type === "game" || m.type === "synced");
    };
    await plays(0);
    leader.sent.length = 0;
    other.sent.length = 0;
    return { ...the, code, leader, other, press, plays, arrives };
  }

  it("goes to everyone else with a leader's press, and to whoever arrives later", async () => {
    const { leader, other, press, plays, arrives } = await two();
    expect(await arrives()).toMatchObject({ place: { n: 0, step: 0 } });
    await plays(1);
    other.sent.length = 0;
    leader.sent.length = 0;
    await press(1, 3);
    expect(other.sent).toEqual([{ type: "place", epoch: 1, place: { n: 1, step: 3 } }]);
    expect(leader.sent).toEqual([]);
    expect(await arrives()).toMatchObject({ type: "game", place: { n: 1, step: 3 } });
    expect(await arrives(1, 1)).toMatchObject({ type: "synced", place: { n: 1, step: 3 } });
  });

  it("never goes back, nor moves for a press that a command or an undo overtook", async () => {
    const { code, leader, other, press, plays, say, arrives } = await two();
    await plays(1);
    await press(1, 3);
    other.sent.length = 0;
    await press(1, 3);
    await press(1, 2);
    await press(0, 9);
    await plays(2);
    await press(1, 4);
    expect(other.sent.map((m) => m.type)).toEqual(["command"]);
    // Nobody has been moved on in the new command yet.
    expect(await arrives()).toMatchObject({ place: { n: 1, step: 3 } });
    await say(code, leader, undo(3, 2, 1));
    await press(1, 5);
    expect(await arrives()).toMatchObject({ epoch: 2, place: { n: 2, step: 0 } });
  });

  it("is kept by the room itself: it is there after the room has slept", async () => {
    const { code, at, press, plays } = await two();
    await plays(1);
    await press(1, 2);
    const woken = new Room(stateOf(at(code).state), {} as Env);
    expect(woken).toMatchObject({ campaign: { game: { place: { n: 1, step: 2 } } } });
  });

  it("isn't moved by a press that couldn't be stored, which can be made again", async () => {
    const { code, at, other, press, arrives } = await two();
    const { sql } = at(code).state.storage;
    const { exec } = sql;
    sql.exec = () => {
      throw new Error("No rows left to write today");
    };
    await expect(press(0, 1)).rejects.toThrow("No rows left");
    sql.exec = exec;
    expect(other.sent).toEqual([]);
    expect(await arrives()).toMatchObject({ place: { n: 0, step: 0 } });
    await press(0, 1);
    expect(other.sent.filter((m) => m.type === "place")).toEqual([
      { type: "place", epoch: 1, place: { n: 0, step: 1 } },
    ]);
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
    await say(code, ws, command(0, 0));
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
