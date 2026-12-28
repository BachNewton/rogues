/**
 * The list of campaigns: one Durable Object for the whole site (not the lobby
 * players gather in, which is a room between two scenarios). It hands out room
 * codes, and each room tells it how it looks when it's made and whenever its
 * listing would change (someone joins, leaves or changes seats, a scenario
 * starts or ends, a round starts).
 *
 * The title screen asks it which campaigns there are to join: those someone is
 * in now, and those the device remembers, whether or not anyone is. One that
 * nobody is in is never listed for a device that doesn't know it.
 */
import { DurableObject } from "cloudflare:workers";
import { codeFor } from "./codes.ts";
import type { RoomCode, RoomSummary } from "./protocol.ts";
import type { Env } from "./worker.ts";

/** The most campaigns listed that someone is in, and the most a device can name. */
export const LIST_MAX = 100;

export class Lobby extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS campaigns (code TEXT PRIMARY KEY, summary TEXT NOT NULL, connected INTEGER NOT NULL, last INTEGER NOT NULL)",
    );
    // Only those someone is in: a list reads no others, however many there are.
    this.sql.exec("CREATE INDEX IF NOT EXISTS occupied ON campaigns (last) WHERE connected > 0");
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

  /** Lists a room just made. */
  async add(summary: RoomSummary): Promise<void> {
    this.sql.exec(
      "INSERT INTO campaigns (summary, connected, last, code) VALUES (?, ?, ?, ?)",
      JSON.stringify(summary),
      summary.players.length,
      summary.lastPlayed,
      summary.code,
    );
  }

  /** Lists a room as it is now. One no longer listed stays so: a late update never brings a deleted campaign back. */
  async update(summary: RoomSummary): Promise<void> {
    this.sql.exec(
      "UPDATE campaigns SET summary = ?, connected = ?, last = ? WHERE code = ?",
      JSON.stringify(summary),
      summary.players.length,
      summary.lastPlayed,
      summary.code,
    );
  }

  /** Takes a deleted campaign off the list for good. */
  async remove(code: RoomCode): Promise<void> {
    this.sql.exec("DELETE FROM campaigns WHERE code = ?", code);
  }

  /**
   * The campaigns someone is in now, then those of these that nobody is in,
   * each last played first. A code that names no campaign any more is left out.
   */
  async list(codes: RoomCode[]): Promise<RoomSummary[]> {
    const now = this.summaries(
      "SELECT summary FROM campaigns WHERE connected > 0 ORDER BY last DESC LIMIT ?",
      LIST_MAX,
    );
    const asked = [...new Set(codes)].slice(0, LIST_MAX);
    if (asked.length === 0) return now;
    const asleep = this.summaries(
      `SELECT summary FROM campaigns WHERE code IN (${asked.map(() => "?").join(", ")}) ORDER BY last DESC`,
      ...asked,
    ).filter((room) => !now.some((other) => other.code === room.code));
    return [...now, ...asleep];
  }

  private summaries(sql: string, ...values: (string | number)[]): RoomSummary[] {
    return this.sql
      .exec<{ summary: string }>(sql, ...values)
      .toArray()
      .map((row) => JSON.parse(row.summary) as RoomSummary);
  }
}
