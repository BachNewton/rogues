/**
 * The list of games: one Durable Object for the whole site. It hands out room
 * codes, and each room tells it how it looks whenever its listing would change
 * (someone joins, leaves or changes seats, a round starts, the game ends).
 *
 * Every game is a room, a game one player plays alone included, so the list
 * puts the games someone is in first, and leaves out a game nobody is in that
 * was never played: a room made and left at once is nothing to come back to.
 */
import { DurableObject } from "cloudflare:workers";
import type { RogueId } from "@rogues/engine";
import { codeFor } from "./codes.ts";
import type { Player, RoomCode, RoomSummary } from "./protocol.ts";
import type { Env } from "./worker.ts";

/** An unfinished game nobody is in stays listed this long after its last command. */
export const LISTED_FOR_MS = 14 * 24 * 60 * 60 * 1000;

/** A summary as stored: today's, or one an older build's room published. */
type Listed = Omit<RoomSummary, "players" | "played"> & {
  players: (Omit<Player, "seats"> & { seats?: RogueId[] })[];
  played?: boolean;
};

/**
 * A stored summary in today's shape. An older build's room never said whether
 * it was played, and listed it either way: it stays listed. Its players held
 * seats that weren't exclusive: they read as holding none.
 */
function current(room: Listed): RoomSummary {
  return {
    ...room,
    players: room.players.map((p) => ({ ...p, seats: p.seats ?? [] })),
    played: room.played ?? true,
  };
}

export class Lobby extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, summary TEXT NOT NULL, over INTEGER NOT NULL, connected INTEGER NOT NULL, last INTEGER NOT NULL)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS counter (id INTEGER PRIMARY KEY, next INTEGER NOT NULL)",
    );
  }

  /** A code no room has had yet. */
  async claimCode(): Promise<RoomCode> {
    const next = this.sql
      .exec<{ next: number }>(
        "INSERT INTO counter (id, next) VALUES (0, 1) ON CONFLICT (id) DO UPDATE SET next = next + 1 RETURNING next",
      )
      .one().next;
    return codeFor(next - 1);
  }

  async update(summary: RoomSummary): Promise<void> {
    this.sql.exec(
      "INSERT INTO rooms (code, summary, over, connected, last) VALUES (?, ?, ?, ?, ?) ON CONFLICT (code) DO UPDATE SET summary = excluded.summary, over = excluded.over, connected = excluded.connected, last = excluded.last",
      summary.code,
      JSON.stringify(summary),
      summary.over ? 1 : 0,
      summary.players.length,
      summary.lastPlayed,
    );
  }

  /**
   * Unfinished games: those someone is in now, then those played recently and
   * left, each most recent first.
   */
  async list(): Promise<RoomSummary[]> {
    return this.sql
      .exec<{ summary: string }>(
        "SELECT summary FROM rooms WHERE over = 0 AND (connected > 0 OR last > ?) ORDER BY connected > 0 DESC, last DESC LIMIT 200",
        Date.now() - LISTED_FOR_MS,
      )
      .toArray()
      .map((row) => current(JSON.parse(row.summary) as Listed))
      .filter((room) => room.players.length > 0 || room.played)
      .slice(0, 100);
  }
}
