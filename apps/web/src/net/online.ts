/**
 * Online play: the connection to a room, and the link that keeps the game store
 * in step with it (see `@rogues/server/protocol` for the design).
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
import { type Command, type Game, type RogueId, rebuildGame, toReplay } from "@rogues/engine";
import type {
  ClientMessage,
  GameStatus,
  Player,
  RoomCode,
  ServerMessage,
} from "@rogues/server/protocol";
import { create } from "zustand";
import { BUILD } from "../build.ts";
import { resultIn } from "../game/lastResult.ts";
import {
  type GameLink,
  loadLocal,
  refreshView,
  setGameLink,
  showGame,
  useGame,
} from "../game/store.ts";
import { hostRoom, roomSocketUrl } from "./api.ts";
import { commandOutcome, matchesLog, type RoomLog } from "./sync.ts";

export type Connection = "connecting" | "online" | "offline";

export interface OnlineStore {
  /** The room this tab plays in; null for a local hotseat game. */
  room: RoomCode | null;
  /**
   * "connecting" until the room has brought this client up to date; "offline"
   * once a failure is known. "online" only means no failure is known yet.
   */
  connection: Connection;
  /** The name this player goes by, kept on the device for every room; "" until they give one. */
  name: string;
  /** The rogue this tab plays; null while spectating, or before choosing. */
  seat: RogueId | null;
  /** Whether this player has chosen, in this room, a seat or to spectate. */
  chosen: boolean;
  /** Everyone the room has a connection for, this tab included. */
  players: Player[];
  /** Set when the room's game doesn't replay on this build, so the game stopped short. */
  divergence: string | null;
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
  seat: null,
  chosen: false,
  players: [],
  divergence: null,
}));

/** Per tab, so reloading the page returns to the room and seat; a new tab starts local. */
const SESSION_KEY = "rogues.online.v1";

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
  const { room, seat, chosen } = useOnline.getState();
  try {
    if (room) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ room, seat, chosen }));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Storage unavailable: a reload returns to the local game.
  }
}

function hello(have: number | null, epoch: number | null): void {
  const { name, seat, chosen } = useOnline.getState();
  send({ type: "hello", have, epoch, name, seat, chosen, build: BUILD.commit });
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
    case "presence":
      useOnline.setState({ players: message.players });
      return;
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
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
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
  view(state) {
    // A player acts only for the rogue they sit as; spectating, for nobody. The
    // engine still accepts any rogue's command: this is what the UI offers.
    const { seat } = useOnline.getState();
    if (state.pending) {
      state.pending.options = state.pending.options.filter((o) => o.player === seat);
    }
    return state;
  },
};

/** Plays in a room from now on: in `seat` if the player had `chosen` one, else spectating until they choose. */
export function joinOnline(room: RoomCode, seat: RogueId | null = null, chosen = false): void {
  disconnect();
  log = null;
  useOnline.setState({
    room,
    seat,
    chosen,
    players: [],
    divergence: null,
    connection: "connecting",
  });
  setGameLink(link);
  refreshView();
  remember();
  connect();
}

/** Makes a room from the game on screen, so it carries on online, and joins it. */
export async function hostOnline(): Promise<RoomCode> {
  const { game } = useGame.getState();
  const room = await hostRoom({ ...toReplay(game), status: statusOf(game) });
  joinOnline(room);
  return room;
}

/** Back to the local hotseat game, as it was saved before going online. */
export function leaveOnline(): void {
  disconnect();
  log = null;
  setGameLink(null);
  useOnline.setState({
    room: null,
    seat: null,
    chosen: false,
    players: [],
    divergence: null,
    connection: "offline",
  });
  remember();
  showGame(loadLocal(), null);
}

/** One attempt to reconnect a room that has gone offline. */
export function reconnect(): void {
  if (useOnline.getState().connection === "offline") connect();
}

/** Takes a seat, or spectates with null. A connection still opening sends it with its hello. */
export function setSeat(seat: RogueId | null): void {
  useOnline.setState({ seat, chosen: true });
  remember();
  const { name } = useOnline.getState();
  if (socket?.readyState === WebSocket.OPEN) send({ type: "player", name, seat });
  refreshView();
}

/** The name this player goes by, kept on the device. The room hears it with the next seat taken. */
export function setName(name: string): void {
  useOnline.setState({ name });
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage unavailable: the name lasts until the page closes.
  }
}

// Reconnect when the browser says the network is back, or the tab is shown again.
window.addEventListener("online", reconnect);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") reconnect();
});

// A reload returns to the room this tab was in.
try {
  const saved = sessionStorage.getItem(SESSION_KEY);
  if (saved) {
    const { room, seat, chosen } = JSON.parse(saved) as {
      room: RoomCode;
      seat: RogueId | null;
      chosen?: boolean;
    };
    joinOnline(room, seat, chosen ?? false);
  }
} catch {
  // A broken entry: start local.
}
