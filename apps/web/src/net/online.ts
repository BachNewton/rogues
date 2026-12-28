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
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type GameStatus,
  type Place,
  type Player,
  type RoomCode,
  type ServerMessage,
} from "@rogues/server/protocol";
import { create } from "zustand";
import { BUILD, STAMP } from "../build.ts";
import {
  freshSetup,
  type GameLink,
  moveOnTo,
  refreshView,
  returnTo,
  setGameLink,
  showCommand,
  showGame,
  showGameAt,
  useGame,
} from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { hostRoom, roomSocketUrl } from "./api.ts";
import {
  attentionArrived,
  attentionOf,
  clearAttention,
  keepAttentionOf,
  sameAttention,
} from "./attention.ts";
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
  /** The rogues this tab plays; none while spectating, or before choosing. Others may hold the same ones. */
  seats: RogueId[];
  /** Whether this player has chosen, in this room, seats or to spectate. */
  chosen: boolean;
  /** Everyone the room has a connection for, this tab included; empty while the room hasn't said. */
  players: Player[];
  /** This tab's connection among `players`. */
  me: string | null;
  /** Set when the room's game doesn't replay on this build, so the game stopped short. */
  divergence: string | null;
  /** The room's game was made on another version of the engine: this client isn't connected to it, and shows none of it. */
  outdated: boolean;
  /** The room this tab was sent away from, and why, until it joins another: its code names no room, or its game was deleted. */
  gone: { room: RoomCode; why: "missing" | "deleted" } | null;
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
  outdated: false,
  gone: null,
}));

/** What a tab chose in a room: the seats it held, or to spectate. */
interface Held {
  seats: RogueId[];
  chosen: boolean;
}

/**
 * Per tab and per room: what the tab held there, so a reload of the tab holds
 * the same seats again. A link opened anywhere else starts with none.
 */
const HELD_KEY = "rogues.held.v1:";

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

let socket: WebSocket | null = null;
/** The room's log as far as this client has been told; null until the room answers. */
let log: RoomLog | null = null;

/**
 * A press of this player's in a command of their own the room hasn't relayed
 * back yet. It is said only once the room has that command: said before, it
 * could move everyone on in whichever command beat it to that place in the log.
 */
let pressed: Place | null = null;

/** Tells the room, and so everyone, that this player led them on to this place. */
function sayPlace(place: Place): void {
  if (!log) return;
  log.place = place;
  send({ type: "place", epoch: log.epoch, place });
}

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
  send({ type: "hello", have, epoch, name, seats, chosen, build: BUILD.commit });
}

/** The seats this tab holds changed: keep them for a reload, and offer the game their options. */
function seatsChanged(): void {
  remember();
  refreshView();
}

/** Replaces the client's game with the room's, at the place everyone is, dropping any command of its own still on its way. */
function rebuild(): void {
  if (!log) return;
  pressed = null;
  const { game, divergence } = rebuildGame({ setup: log.setup, commands: log.commands });
  useOnline.setState({ divergence: divergence?.message ?? null });
  showGameAt(game, log.place);
}

/** After the room has sent its whole log, or the rest of it: the client's game must be exactly that, and its screen where everyone is. */
function caughtUp(): void {
  if (!log) return;
  pressed = null;
  if (matchesLog(useGame.getState().game, log)) returnTo(log.place);
  else rebuild();
  useOnline.setState({ connection: "online" });
}

function applyRemote(game: Game, command: Command): void {
  const from = game.state.log.length;
  try {
    game.record = true;
    game.submit(command);
  } catch {
    // This build's engine refuses it: rebuild, which says where the game stopped.
    rebuild();
    return;
  }
  // A debug change shows at once. Anything else plays out, behind what this player has yet to see.
  if (command.type === "debug") showGame(game, useGame.getState().rest);
  else showCommand(game, from);
}

function receive(message: ServerMessage): void {
  switch (message.type) {
    case "stamp":
      // Compared before anything is said, so the players in the room never see this one come and go.
      if (message.stamp === STAMP) {
        hello(log ? log.commands.length : null, log?.epoch ?? null);
      } else {
        disconnect();
        useOnline.setState({ outdated: true, connection: "offline" });
      }
      return;
    case "presence":
      useOnline.setState({ players: message.players, me: message.you });
      keepAttentionOf(message.players.map((p) => p.id));
      // Someone may have just arrived, knowing nothing of what this player is on.
      sentAttention = null;
      sendAttention();
      return;
    case "attention":
      attentionArrived(message.player, message.rogue, message.on);
      return;
    case "game":
      log = {
        epoch: message.epoch,
        setup: message.setup,
        commands: message.commands,
        place: message.place,
      };
      caughtUp();
      return;
    case "synced":
      if (!log || log.epoch !== message.epoch || message.from > log.commands.length) {
        hello(null, null);
        return;
      }
      log.commands = [...log.commands.slice(0, message.from), ...message.commands];
      log.place = message.place;
      caughtUp();
      return;
    case "place":
      if (!log || log.epoch !== message.epoch) return;
      log.place = message.place;
      moveOnTo(message.place);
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
      else if (pressed?.n === message.n) {
        sayPlace(pressed);
        pressed = null;
      }
      return;
    }
  }
}

/** What this player last told the room they're on. */
let sentAttention: ReturnType<typeof attentionOf> = null;

/** Tells the others in the room what this player is on now, if it changed: never on a timer, only on a change, and never to an empty room. */
function sendAttention(): void {
  const { connection, players } = useOnline.getState();
  if (socket?.readyState !== WebSocket.OPEN || connection !== "online") return;
  if (players.length < 2) return;
  const now = attentionOf(useUi.getState(), useGame.getState());
  if (sameAttention(now, sentAttention)) return;
  // Moving to another rogue, or to none: the one before is on nothing now.
  if (sentAttention && sentAttention.rogue !== now?.rogue && sentAttention.on)
    send({ type: "attention", rogue: sentAttention.rogue, on: null });
  if (now) send({ type: "attention", rogue: now.rogue, on: now.on });
  sentAttention = now;
}

useUi.subscribe((s, before) => {
  if (
    s.hover !== before.hover ||
    s.over !== before.over ||
    s.pointing !== before.pointing ||
    s.menuIndex !== before.menuIndex ||
    s.menu !== before.menu ||
    s.dragging?.uid !== before.dragging?.uid ||
    s.dragging?.over !== before.dragging?.over ||
    s.cursor !== before.cursor ||
    s.cursorVisible !== before.cursorVisible ||
    s.shownRogue !== before.shownRogue
  )
    sendAttention();
});

// The same thing pointed at can mean another option once the game has moved on.
useGame.subscribe((s, before) => {
  if (s.state !== before.state || s.rest !== before.rest) sendAttention();
});

function connect(): void {
  const { room, outdated } = useOnline.getState();
  if (!room || outdated || socket) return;
  const ws = new WebSocket(roomSocketUrl(room));
  socket = ws;
  useOnline.setState({ connection: "connecting" });
  ws.onmessage = (event) => {
    if (socket !== ws || typeof event.data !== "string") return;
    receive(JSON.parse(event.data) as ServerMessage);
  };
  ws.onclose = (event) => {
    if (socket !== ws) return;
    socket = null;
    if (event.code === CLOSE_NO_ROOM || event.code === CLOSE_DELETED) {
      leaveOnline();
      useOnline.setState({
        gone: { room, why: event.code === CLOSE_DELETED ? "deleted" : "missing" },
      });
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
  movedOn(place) {
    if (log && place.n < log.commands.length) sayPlace(place);
    else pressed = place;
  },
  undone(game, n) {
    if (!log) return;
    send({ type: "undo", epoch: log.epoch, n, keep: game.commands.length, status: statusOf(game) });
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
 * a reload); otherwise nothing, until the player chooses.
 */
export function joinOnline(room: RoomCode): void {
  const held = savedHeld(room);
  disconnect();
  log = null;
  pressed = null;
  sentAttention = null;
  clearAttention();
  useOnline.setState({
    room,
    seats: held?.seats ?? [],
    chosen: held?.chosen ?? false,
    players: [],
    me: null,
    divergence: null,
    outdated: false,
    gone: null,
    connection: "connecting",
  });
  setGameLink(link);
  remember();
  connect();
}

/** Makes a room for a new game with these rogues, in seat order, and joins it, as anyone else would. */
export async function hostOnline(rogues: readonly RogueId[]): Promise<RoomCode> {
  const game = new Game(freshSetup(rogues));
  const room = await hostRoom({ stamp: STAMP, ...toReplay(game), status: statusOf(game) });
  joinOnline(room);
  return room;
}

/** Leaves the room, for the title screen. The game stays in its room. */
export function leaveOnline(): void {
  disconnect();
  log = null;
  pressed = null;
  sentAttention = null;
  clearAttention();
  useOnline.setState({
    room: null,
    seats: [],
    chosen: false,
    players: [],
    me: null,
    divergence: null,
    outdated: false,
    connection: "offline",
  });
  setGameLink(null);
}

/** One attempt to reconnect a room that has gone offline. */
export function reconnect(): void {
  if (useOnline.getState().connection === "offline") connect();
}

/**
 * Holds exactly these seats from now on; none is spectating. Seats are shared,
 * so this takes nothing from anyone: the room only passes it on.
 */
export function holdSeats(next: readonly RogueId[]): void {
  const { players, me, name } = useOnline.getState();
  const seats = [...next];
  useOnline.setState({
    seats,
    chosen: true,
    players: players.map((p) => (p.id === me ? { ...p, name, seats, chosen: true } : p)),
  });
  seatsChanged();
  send({ type: "seats", name, seats });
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
