/**
 * The room a campaign is played in: the connection to it, how its lobby stands
 * between scenarios, the seats this tab holds there, and the link that keeps the
 * game store in step with the scenario being played (see
 * `@rogues/server/protocol` for the design).
 *
 * Every change a player makes is applied to their own game at once and then
 * sent; the room relays each accepted command to everyone. When a command of
 * this client's loses a race, or never reached the room, the client rebuilds
 * its game from what the room sent. When its game turns out not to be the
 * room's in any other way, it asks for the whole game, and takes no input until
 * it has it. Nothing waits on a timer and nothing is retried. With no heartbeat,
 * the client can't know the room is reachable, only that something failed: the
 * browser closed the connection, or a message couldn't be sent. Only then does it
 * show as offline, until something reconnects it (the browser coming back online,
 * the tab being shown again, or the player).
 */
import {
  type Command,
  commandId,
  Game,
  logIds,
  MAX_ROGUES,
  type RogueId,
  rebuildGame,
} from "@rogues/engine";
import {
  type Book,
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type GameStatus,
  type Place,
  type Player,
  type RoomCode,
  type ServerMessage,
  type Tale,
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
import { makeRoom, roomSocketUrl } from "./api.ts";
import {
  attentionArrived,
  attentionOf,
  clearAttention,
  keepAttentionOf,
  sameAttention,
} from "./attention.ts";
import { deviceId, rememberCampaign, rememberedCampaigns, savedName, saveName } from "./device.ts";
import { commandOutcome, lastId, type RoomLog, showsRefused } from "./sync.ts";

export type Connection = "connecting" | "online" | "offline";

export interface OnlineStore {
  /** The room this tab plays in; null on the title screen. */
  room: RoomCode | null;
  /**
   * "connecting" until the room has brought this client up to date; "offline"
   * once a failure is known. "online" only means no failure is known yet.
   */
  connection: Connection;
  /**
   * Where this player is: the lobby, or a scenario; null until the room has said.
   * It is where the room is, but for a player still reading how a scenario ended
   * once someone else has gone back to the lobby from it.
   */
  at: "lobby" | "game" | null;
  /** The lobby's storybook, as everyone sees it. */
  book: Book;
  /** The scenarios the campaign has finished, oldest first, as of when the room was last in its lobby. */
  tales: Tale[];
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
  /** Set while the room's game doesn't replay on this build, so the game stopped short: it takes no input. */
  divergence: string | null;
  /**
   * The scenario being played was begun on another version of the engine: this
   * client isn't connected to the room, and shows none of it. `playing` is how
   * many were in there, still playing it.
   */
  outdated: { playing: number } | null;
  /** The room this tab was sent away from, and why, until it joins another: its code names no room, or its campaign was deleted. */
  gone: { room: RoomCode; why: "missing" | "deleted" } | null;
}

export const useOnline = create<OnlineStore>(() => ({
  room: null,
  connection: "offline",
  at: null,
  book: { page: null, open: true },
  tales: [],
  name: savedName(),
  seats: [],
  chosen: false,
  players: [],
  me: null,
  divergence: null,
  outdated: null,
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
/** The room's log as far as this client has been told; null until the room answers, and there is no input without it. */
let log: RoomLog | null = null;
/** Counts the room's scenarios and rewrites of their logs, as it last said in its lobby. */
let lobbyEpoch = 0;
/**
 * The rogues this device last held in the room, for a tab that comes to it
 * anew: it takes back those nobody else holds, once it knows who does.
 */
let returning: RogueId[] = [];
/** The room is in its lobby, and this player is still on the panel that says how the scenario ended. */
let staying = false;
/** This player asked for the lobby, and the room hasn't said yet that it is there. */
let goingBack = false;
/** Connecting to end a scenario this version can't play, rather than to stay away from it. */
let ending = false;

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
  send({ type: "place", epoch: log.epoch, after: log.last, place });
}

function statusOf(game: Game): GameStatus {
  const { result, round } = game.state;
  const done = result?.objectives.filter((o) => o.standing === "done").map((o) => o.id);
  return { round, done: done ?? null };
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

/** Keeps what this tab holds for a reload of it, and what this player does for when they come back to the campaign. */
function remember(): void {
  const { room, seats, chosen } = useOnline.getState();
  if (!room) return;
  if (chosen) rememberCampaign(room, seats);
  try {
    sessionStorage.setItem(HELD_KEY + room, JSON.stringify({ seats, chosen } satisfies Held));
  } catch {
    // Storage unavailable: a reload returns to the room holding nothing.
  }
}

/** Joins the room, saying how much of its game this client has. */
function hello(): void {
  const have = log?.commands.length ?? null;
  const last = log?.last ?? null;
  const epoch = log?.epoch ?? null;
  const { name, seats, chosen } = useOnline.getState();
  const who = deviceId();
  send({ type: "hello", have, last, epoch, who, name, seats, chosen, build: BUILD.commit });
}

/** This client's game isn't the room's: takes no input, and nothing the room says, until it has sent the whole of its own. */
function askForGame(): void {
  log = null;
  pressed = null;
  hello();
}

/** The rogues held in the room by anyone but this tab. */
function heldByOthers(players: readonly Player[], me: string): Set<RogueId> {
  return new Set(players.filter((p) => p.id !== me).flatMap((p) => p.seats));
}

/** The rogues a player back in the campaign takes back: those nobody else has taken, as far as there's room for them. */
function takenBack(players: readonly Player[], me: string): RogueId[] {
  const held = heldByOthers(players, me);
  const free = returning.filter((rogue) => !held.has(rogue));
  if (log) return log.setup.rogues.filter((rogue) => free.includes(rogue));
  return free.slice(0, Math.max(0, MAX_ROGUES - held.size));
}

/** The seats this tab holds changed: keep them for a reload, and offer the game their options. */
function seatsChanged(): void {
  remember();
  refreshView();
}

/**
 * Replaces the client's game with this log, at the place everyone is, dropping
 * any command of its own still on its way. False when this engine refuses some
 * of the log, and the game stops there.
 */
function rebuild({ setup, commands, place }: RoomLog): boolean {
  pressed = null;
  const { game, divergence } = rebuildGame({ setup, commands });
  useOnline.setState({ divergence: divergence?.message ?? null });
  showGameAt(game, place);
  return divergence === null;
}

/** Corrects the client's game from what it has been told of the room's, or else from the whole of it. */
function correct(from: RoomLog): void {
  if (!rebuild(from)) askForGame();
}

/**
 * The room's own log has a command this engine refuses, and so does everyone's,
 * since they all run the same one: nobody could play on from it. Cuts the log
 * back to the last command that stands. Every client says so, and the first to
 * arrive does it.
 */
function cutBack({ epoch, last, setup, commands }: RoomLog): void {
  const { game, applied } = rebuildGame({ setup, commands });
  const id = logIds({ setup, commands })[applied] as string;
  send({ type: "undo", epoch, after: last, id, keep: applied, status: statusOf(game) });
}

/** Per tab: the room, its stamp and this page's own, when the page last reloaded because the two stamps differ. */
const RELOADED_KEY = "rogues.reloaded.v1";

/**
 * The room's scenario was begun on another version. It may be a newer one than
 * this page has, if the page has been open for a while, so it reloads, once.
 * True when it already has: then this is the newest version there is, and the
 * scenario's is older.
 */
function reloaded(stamp: string): boolean {
  const now = [useOnline.getState().room, stamp, STAMP].join(" ");
  try {
    if (sessionStorage.getItem(RELOADED_KEY) === now) return true;
    sessionStorage.setItem(RELOADED_KEY, now);
  } catch {
    // Nothing can say it has reloaded, so it mustn't: it could go on for ever.
    return true;
  }
  disconnect();
  location.reload();
  return false;
}

/** Leaves the connection to a room whose scenario this page can't play, with `playing` others in it, and says so. */
function shutOut(playing: number): void {
  disconnect();
  useOnline.setState({ outdated: { playing }, connection: "offline" });
}

/** After the room has sent its `whole` log, or the rest of it: the client's game must be exactly that, and its screen where everyone is. */
function caughtUp(now: RoomLog, whole: boolean): void {
  log = now;
  pressed = null;
  goingBack = false;
  const { divergence } = useOnline.getState();
  let plays = true;
  if (divergence === null && lastId(useGame.getState().game) === now.last) returnTo(now.place);
  else plays = rebuild(now);
  useOnline.setState({ connection: "online", at: "game" });
  if (plays) return;
  if (whole) cutBack(now);
  else askForGame();
}

function applyRemote(game: Game, command: Command, now: RoomLog): void {
  const from = game.state.log.length;
  try {
    game.record = true;
    game.submit(command);
  } catch {
    // The game it was applied to isn't the room's, or this build's engine refuses it.
    correct(now);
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
      if (message.stamp === null || message.stamp === STAMP) {
        hello();
      } else if (ending && message.playing === 0) {
        send({ type: "finish", epoch: message.epoch, after: message.last });
        hello();
      } else if (reloaded(message.stamp)) {
        shutOut(message.playing);
      }
      ending = false;
      return;
    case "lobby": {
      const { game } = useGame.getState();
      const over = useOnline.getState().at === "game" && game.state.result !== null;
      // Going back is each player's own: whoever hasn't asked to stays on how it ended.
      staying = over && !goingBack;
      goingBack = false;
      log = null;
      pressed = null;
      sentAttention = null;
      clearAttention();
      lobbyEpoch = message.epoch;
      useOnline.setState({
        ...(!staying && { at: "lobby" }),
        connection: "online",
        book: message.book,
        tales: message.tales,
        divergence: null,
      });
      // Whoever went back had been through every step: nobody's press is still to come.
      if (staying) moveOnTo({ n: game.commands.length, step: 0 });
      return;
    }
    case "presence": {
      const { players, you } = message;
      const back = useOnline.getState().chosen ? [] : takenBack(players, you);
      returning = [];
      useOnline.setState({ players, me: you, ...(back.length > 0 ? { chosen: true } : {}) });
      if (back.length > 0) holdSeats(back);
      keepAttentionOf(message.players.map((p) => p.id));
      // Someone may have just arrived, knowing nothing of what this player is on.
      sentAttention = null;
      sendAttention();
      return;
    }
    case "attention":
      attentionArrived(message.player, message.rogue, message.on);
      return;
    case "game": {
      // The next scenario takes everyone in it from the lobby, whoever was still reading about the last included.
      if (staying) backToLobby();
      if (message.stamp !== STAMP) {
        if (reloaded(message.stamp)) shutOut(Math.max(0, useOnline.getState().players.length - 1));
        return;
      }
      const { at, chosen, seats } = useOnline.getState();
      // Whoever was in the lobby had their pick of the rogues there: holding none is watching.
      useOnline.setState({
        seats: message.setup.rogues.filter((rogue) => seats.includes(rogue)),
        chosen: chosen || at === "lobby",
      });
      const { epoch, setup, commands, place } = message;
      caughtUp({ epoch, setup, commands, last: lastId({ setup, commands }), place }, true);
      return;
    }
    case "synced": {
      if (!log || log.epoch !== message.epoch || message.from > log.commands.length) {
        askForGame();
        return;
      }
      const { epoch, setup } = log;
      const commands = [...log.commands.slice(0, message.from), ...message.commands];
      const last = lastId({ setup, commands });
      caughtUp({ epoch, setup, commands, last, place: message.place }, false);
      return;
    }
    case "place":
      if (!log || log.epoch !== message.epoch) return;
      log.place = message.place;
      moveOnTo(message.place);
      return;
    case "command": {
      if (!log || log.epoch !== message.epoch) return;
      const { game } = useGame.getState();
      const outcome = commandOutcome(game, log, message.id, message.command);
      if (outcome === "resync") {
        askForGame();
        return;
      }
      log.commands.push(message.command);
      log.last = message.id;
      if (outcome === "rebuild") correct(log);
      else if (outcome === "apply") applyRemote(game, message.command, log);
      else if (pressed?.n === log.commands.length - 1) {
        sayPlace(pressed);
        pressed = null;
      }
      return;
    }
    case "refused": {
      // A lost race is corrected by the time this comes, from what won it. Anything
      // left is a disagreement nothing else would have shown.
      const { epoch, last, id } = message;
      if (id === null) goingBack = false;
      if (!log) {
        if (useOnline.getState().at === "lobby" && epoch !== lobbyEpoch) askForGame();
        return;
      }
      if (log.epoch !== epoch || log.last !== last) askForGame();
      else if (id !== null && showsRefused(useGame.getState().game, log, id)) correct(log);
      return;
    }
  }
}

/** What this player last told the room they're on. */
let sentAttention: ReturnType<typeof attentionOf> = null;

/** Tells the others in the room what this player is on now, if it changed: never on a timer, only on a change, and never to an empty room. */
function sendAttention(): void {
  const { connection, players } = useOnline.getState();
  if (!log || socket?.readyState !== WebSocket.OPEN || connection !== "online") return;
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
    s.taken !== before.taken ||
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
  ready() {
    const { connection, divergence } = useOnline.getState();
    return log !== null && connection === "online" && divergence === null;
  },
  sent(game, command) {
    if (!log) return;
    const { setup, commands } = game;
    const after = lastId({ setup, commands: commands.slice(0, -1) });
    const id = commandId(after, command);
    send({ type: "command", epoch: log.epoch, after, id, command, status: statusOf(game) });
  },
  movedOn(place) {
    if (log && place.n < log.commands.length) sayPlace(place);
    else pressed = place;
  },
  undone(game, was) {
    if (!log) return;
    send({
      type: "undo",
      epoch: log.epoch,
      after: lastId(was),
      id: lastId(game),
      keep: game.commands.length,
      status: statusOf(game),
    });
  },
  replaced(game, was) {
    if (!log) return;
    send({
      type: "newGame",
      epoch: log.epoch,
      after: lastId(was),
      id: lastId(game),
      setup: game.setup,
      status: statusOf(game),
    });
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
 * a reload), or else what this device last did there, unless someone else has
 * taken it since; otherwise nothing, until the player chooses.
 */
export function joinOnline(room: RoomCode): void {
  const held = savedHeld(room);
  returning = held ? [] : (rememberedCampaigns().find((c) => c.code === room)?.seats ?? []);
  ending = false;
  staying = false;
  goingBack = false;
  disconnect();
  log = null;
  pressed = null;
  sentAttention = null;
  clearAttention();
  useOnline.setState({
    room,
    seats: held?.seats ?? [],
    chosen: held?.chosen ?? false,
    at: null,
    book: { page: null, open: true },
    tales: [],
    players: [],
    me: null,
    divergence: null,
    outdated: null,
    gone: null,
    connection: "connecting",
  });
  setGameLink(link);
  connect();
}

/** Makes a room for a new campaign, and joins it as anyone else would. */
export async function makeCampaign(): Promise<RoomCode> {
  const room = await makeRoom();
  joinOnline(room);
  return room;
}

/** In the lobby: turns the storybook's page, closes it on a scenario or opens it again, for everyone. */
export function setBook(book: Book): void {
  const { at, connection } = useOnline.getState();
  if (at !== "lobby" || connection !== "online") return;
  useOnline.setState({ book });
  send({ type: "book", book });
}

/** In the lobby: begins a scenario with these rogues, in seat order, for everyone. It shows once the room has begun it. */
export function startScenario(scenario: string, rogues: readonly RogueId[]): void {
  const { at, connection } = useOnline.getState();
  if (at !== "lobby" || connection !== "online") return;
  const game = new Game(freshSetup(rogues, scenario));
  const { setup } = game;
  const id = lastId(game);
  send({ type: "start", epoch: lobbyEpoch, stamp: STAMP, setup, id, status: statusOf(game) });
}

/** From the end of a scenario to the lobby, where the room already is. */
function backToLobby(): void {
  staying = false;
  useOnline.setState({ at: "lobby" });
}

/**
 * Takes this player back to the lobby from a scenario that is over. The first
 * to go takes the room there, which writes the scenario down; the others stay
 * on how it ended until they go too.
 */
export function finishScenario(): void {
  if (staying) {
    backToLobby();
    return;
  }
  if (!log || !link.ready()) return;
  goingBack = true;
  send({ type: "finish", epoch: log.epoch, after: lastId(useGame.getState().game) });
}

/** Ends a scenario begun on another version, which nobody is playing any more, and goes to the campaign's lobby. */
export function endOutdated(): void {
  if (!useOnline.getState().outdated) return;
  ending = true;
  goingBack = true;
  useOnline.setState({ outdated: null });
  connect();
}

/** Leaves the room, for the title screen. The campaign stays in its room. */
export function leaveOnline(): void {
  staying = false;
  goingBack = false;
  disconnect();
  log = null;
  pressed = null;
  sentAttention = null;
  clearAttention();
  useOnline.setState({
    room: null,
    seats: [],
    chosen: false,
    at: null,
    players: [],
    me: null,
    divergence: null,
    outdated: null,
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
  saveName(name);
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
