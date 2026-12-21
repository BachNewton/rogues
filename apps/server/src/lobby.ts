/**
 * The list of online games: one Durable Object for the whole site. It hands out
 * room codes, and each room tells it how it looks whenever its listing would
 * change (someone joins or leaves, a round starts, the game ends).
 */
import { DurableObject } from "cloudflare:workers";
import { codeFor } from "./codes.ts";
import type { RoomCode, RoomSummary } from "./protocol.ts";
import type { Env } from "./worker.ts";

/** Unfinished games stay listed this long after their last command. */
export const LISTED_FOR_MS = 14 * 24 * 60 * 60 * 1000;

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

  /** Unfinished games that someone is in now or that were played recently, most recent first. */
  async list(): Promise<RoomSummary[]> {
    return this.sql
      .exec<{ summary: string }>(
        "SELECT summary FROM rooms WHERE over = 0 AND (connected > 0 OR last > ?) ORDER BY last DESC LIMIT 100",
        Date.now() - LISTED_FOR_MS,
      )
      .toArray()
      .map((row) => JSON.parse(row.summary) as RoomSummary);
  }
}
