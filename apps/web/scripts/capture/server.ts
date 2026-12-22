/**
 * Starts and stops a checkout's own dev server for a capture (`serve.ts` is the
 * server), and keeps the list of files that changed under it while it ran.
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";

export interface DevServer {
  /** The checkout it serves: a repository root. */
  checkout: string;
  /** Its address, with no trailing slash. */
  base: string;
  /** The files the page uses that were saved since `since` (a `Date.now()`), relative to the checkout. */
  changedSince(since: number): string[];
  stop(): Promise<void>;
}

const SERVE = join(import.meta.dirname, "serve.ts");

/** Ends the server's whole process tree: the Worker's runtime is a grandchild that outlives a plain kill. */
function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    if (process.platform === "win32") {
      execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      child.kill("SIGKILL");
    }
  } catch {
    // Already gone.
  }
}

export function startServer(checkoutPath: string): Promise<DevServer> {
  const checkout = resolve(checkoutPath);
  const web = join(checkout, "apps/web");
  if (!existsSync(join(web, "vite.config.ts"))) {
    return Promise.reject(new Error(`${checkout} isn't a Rogues checkout: it has no apps/web`));
  }
  const child = spawn(process.execPath, [SERVE], {
    cwd: web,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  const changes: { file: string; at: number }[] = [];
  const errors: string[] = [];
  child.stderr.on("data", (chunk: Buffer) => errors.push(chunk.toString()));
  // If this process dies without stopping it, the server sees stdin close and stops itself.
  const onExit = () => killTree(child);
  process.on("exit", onExit);

  const exited = new Promise<void>((done) => child.on("exit", () => done()));
  async function stop(): Promise<void> {
    process.off("exit", onExit);
    if (child.exitCode === null) {
      child.stdin.end("stop\n");
      const timer = setTimeout(() => killTree(child), 5000);
      await exited;
      clearTimeout(timer);
    }
  }

  return new Promise<DevServer>((ready, failed) => {
    const fail = (message: string) => {
      killTree(child);
      failed(new Error(message));
    };
    child.on("exit", (code) =>
      fail(`The dev server for ${checkout} stopped (exit ${code}).\n${errors.join("").trim()}`),
    );
    createInterface({ input: child.stdout }).on("line", (line) => {
      if (!line.startsWith("@capture ")) return;
      const message = JSON.parse(line.slice("@capture ".length)) as {
        ready?: number;
        failed?: string;
        changed?: string;
      };
      if (message.failed) fail(message.failed);
      if (message.changed) {
        changes.push({
          file: relative(checkout, message.changed).replaceAll("\\", "/"),
          at: Date.now(),
        });
      }
      if (message.ready) {
        ready({
          checkout,
          base: `http://localhost:${message.ready}`,
          changedSince: (since) => [
            ...new Set(changes.filter((c) => c.at >= since).map((c) => c.file)),
          ],
          stop,
        });
      }
    });
  });
}
