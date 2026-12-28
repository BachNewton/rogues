/**
 * What the tests run the Durable Objects on in place of the Workers runtime:
 * each object's storage is a SQLite database in memory, and its connections are
 * objects that keep what they were sent. `vitest.config.ts` puts this module in
 * place of `cloudflare:workers`.
 */
import { DatabaseSync } from "node:sqlite";
import type { ServerMessage } from "../protocol.ts";

/** The base class the runtime gives Durable Objects. */
export class DurableObject<Env> {
  constructor(
    protected readonly ctx: DurableObjectState,
    protected readonly env: Env,
  ) {}
}

/** The server's end of a connection, as a room sees it. */
export class FakeSocket {
  readonly sent: ServerMessage[] = [];
  closed: { code: number | undefined; reason: string | undefined } | null = null;
  private attachment: unknown = null;

  send(data: string): void {
    if (this.closed) throw new Error("Closed");
    this.sent.push(JSON.parse(data) as ServerMessage);
  }
  close(code?: number, reason?: string): void {
    this.closed ??= { code, reason };
  }
  accept(): void {}
  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
}

/** An object's state: its storage, and the connections it has accepted that are still open. */
export class FakeState {
  private db = new DatabaseSync(":memory:");
  readonly accepted: FakeSocket[] = [];

  readonly storage = {
    sql: {
      exec: (sql: string, ...values: unknown[]) => {
        const rows = this.db.prepare(sql).all(...values);
        return { toArray: () => rows, one: () => rows[0] };
      },
    },
    transactionSync: <T>(change: () => T): T => {
      this.db.exec("BEGIN");
      try {
        const done = change();
        this.db.exec("COMMIT");
        return done;
      } catch (e) {
        this.db.exec("ROLLBACK");
        throw e;
      }
    },
    deleteAll: async () => {
      this.db.close();
      this.db = new DatabaseSync(":memory:");
    },
  };

  /** The names of the tables it stores. */
  tables(): unknown[] {
    return this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name);
  }

  acceptWebSocket(ws: FakeSocket): void {
    this.accepted.push(ws);
  }
  getWebSockets(): FakeSocket[] {
    return this.accepted.filter((ws) => !ws.closed);
  }
}

export function stateOf(fake: FakeState): DurableObjectState {
  return fake as unknown as DurableObjectState;
}
