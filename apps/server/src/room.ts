/**
 * One game: a Durable Object named by its room code. It stores the
 * game's setup and command log in SQLite, puts the commands players send in
 * order, and relays each one to every connection. It never runs the engine (see
 * `protocol.ts`).
 *
 * The room also says who holds each seat. A seat has one holder at most: a
 * player takes one by naming who they saw holding it, and gets it only if that
 * is still so. A seat whose holder's connection closes is nobody's until
 * someone takes it.
 *
 * Connections use the WebSocket Hibernation API, so a room nobody is acting in
 * costs no compute. Everything a connection needs to keep (its name and seats)
 * lives in its attachment, and the room's own state in SQLite, so both survive
 * hibernation.
 */

import { DurableObject } from "cloudflare:workers";
import type { Command, GameSetup, RogueId } from "@rogues/engine";
import {
  CLOSE_NO_ROOM,
  CLOSE_REPLACED,
  type ClientMessage,
  type GameStatus,
  type HostRequest,
  type Player,
  type RoomCode,
  type RoomSummary,
  type ServerMessage,
} from "./protocol.ts";
import type { Env } from "./worker.ts";

/** What a connection keeps in its attachment: the player everyone sees, and what only the room needs. */
interface Connection extends Player {
  /** The browser tab it came from, as its hello named it; "" until then. */
  tab: string;
  /** A newer connection from the same tab took its place: it is closing, and no longer counts. */
  replaced: boolean;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The room's own record, stored as one row. */
interface RoomMeta {
  code: RoomCode;
  setup: GameSetup;
  /** How many times the log has been rewritten (undo, new game). */
  epoch: number;
  status: GameStatus;
  created: number;
}

export class Room extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private meta: RoomMeta | null;
  /** How many commands the log holds. */
  private length: number;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY, value TEXT NOT NULL)");
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS commands (n INTEGER PRIMARY KEY, command TEXT NOT NULL, at INTEGER NOT NULL)",
    );
    const row = this.sql
      .exec<{ value: string }>("SELECT value FROM meta WHERE id = 0")
      .toArray()[0];
    this.meta = row ? (JSON.parse(row.value) as RoomMeta) : null;
    this.length = this.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM commands")
      .one().count;
  }

  /** Makes the room for a game. Called once, by the Worker. */
  async create(code: RoomCode, game: HostRequest): Promise<void> {
    if (this.meta) throw new Error(`Room ${code} already exists`);
    const now = Date.now();
    this.meta = { code, setup: game.setup, epoch: 0, status: game.status, created: now };
    this.saveMeta();
    for (const [n, command] of game.commands.entries()) {
      this.sql.exec(
        "INSERT INTO commands (n, command, at) VALUES (?, ?, ?)",
        n,
        JSON.stringify(command),
        now,
      );
    }
    this.length = game.commands.length;
    await this.publish();
  }

  /** Opens a WebSocket to the room. The Worker has already checked it's an upgrade. */
  override async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    if (!this.meta) {
      // A browser can't read a refused upgrade's status, so the answer is a close code it can read.
      server.accept();
      server.close(CLOSE_NO_ROOM, "No such room");
      return new Response(null, { status: 101, webSocket: client });
    }
    const connection: Connection = {
      id: crypto.randomUUID(),
      name: "",
      seats: [],
      chosen: false,
      build: "",
      tab: "",
      replaced: false,
    };
    server.serializeAttachment(connection);
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const meta = this.meta;
    if (!meta || typeof data !== "string") return;
    let message: ClientMessage;
    try {
      message = JSON.parse(data) as ClientMessage;
    } catch {
      return;
    }
    switch (message.type) {
      case "hello": {
        const tab = typeof message.tab === "string" ? message.tab : "";
        if (tab !== "") this.replace(ws, tab);
        // The seats the tab held before, where nobody holds them now.
        const held = this.holders(ws);
        const seats = strings(message.seats).filter((seat) => !held.has(seat));
        ws.serializeAttachment({
          ...this.connection(ws),
          name: String(message.name ?? ""),
          seats: this.inSeatOrder(seats),
          chosen: message.chosen === true,
          build: String(message.build ?? ""),
          tab,
        } satisfies Connection);
        const { have } = message;
        if (message.epoch === meta.epoch && have !== null && have <= this.length) {
          this.send(ws, {
            type: "synced",
            epoch: meta.epoch,
            from: have,
            commands: this.commandsFrom(have),
          });
        } else {
          this.send(ws, this.wholeGame(meta));
        }
        await this.presenceChanged();
        return;
      }
      case "seats": {
        const me = this.connection(ws);
        const release = strings(message.release);
        const seats = me.seats.filter((seat) => !release.includes(seat));
        const held = this.holders(ws);
        for (const claim of Array.isArray(message.take) ? message.take : []) {
          const holder = held.get(claim.seat);
          // Someone else got there first: the seat is no longer whose the player saw it was.
          if ((holder ? this.connection(holder).id : null) !== (claim.from ?? null)) continue;
          if (holder) {
            const loser = this.connection(holder);
            holder.serializeAttachment({
              ...loser,
              seats: loser.seats.filter((seat) => seat !== claim.seat),
            } satisfies Connection);
            held.delete(claim.seat);
          }
          seats.push(claim.seat);
        }
        ws.serializeAttachment({
          ...me,
          name: String(message.name ?? ""),
          seats: this.inSeatOrder(seats),
          chosen: true,
        } satisfies Connection);
        await this.presenceChanged();
        return;
      }
      case "name": {
        const me = this.connection(ws);
        const name = String(message.name ?? "");
        if (name === me.name) return;
        ws.serializeAttachment({ ...me, name } satisfies Connection);
        await this.presenceChanged();
        return;
      }
      case "command": {
        // A command made against a log that has since moved on lost the race: drop it.
        // Its sender learns what won from the commands it receives.
        if (message.epoch !== meta.epoch || message.n !== this.length) return;
        this.sql.exec(
          "INSERT INTO commands (n, command, at) VALUES (?, ?, ?)",
          message.n,
          JSON.stringify(message.command),
          Date.now(),
        );
        this.length += 1;
        this.broadcast({
          type: "command",
          epoch: meta.epoch,
          n: message.n,
          command: message.command,
        });
        await this.statusChanged(message.status);
        return;
      }
      case "undo": {
        if (message.epoch !== meta.epoch || message.n !== this.length || this.length === 0) return;
        this.sql.exec("DELETE FROM commands WHERE n = ?", this.length - 1);
        this.length -= 1;
        meta.epoch += 1;
        this.saveMeta();
        this.broadcast(this.wholeGame(meta));
        await this.statusChanged(message.status);
        return;
      }
      case "newGame": {
        if (message.epoch !== meta.epoch || message.n !== this.length) return;
        this.sql.exec("DELETE FROM commands");
        this.length = 0;
        meta.setup = message.setup;
        meta.epoch += 1;
        this.saveMeta();
        this.broadcast(this.wholeGame(meta));
        // A seat is a rogue of the game: one the new game doesn't have is nobody's.
        let dropped = false;
        for (const other of this.sockets()) {
          const connection = this.connection(other);
          const seats = this.inSeatOrder(connection.seats);
          if (seats.length === connection.seats.length) continue;
          other.serializeAttachment({ ...connection, seats } satisfies Connection);
          dropped = true;
        }
        if (dropped) this.announce();
        await this.statusChanged(message.status);
        return;
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // Complete the closing handshake. Codes a peer may not send back get a plain close.
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    } catch {
      // Already closed: the runtime answered the close itself.
    }
    await this.presenceChanged(ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.presenceChanged(ws);
  }

  private saveMeta(): void {
    this.sql.exec(
      "INSERT INTO meta (id, value) VALUES (0, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value",
      JSON.stringify(this.meta),
    );
  }

  private commandsFrom(from: number): Command[] {
    return this.sql
      .exec<{ command: string }>("SELECT command FROM commands WHERE n >= ? ORDER BY n", from)
      .toArray()
      .map((row) => JSON.parse(row.command) as Command);
  }

  private wholeGame(meta: RoomMeta): ServerMessage {
    return { type: "game", epoch: meta.epoch, setup: meta.setup, commands: this.commandsFrom(0) };
  }

  /**
   * A connection's attachment. One in another shape (a connection an older
   * build of the room accepted) reads as a player still choosing, holding nothing.
   */
  private connection(ws: WebSocket): Connection {
    const kept = (ws.deserializeAttachment() ?? {}) as Partial<Connection>;
    const current = Array.isArray(kept.seats);
    return {
      id: String(kept.id ?? ""),
      name: String(kept.name ?? ""),
      seats: strings(kept.seats),
      chosen: current && kept.chosen === true,
      build: String(kept.build ?? ""),
      tab: String(kept.tab ?? ""),
      replaced: kept.replaced === true,
    };
  }

  /** The open connections, leaving out one that is closing and any that a newer one replaced. */
  private sockets(leaving?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving && !this.connection(ws).replaced);
  }

  private players(leaving?: WebSocket): Player[] {
    return this.sockets(leaving).map((ws) => {
      const { id, name, seats, chosen, build } = this.connection(ws);
      return { id, name, seats, chosen, build };
    });
  }

  /** Who holds each seat that is held, leaving out `me`. */
  private holders(me: WebSocket): Map<RogueId, WebSocket> {
    const held = new Map<RogueId, WebSocket>();
    for (const ws of this.sockets(me)) {
      for (const seat of this.connection(ws).seats) held.set(seat, ws);
    }
    return held;
  }

  /** These seats, each once, as the game orders its rogues; anything that isn't one of them is dropped. */
  private inSeatOrder(seats: RogueId[]): RogueId[] {
    return (this.meta?.setup.rogues ?? []).filter((rogue) => seats.includes(rogue));
  }

  /**
   * A tab that connects again takes the place of its older connection. That one
   * may be dead without the room knowing (nothing checks), and would otherwise
   * keep the tab's seats from it.
   */
  private replace(ws: WebSocket, tab: string): void {
    for (const other of this.sockets(ws)) {
      const connection = this.connection(other);
      if (connection.tab !== tab) continue;
      other.serializeAttachment({ ...connection, seats: [], replaced: true } satisfies Connection);
      try {
        other.close(CLOSE_REPLACED, "Replaced by a newer connection from the same tab");
      } catch {
        // Already closed.
      }
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The connection is closing; its close handler updates presence.
    }
  }

  private broadcast(message: ServerMessage, leaving?: WebSocket): void {
    for (const ws of this.sockets(leaving)) this.send(ws, message);
  }

  /** Tells every connection who is in the room and what each holds. */
  private announce(leaving?: WebSocket): void {
    const players = this.players(leaving);
    for (const ws of this.sockets(leaving)) {
      this.send(ws, { type: "presence", players, you: this.connection(ws).id });
    }
  }

  private async presenceChanged(leaving?: WebSocket): Promise<void> {
    this.announce(leaving);
    await this.publish(leaving);
  }

  /** Records what the client reported about the game, and lists it if the list would show a change. */
  private async statusChanged(status: GameStatus): Promise<void> {
    const meta = this.meta;
    if (!meta) return;
    if (meta.status.round === status.round && meta.status.over === status.over) return;
    meta.status = status;
    this.saveMeta();
    await this.publish();
  }

  /** Tells the lobby how this room looks now. */
  private async publish(leaving?: WebSocket): Promise<void> {
    const meta = this.meta;
    if (!meta) return;
    const last = this.sql
      .exec<{ at: number | null }>("SELECT MAX(at) AS at FROM commands")
      .one().at;
    const summary: RoomSummary = {
      code: meta.code,
      rogues: meta.setup.rogues,
      round: meta.status.round,
      over: meta.status.over,
      players: this.players(leaving),
      lastPlayed: last ?? meta.created,
      played: this.length > 0,
    };
    await this.env.LOBBY.getByName("lobby").update(summary);
  }
}
