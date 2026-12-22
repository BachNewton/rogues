/**
 * One checkout's dev server, for `pnpm shot` and `pnpm film`: Vite with the
 * rooms' Worker, as `pnpm dev` runs it, on a port of its own. `server.ts`
 * starts this as a child process whose working directory is the checkout's
 * `apps/web`, so a capture never goes through a server someone else is using.
 *
 * It loads Vite from the checkout it serves, not from the checkout this file
 * is in: the two differ when a "before" is filmed. It speaks to `server.ts` in
 * lines on stdout that start with `@capture`, and stops when told to on stdin,
 * or when stdin closes because its parent is gone.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Where the search for a free port starts: clear of `pnpm dev`'s 5173. */
const FIRST_PORT = 5400;

function say(message: Record<string, unknown>): void {
  process.stdout.write(`@capture ${JSON.stringify(message)}\n`);
}

const web = process.cwd();
const entry = join(web, "node_modules/vite/dist/node/index.js");
if (!existsSync(entry)) {
  say({ failed: `${web} has no dependencies installed: run pnpm install in that checkout` });
  process.exit(1);
}

const vite = (await import(pathToFileURL(entry).href)) as typeof import("vite");
const server = await vite.createServer({
  root: web,
  configFile: join(web, "vite.config.ts"),
  logLevel: "error",
  clearScreen: false,
  server: { port: FIRST_PORT, strictPort: false },
  plugins: [
    {
      // A saved file that the page uses re-renders or reloads the page: a capture must know.
      name: "rogues-capture-changes",
      handleHotUpdate(ctx) {
        if (ctx.modules.length > 0 || ctx.file.endsWith(".html")) say({ changed: ctx.file });
      },
    },
  ],
});
await server.listen();
const address = server.httpServer?.address();
if (!address || typeof address === "string") {
  say({ failed: "The dev server has no port" });
  process.exit(1);
}
say({ ready: address.port });

let stopping = false;
async function stop(): Promise<void> {
  if (stopping) return;
  stopping = true;
  await server.close();
  process.exit(0);
}
process.stdin.on("data", () => void stop());
process.stdin.on("end", () => void stop());
