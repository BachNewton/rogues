// The tests run on Node, but the server is typed for Workers alone: what they use of Node.
declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string);
    prepare(sql: string): { all(...values: unknown[]): Record<string, unknown>[] };
    exec(sql: string): void;
    close(): void;
  }
}
