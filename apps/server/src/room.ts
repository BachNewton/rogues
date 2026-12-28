/**
 * One campaign: a Durable Object named by its room code. It stores the
 * storybook, the scenarios finished, and the setup and command log of the one
 * being played, in SQLite. It puts the commands players send in order, and
 * relays each one to every connection. It takes a change to the log only from a
 * client that made it on the log as it is. It never runs the engine (see
 * `protocol.ts`).
 *
 * Everything is stored before the room's own copy of it changes, so a write that
 * fails leaves the room as it was.
 *
 * The room also passes on who plays which rogue. It never decides it: seats are
 * shared, so any number of connections may hold the same rogue, and the room
 * accepts any rogue's command from anyone.
 *
 * Connections use the WebSocket Hibernation API, so a room nobody is acting in
 * costs no compute. Everything a connection needs to keep (its name and seats)
 * lives in its attachment, and the room's own state in SQLite, so both survive
 * hibernation.
 */

import { DurableObject } from "cloudflare:workers";
import type { Command, GameSetup, RogueId } from "@rogues/engine";
import {
  type Book,
  CLOSE_DELETED,
  CLOSE_NO_ROOM,
  type ClientMessage,
  type GameStatus,
  type Person,
  type Place,
  type Player,
  type RoomCode,
  type RoomSummary,
  type ServerMessage,
  type Tale,
} from "./protocol.ts";
import type { Env } from "./worker.ts";

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The longest attention message relayed, in characters: a real one is under 200. */
const ATTENTION_MAX = 1000;

/** The scenario being played, but for its commands, which have a table of their own. */
interface RoomGame {
  /** The stamp of the client that began it, passed on to every client that connects. */
  stamp: string;
  setup: GameSetup;
  /** The setup's id, which the log's first command comes after. */
  root: string;
  /** How far everyone has been moved on in what the game plays back. */
  place: Place;
  status: GameStatus;
  /** Everyone who has held a rogue in it. */
  people: Person[];
}

/** The room's own record, stored as one row. */
interface Campaign {
  code: RoomCode;
  /** How many times the log has been rewritten (a scenario begun, ended or restarted, an undo or back-out). */
  epoch: number;
  /**
   * Where the log of the scenario being played starts in the table of commands.
   * Each scenario's follows the last one's, which stays: deleting it would cost
   * as many of the day's rows as playing it did.
   */
  from: number;
  book: Book;
  /** The scenarios finished, oldest first. */
  tales: Tale[];
  /** Null in the lobby. */
  game: RoomGame | null;
  /** When it was made, or a scenario last begun or ended. */
  last: number;
}

/** What a connection keeps: its player, and whether it has said hello. One that hasn't is nobody yet. */
interface Attachment {
  player: Player;
  joined: boolean;
}

export class Room extends DurableObject<Env> {
  private readonly sql: SqlStorage;
  private campaign: Campaign | null;
  /** How many commands the log of the scenario being played holds. */
  private length: number;
  /** The id that log ends with: its last command's, or its setup's; null in the lobby. */
  private last: string | null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS campaign (id INTEGER PRIMARY KEY, value TEXT NOT NULL)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY, id TEXT NOT NULL, command TEXT NOT NULL, at INTEGER NOT NULL)",
    );
    const row = this.sql
      .exec<{ value: string }>("SELECT value FROM campaign WHERE id = 0")
      .toArray()[0];
    this.campaign = row ? (JSON.parse(row.value) as Campaign) : null;
    // From the last command's place: counting them would read a row for each.
    const last = this.sql
      .exec<{ n: number; id: string }>("SELECT n, id FROM log ORDER BY n DESC LIMIT 1")
      .toArray()[0];
    this.length = last ? last.n + 1 - (this.campaign?.from ?? 0) : 0;
    const root = this.campaign?.game?.root ?? null;
    this.last = last && this.length > 0 ? last.id : root;
  }

  /** Makes the room for a new campaign, in its lobby. Called once, by the Worker. */
  async create(code: RoomCode): Promise<void> {
    if (this.campaign) throw new Error(`Room ${code} already exists`);
    const campaign: Campaign = {
      code,
      epoch: 0,
      from: 0,
      book: { page: null, open: true },
      tales: [],
      game: null,
      last: Date.now(),
    };
    this.store(campaign);
    await this.env.LOBBY.getByName("lobby").add(this.summary(campaign));
  }

  /**
   * Deletes the campaign for good: everything stored, and every connection with it,
   * told why. The Worker then takes it off the list. Deleting a room that
   * doesn't exist does nothing.
   */
  async delete(): Promise<void> {
    this.campaign = null;
    this.length = 0;
    this.last = null;
    await this.ctx.storage.deleteAll();
    for (const ws of this.sockets()) {
      try {
        ws.close(CLOSE_DELETED, "The campaign was deleted");
      } catch {
        // Closing already.
      }
    }
  }

  /** Opens a WebSocket to the room. The Worker has already checked it's an upgrade. */
  override async fetch(): Promise<Response> {
    const [client, server] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    if (!this.campaign) {
      // A browser can't read a refused upgrade's status, so the answer is a close code it can read.
      server.accept();
      server.close(CLOSE_NO_ROOM, "No such room");
      return new Response(null, { status: 101, webSocket: client });
    }
    const player: Player = {
      id: crypto.randomUUID(),
      who: "",
      name: "",
      seats: [],
      chosen: false,
      build: "",
    };
    this.keep(server, player, false);
    this.ctx.acceptWebSocket(server);
    const { game, epoch } = this.campaign;
    this.send(server, {
      type: "stamp",
      stamp: game?.stamp ?? null,
      epoch,
      last: this.last,
      playing: this.players().length,
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    const campaign = this.campaign;
    if (!campaign || typeof data !== "string") return;
    let message: ClientMessage;
    try {
      message = JSON.parse(data) as ClientMessage;
    } catch {
      return;
    }
    const { game } = campaign;
    switch (message.type) {
      case "hello": {
        this.keep(ws, {
          ...this.player(ws),
          who: String(message.who ?? ""),
          name: String(message.name ?? ""),
          seats: this.seatsOf(strings(message.seats)),
          chosen: message.chosen === true,
          build: String(message.build ?? ""),
        });
        const { have, last } = message;
        if (!game) {
          this.send(ws, this.lobby(campaign));
        } else if (
          message.epoch === campaign.epoch &&
          have !== null &&
          last !== null &&
          last === this.idAt(campaign, game, have)
        ) {
          this.send(ws, {
            type: "synced",
            epoch: campaign.epoch,
            from: have,
            commands: this.commandsFrom(campaign, have),
            place: game.place,
          });
        } else {
          this.send(ws, this.wholeGame(campaign, game));
        }
        await this.presenceChanged();
        return;
      }
      case "seats": {
        this.keep(ws, {
          ...this.player(ws),
          name: String(message.name ?? ""),
          seats: this.seatsOf(strings(message.seats)),
          chosen: true,
        });
        await this.presenceChanged();
        return;
      }
      case "name": {
        const me = this.player(ws);
        const name = String(message.name ?? "");
        if (name === me.name) return;
        this.keep(ws, { ...me, name });
        await this.presenceChanged();
        return;
      }
      case "book": {
        // Only in the lobby: one that a start got ahead of has nothing left to turn.
        if (game) return;
        const { page, open } = message.book;
        const book = { page: typeof page === "string" ? page : null, open: open !== false };
        this.broadcast(this.lobby(this.store({ ...campaign, book })));
        return;
      }
      case "start": {
        // Two players may press Start at once: the first begins the scenario, for both.
        if (game || message.epoch !== campaign.epoch) {
          this.refuse(ws, campaign, message.id);
          return;
        }
        const begun: RoomGame = {
          stamp: String(message.stamp),
          setup: message.setup,
          root: String(message.id),
          place: { n: 0, step: 0 },
          status: message.status,
          people: [],
        };
        const next = this.newLog({ ...campaign, last: Date.now(), game: begun });
        // Whoever holds none of its rogues is watching it.
        for (const socket of this.sockets()) {
          const player = this.player(socket);
          this.keep(
            socket,
            { ...player, seats: this.seatsOf(player.seats), chosen: true },
            this.joined(socket),
          );
        }
        this.broadcast(this.wholeGame(next, begun));
        await this.presenceChanged();
        return;
      }
      case "finish": {
        if (!game || !this.follows(campaign, message)) {
          this.refuse(ws, campaign, null);
          return;
        }
        const { done } = game.status;
        const scenario = game.setup.scenario ?? null;
        const now = Date.now();
        const { people, setup } = game;
        const tale = done && scenario && { scenario, at: now, rogues: setup.rogues, people, done };
        const next = this.newLog({
          ...campaign,
          tales: tale ? [...campaign.tales, tale] : campaign.tales,
          game: null,
          last: now,
          // At the page of the scenario just played, where what came of it is written.
          book: { page: scenario, open: true },
        });
        this.broadcast(this.lobby(next));
        await this.publish();
        return;
      }
      case "command": {
        // One made on anything but the log as it is lost a race, or was made on top
        // of one that did: its sender learns what won from the commands it receives.
        if (!game || !this.follows(campaign, message)) {
          this.refuse(ws, campaign, message.id);
          return;
        }
        const { id, command } = message;
        this.sql.exec(
          "INSERT INTO log (n, id, command, at) VALUES (?, ?, ?, ?)",
          campaign.from + this.length,
          id,
          JSON.stringify(command),
          Date.now(),
        );
        this.length += 1;
        this.last = id;
        this.broadcast({ type: "command", epoch: campaign.epoch, id, command });
        await this.statusChanged(message.status);
        return;
      }
      case "undo": {
        const { keep } = message;
        if (!game || !this.follows(campaign, message)) {
          this.refuse(ws, campaign, message.id);
          return;
        }
        if (!Number.isInteger(keep) || keep < 0 || keep >= this.length) return;
        // Whoever made what was cut had been moved past all that is left.
        const kept: RoomGame = { ...game, place: { n: keep, step: 0 } };
        const next = this.cut({ ...campaign, game: kept }, kept, keep);
        this.broadcast(this.wholeGame(next, kept));
        await this.statusChanged(message.status);
        return;
      }
      case "place": {
        // Only ever further on, and only in the last command: a press that a command, or
        // another press at the same step, got ahead of has nothing left to move.
        const { n, step } = message.place;
        if (!game || !this.follows(campaign, message)) {
          this.refuse(ws, campaign, null);
          return;
        }
        if (n !== this.length - 1) return;
        const passed = game.place.n === n ? game.place.step : 0;
        if (!Number.isInteger(step) || step <= passed) return;
        const place = { n, step };
        this.store({ ...campaign, game: { ...game, place } });
        this.broadcast({ type: "place", epoch: campaign.epoch, place }, ws);
        return;
      }
      case "attention": {
        // Relayed as it comes, to everyone else: nothing is stored, so a room asleep stays cheap.
        if (typeof message.rogue !== "string" || data.length > ATTENTION_MAX) return;
        const from = this.player(ws).id;
        this.broadcast(
          { type: "attention", player: from, rogue: message.rogue, on: message.on ?? null },
          ws,
        );
        return;
      }
      case "newGame": {
        if (!game || !this.follows(campaign, message)) {
          this.refuse(ws, campaign, message.id);
          return;
        }
        const { setup, id } = message;
        const fresh: RoomGame = { ...game, setup, root: String(id), place: { n: 0, step: 0 } };
        this.broadcast(this.wholeGame(this.newLog({ ...campaign, game: fresh }), fresh));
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

  /** The one way the room's record changes: stored, and only then the room's own. */
  private store(campaign: Campaign): Campaign {
    this.sql.exec(
      "INSERT INTO campaign (id, value) VALUES (0, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value",
      JSON.stringify(campaign),
    );
    this.campaign = campaign;
    return campaign;
  }

  /** Whether a change was made on the log as it is: the one test for everything that changes it. */
  private follows({ epoch }: Campaign, made: { epoch: number; after: string | null }): boolean {
    return made.epoch === epoch && made.after === this.last;
  }

  /** Tells a client that a change of its was dropped, and what the log ends with. */
  private refuse(ws: WebSocket, { epoch }: Campaign, id: string | null): void {
    this.send(ws, { type: "refused", epoch, last: this.last, id });
  }

  /** The id the log's first `n` commands end with; null when it doesn't have so many. */
  private idAt({ from }: Campaign, { root }: RoomGame, n: number): string | null {
    if (n === this.length) return this.last;
    if (n === 0) return root;
    const row = this.sql
      .exec<{ id: string }>("SELECT id FROM log WHERE n = ? AND n >= ?", from + n - 1, from)
      .toArray()[0];
    return row?.id ?? null;
  }

  /** Stores the campaign with its log cut back to its first `keep` commands, so nothing made on it before counts any more. */
  private cut(campaign: Campaign, game: RoomGame, keep: number): Campaign {
    const last = this.idAt(campaign, game, keep);
    const next = { ...campaign, epoch: campaign.epoch + 1 };
    // Both or neither: a log cut short under the old epoch would be one no client has.
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM log WHERE n >= ?", campaign.from + keep);
      this.store(next);
    });
    this.length = keep;
    this.last = last;
    return next;
  }

  /** Stores the campaign with an empty log, after the one there was. */
  private newLog(campaign: Campaign): Campaign {
    const { epoch, from, game } = campaign;
    const next = this.store({ ...campaign, epoch: epoch + 1, from: from + this.length });
    this.length = 0;
    this.last = game?.root ?? null;
    return next;
  }

  /** The log's commands from its `have`th on. */
  private commandsFrom({ from }: Campaign, have: number): Command[] {
    return this.sql
      .exec<{ command: string }>("SELECT command FROM log WHERE n >= ? ORDER BY n", from + have)
      .toArray()
      .map((row) => JSON.parse(row.command) as Command);
  }

  private wholeGame(campaign: Campaign, { stamp, setup, place }: RoomGame): ServerMessage {
    const commands = this.commandsFrom(campaign, 0);
    return { type: "game", epoch: campaign.epoch, stamp, setup, commands, place };
  }

  private lobby({ epoch, book, tales }: Campaign): ServerMessage {
    return { type: "lobby", epoch, book, tales };
  }

  /** Who a connection is: its attachment. */
  private player(ws: WebSocket): Player {
    return (ws.deserializeAttachment() as Attachment).player;
  }

  private joined(ws: WebSocket): boolean {
    return (ws.deserializeAttachment() as Attachment).joined;
  }

  private keep(ws: WebSocket, player: Player, joined = true): void {
    ws.serializeAttachment({ player, joined } satisfies Attachment);
  }

  /** The open connections, leaving out one that is closing. */
  private sockets(leaving?: WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => ws !== leaving);
  }

  /** The connections that have said hello: the players in the room. */
  private members(leaving?: WebSocket): WebSocket[] {
    return this.sockets(leaving).filter((ws) => this.joined(ws));
  }

  private players(leaving?: WebSocket): Player[] {
    return this.members(leaving).map((ws) => this.player(ws));
  }

  /** These seats, each once: in a scenario, as it orders its rogues, dropping any it doesn't have; in the lobby, as they were picked. */
  private seatsOf(seats: RogueId[]): RogueId[] {
    const game = this.campaign?.game;
    if (game) return game.setup.rogues.filter((rogue) => seats.includes(rogue));
    return [...new Set(seats)];
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // The connection is closing; its close handler updates presence.
    }
  }

  private broadcast(message: ServerMessage, leaving?: WebSocket): void {
    for (const ws of this.members(leaving)) this.send(ws, message);
  }

  /** Tells every connection who is in the room and what each holds. */
  private announce(leaving?: WebSocket): void {
    const players = this.players(leaving);
    for (const ws of this.members(leaving)) {
      this.send(ws, { type: "presence", players, you: this.player(ws).id });
    }
  }

  private async presenceChanged(leaving?: WebSocket): Promise<void> {
    this.announce(leaving);
    this.takePart();
    await this.publish(leaving);
  }

  /** Writes down everyone holding a rogue in the scenario being played, under the name they go by now. */
  private takePart(): void {
    const { campaign } = this;
    if (!campaign?.game) return;
    const people = new Map(campaign.game.people.map((p) => [p.who, p]));
    for (const { who, name, seats } of this.players()) {
      if (who !== "" && (people.has(who) || seats.length > 0)) people.set(who, { who, name });
    }
    const game = { ...campaign.game, people: [...people.values()] };
    if (JSON.stringify(game.people) !== JSON.stringify(campaign.game.people))
      this.store({ ...campaign, game });
  }

  /** Records what the client reported about the scenario, and lists it if the list would show a change. */
  private async statusChanged(status: GameStatus): Promise<void> {
    const { campaign } = this;
    if (!campaign?.game) return;
    if (JSON.stringify(campaign.game.status) === JSON.stringify(status)) return;
    this.store({ ...campaign, game: { ...campaign.game, status } });
    await this.publish();
  }

  /** Tells the list how this room looks now. */
  private async publish(leaving?: WebSocket): Promise<void> {
    if (!this.campaign) return;
    await this.env.LOBBY.getByName("lobby").update(this.summary(this.campaign, leaving));
  }

  private summary(campaign: Campaign, leaving?: WebSocket): RoomSummary {
    const { code, game, tales, book } = campaign;
    const players = this.players(leaving);
    const picked = [...new Set(players.flatMap((p) => p.seats))];
    const last = tales.at(-1);
    // The last command is the latest: a finished scenario's stay, so looking through them all would read ever more rows.
    const played = this.sql
      .exec<{ at: number }>("SELECT at FROM log ORDER BY n DESC LIMIT 1")
      .toArray()[0]?.at;
    // Each person once, under the name they last went by.
    const people = new Map(
      [...tales, ...(game ? [game] : [])].flatMap((t) => t.people).map((p) => [p.who, p]),
    );
    return {
      code,
      stamp: game?.stamp ?? null,
      scenario: game
        ? (game.setup.scenario ?? null)
        : (last?.scenario ?? (book.open ? null : book.page)),
      round: game?.status.round ?? null,
      finished: game ? game.status.done !== null : last !== undefined,
      rogues: game ? game.setup.rogues : picked.length > 0 ? picked : (last?.rogues ?? []),
      players,
      people: [...people.values()],
      lastPlayed: Math.max(played ?? 0, campaign.last),
    };
  }
}
