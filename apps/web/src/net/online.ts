/**
 * The room a game is played in: the connection to it, the seats this tab
 * holds there, and the link that keeps the game store in step with it (see
 * `@rogues/server/protocol` for the design).
 *
 * Every change a player makes is applied to their own game at once and then
 * sent; the room relays each accepted command to everyone. When a command of
 * this client's loses a race, or never reached the room, the client rebuilds
 * its game from what the room sent. Nothing waits on a timer and nothing is
 * retried. With no heartbeat, the client can't know the room is reachable, only
 * that something failed: the browser closed the connection, or a message
 * couldn't be sent. Only then does it show as offline, until something
 * reconnects it (the browser coming back online, the tab being shown again, or
 * the player).
 */
import { type Command, Game, type RogueId, rebuildGame, toReplay } from "@rogues/engine";
import {
  CLOSE_NO_ROOM,
  type ClientMessage,
  type GameStatus,
  type Player,
  type RoomCode,
  type ServerMessage,
} from "@rogues/server/protocol";
import { create } from "zustand";
import { BUILD } from "../build.ts";
import { resultIn } from "../game/lastResult.ts";
import {
  freshSetup,
  type GameLink,
  refreshView,
  setGameLink,
  showGame,
  useGame,
} from "../game/store.ts";
import { hostRoom, roomSocketUrl } from "./api.ts";
import { commandOutcome, matchesLog, type RoomLog } from "./sync.ts";

export type Connection = "connecting" | "online" | "offline";

export interface OnlineStore {
  /** The room this tab plays in; null on the title screen. */
  room: RoomCode | null;
  /**
   * "connecting" until the room has brought this client up to date; "offline"
   * once a failure is known. "online" only means no failure is known yet.
   */
  connection: Connection;
  /** The name this player goes by, kept on the device for every room; "" until they give one. */
  name: string;
  /**
   * The rogues this tab plays; none while spectating, or before choosing. A
   * change shows here at once, and the room's word on who holds what replaces it.
   */
  seats: RogueId[];
  /** Whether this player has chosen, in this room, seats or to spectate. */
  chosen: boolean;
  /** Everyone the room has a connection for, this tab included; empty while the room hasn't said. */
  players: Player[];
  /** This tab's connection among `players`. */
  me: string | null;
  /** Set when the room's game doesn't replay on this build, so the game stopped short. */
  divergence: string | null;
  /** A room code this tab tried that names no room, until it joins another. */
  missing: RoomCode | null;
}

/** Per device: the name a player gave themselves, for every room they join. */
const NAME_KEY = "rogues.playerName.v1";

function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export const useOnline = create<OnlineStore>(() => ({
  room: null,
  connection: "offline",
  name: savedName(),
  seats: [],
  chosen: false,
  players: [],
  me: null,
  divergence: null,
  missing: null,
}));

/** What a tab chose in a room: the seats it held, or to spectate. */
interface Held {
  seats: RogueId[];
  chosen: boolean;
}

/**
 * Per tab and per room: what the tab held there, so a reload of the tab takes
 * the same seats again. A link opened anywhere else starts with none.
 */
const HELD_KEY = "rogues.held.v1:";
/** Per tab: a name for the tab itself, so the room can tell its new connection from a stranger's. */
const TAB_KEY = "rogues.tab.v1";

function savedHeld(room: RoomCode): Held | null {
  try {
    const saved = sessionStorage.getItem(HELD_KEY + room);
    if (!saved) return null;
    const { seats, chosen } = JSON.parse(saved) as Partial<Held>;
    return {
      seats: Array.isArray(seats) ? seats.filter((s) => typeof s === "string") : [],
      chosen: chosen === true,
    };
  } catch {
    return null;
  }
}

let tab: string | null = null;

function tabId(): string {
  if (tab) return tab;
  try {
    tab = sessionStorage.getItem(TAB_KEY);
    if (!tab) {
      tab = crypto.randomUUID();
      sessionStorage.setItem(TAB_KEY, tab);
    }
  } catch {
    // Storage unavailable: the name lasts until the page closes.
    tab = crypto.randomUUID();
  }
  return tab;
}

let socket: WebSocket | null = null;
/** The room's log as far as this client has been told; null until the room answers. */
let log: RoomLog | null = null;

function statusOf(game: Game): GameStatus {
  return { round: game.state.round, over: game.over };
}

/** The connection is known to have failed: show offline until something reconnects it. */
function failed(): void {
  const ws = socket;
  socket = null;
  ws?.close();
  if (useOnline.getState().room) useOnline.setState({ connection: "offline", players: [] });
}

function send(message: ClientMessage): void {
  if (socket?.readyState !== WebSocket.OPEN) {
    failed();
    return;
  }
  try {
    socket.send(JSON.stringify(message));
  } catch {
    failed();
  }
}

function remember(): void {
  const { room, seats, chosen } = useOnline.getState();
  if (!room) return;
  try {
    sessionStorage.setItem(HELD_KEY + room, JSON.stringify({ seats, chosen } satisfies Held));
  } catch {
    // Storage unavailable: a reload returns to the room holding nothing.
  }
}

function hello(have: number | null, epoch: number | null): void {
  const { name, seats, chosen } = useOnline.getState();
  send({ type: "hello", have, epoch, name, tab: tabId(), seats, chosen, build: BUILD.commit });
}

/** The seats this tab holds changed: keep them for a reload, and offer the game their options. */
function seatsChanged(): void {
  remember();
  refreshView();
}

/** Replaces the client's game with the room's, dropping any command of its own still on its way. */
function rebuild(): void {
  if (!log) return;
  const { game, divergence } = rebuildGame({ setup: log.setup, commands: log.commands });
  useOnline.setState({ divergence: divergence?.message ?? null });
  showGame(game, null);
}

/** After the room has sent its whole log, or the rest of it: the client's game must be exactly that. */
function caughtUp(): void {
  if (!log) return;
  if (!matchesLog(useGame.getState().game, log)) rebuild();
  useOnline.setState({ connection: "online" });
}

function applyRemote(game: Game, command: Command): void {
  const from = game.state.log.length;
  try {
    game.submit(command);
  } catch {
    // This build's engine refuses it: rebuild, which says where the game stopped.
    rebuild();
    return;
  }
  const lastResult =
    command.type === "debug" ? useGame.getState().lastResult : resultIn(game.state.log.slice(from));
  showGame(game, lastResult);
}

function receive(message: ServerMessage): void {
  switch (message.type) {
    case "presence": {
      // The room's word on who holds what: this tab's seats are what it says they are.
      const seats = message.players.find((p) => p.id === message.you)?.seats ?? [];
      const mine = useOnline.getState().seats;
      const same = seats.length === mine.length && seats.every((seat) => mine.includes(seat));
      useOnline.setState({
        players: message.players,
        me: message.you,
        ...(same ? {} : { seats }),
      });
      if (!same) seatsChanged();
      return;
    }
    case "game":
      log = { epoch: message.epoch, setup: message.setup, commands: message.commands };
      caughtUp();
      return;
    case "synced":
      if (!log || log.epoch !== message.epoch || message.from > log.commands.length) {
        hello(null, null);
        return;
      }
      log.commands = [...log.commands.slice(0, message.from), ...message.commands];
      caughtUp();
      return;
    case "command": {
      if (!log || log.epoch !== message.epoch) return;
      const { game } = useGame.getState();
      const outcome = commandOutcome(
        game.commands,
        log.commands.length,
        message.n,
        message.command,
      );
      if (outcome === "resync") {
        hello(null, null);
        return;
      }
      log.commands.push(message.command);
      if (outcome === "rebuild") rebuild();
      else if (outcome === "apply") applyRemote(game, message.command);
      return;
    }
  }
}

function connect(): void {
  const { room } = useOnline.getState();
  if (!room || socket) return;
  const ws = new WebSocket(roomSocketUrl(room));
  socket = ws;
  useOnline.setState({ connection: "connecting" });
  ws.onopen = () => hello(log ? log.commands.length : null, log?.epoch ?? null);
  ws.onmessage = (event) => {
    if (socket !== ws || typeof event.data !== "string") return;
    receive(JSON.parse(event.data) as ServerMessage);
  };
  ws.onclose = (event) => {
    if (socket !== ws) return;
    socket = null;
    if (event.code === CLOSE_NO_ROOM) {
      leaveOnline();
      useOnline.setState({ missing: room });
      return;
    }
    useOnline.setState({ connection: "offline", players: [] });
  };
}

function disconnect(): void {
  const ws = socket;
  socket = null;
  ws?.close();
}

const link: GameLink = {
  ready: () => useOnline.getState().connection === "online",
  sent(game, command) {
    if (!log) return;
    const n = game.commands.length - 1;
    send({ type: "command", epoch: log.epoch, n, command, status: statusOf(game) });
  },
  undone(game, n) {
    if (log) send({ type: "undo", epoch: log.epoch, n, status: statusOf(game) });
  },
  replaced(game, n) {
    if (!log) return;
    send({ type: "newGame", epoch: log.epoch, n, setup: game.setup, status: statusOf(game) });
  },
  leave: () => leaveOnline(),
  // A player acts only for the rogues they hold; spectating, for nobody. The
  // engine still accepts any rogue's command: this is what the UI offers.
  seats(state) {
    const { seats } = useOnline.getState();
    return state.rogues.map((r) => r.id).filter((id) => seats.includes(id));
  },
};

/**
 * Plays in a room from now on, holding what this tab held there before (after
 * a reload), or `held`; with neither, nothing until the player chooses.
 */
export function joinOnline(room: RoomCode, held: Held | null = savedHeld(room)): void {
  disconnect();
  log = null;
  useOnline.setState({
    room,
    seats: held?.seats ?? [],
    chosen: held?.chosen ?? false,
    players: [],
    me: null,
    divergence: null,
    missing: null,
    connection: "connecting",
  });
  setGameLink(link);
  remember();
  connect();
}

/** Makes a room for a new game and joins it, holding every rogue. */
export async function hostOnline(): Promise<RoomCode> {
  const game = new Game(freshSetup());
  const room = await hostRoom({ ...toReplay(game), status: statusOf(game) });
  joinOnline(room, { seats: game.state.rogues.map((r) => r.id), chosen: true });
  return room;
}

/** Leaves the room, for the title screen. The game stays in its room. */
export function leaveOnline(): void {
  disconnect();
  log = null;
  useOnline.setState({
    room: null,
    seats: [],
    chosen: false,
    players: [],
    me: null,
    divergence: null,
    connection: "offline",
  });
  setGameLink(null);
}

/** One attempt to reconnect a room that has gone offline. */
export function reconnect(): void {
  if (useOnline.getState().connection === "offline") connect();
}

/**
 * Holds exactly these seats from now on; none is spectating. It shows here at
 * once. Each seat taken names who held it, and the room hands it over only if
 * they still do: its answer says what this tab holds, whatever it asked for.
 */
export function holdSeats(next: readonly RogueId[]): void {
  const { seats, players, me, name } = useOnline.getState();
  const take = next
    .filter((seat) => !seats.includes(seat))
    .map((seat) => ({
      seat,
      from: players.find((p) => p.id !== me && p.seats.includes(seat))?.id ?? null,
    }));
  const release = seats.filter((seat) => !next.includes(seat));
  useOnline.setState({
    seats: [...next],
    chosen: true,
    players: players.map((p) =>
      p.id === me
        ? { ...p, name, seats: [...next], chosen: true }
        : { ...p, seats: p.seats.filter((seat) => !next.includes(seat)) },
    ),
  });
  seatsChanged();
  send({ type: "seats", name, take, release });
}

/** The name this player goes by, kept on the device. The room hears it from `announceName`. */
export function setName(name: string): void {
  useOnline.setState({ name });
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage unavailable: the name lasts until the page closes.
  }
}

/** Tells the room the player's name, once they have finished typing it, if it changed. */
export function announceName(): void {
  const { name, players, me, connection } = useOnline.getState();
  const known = players.find((p) => p.id === me);
  if (connection !== "online" || !known || known.name === name) return;
  useOnline.setState({ players: players.map((p) => (p.id === me ? { ...p, name } : p)) });
  send({ type: "name", name });
}

// Reconnect when the browser says the network is back, or the tab is shown again.
window.addEventListener("online", reconnect);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") reconnect();
});
