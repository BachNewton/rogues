import { createReadStream, existsSync, mkdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { unstable_startWorker } from "wrangler";
import { changesStamp } from "./scripts/engineStamp.ts";
import { buildInfo, ROOT } from "./scripts/git.ts";

/**
 * Dev only: serves bug reports from the gitignored `reports/` folder at the
 * repository root, so `/?report=<file>` can load one. Never part of a build.
 */
function devReports(): Plugin {
  const folder = join(ROOT, "reports");
  return {
    name: "rogues-dev-reports",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__reports/", (req, res) => {
        const name = basename(decodeURIComponent((req.url ?? "").split("?")[0] ?? ""));
        const file = join(folder, name);
        if (!name.endsWith(".json") || !existsSync(file)) {
          res.statusCode = 404;
          res.end(`No report ${name} in reports/`);
          return;
        }
        res.setHeader("Content-Type", "application/json");
        createReadStream(file).pipe(res);
      });
    },
  };
}

/**
 * Dev only: sends `/?render…` to the isolation page (`src/dev/isolate.html`),
 * which draws one view in an example state without loading the game. Never
 * part of a build: only `index.html` is built, and nothing in it imports `src/dev`.
 */
function devIsolation(): Plugin {
  return {
    name: "rogues-dev-isolation",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (
          (url.pathname === "/" || url.pathname === "/index.html") &&
          url.searchParams.has("render")
        ) {
          req.url = `/src/dev/isolate.html${url.search}`;
        }
        next();
      });
    },
  };
}

/**
 * Dev only: runs the Worker and its Durable Objects (apps/server, configured in
 * wrangler.jsonc) locally with Wrangler, and sends `/api` to it, WebSockets
 * included. Rooms persist in `.wrangler/state` between runs.
 */
function devServer(): Plugin {
  let worker: Awaited<ReturnType<typeof unstable_startWorker>> | null = null;
  return {
    name: "rogues-dev-server",
    apply: "serve",
    async config() {
      // Vitest loads this config too; tests never need the Worker.
      if (process.env.VITEST) return;
      // Wrangler requires the assets folder to exist; Vite serves the client itself.
      mkdirSync(join(import.meta.dirname, "dist"), { recursive: true });
      worker = await unstable_startWorker({ config: join(import.meta.dirname, "wrangler.jsonc") });
      const target = (await worker.url).href;
      return { server: { proxy: { "/api": { target, ws: true } } } };
    },
    configureServer(server) {
      server.httpServer?.on("close", () => void worker?.dispose());
    },
  };
}

/**
 * Dev only: keeps `__BUILD__` true while the dev server runs. A build works it
 * out once; here an edit to the engine changes the engine's fingerprint, so the
 * page reloads with the new one, and the games made before the edit are out of
 * date from then on, as they are after a deploy.
 */
function devBuildInfo(): Plugin {
  const file = resolve(import.meta.dirname, "src/build.ts").replaceAll("\\", "/");
  return {
    name: "rogues-dev-build-info",
    apply: "serve",
    transform(code, id) {
      if (id.split("?")[0] !== file) return;
      return { code: code.replace("= __BUILD__", `= ${JSON.stringify(buildInfo())}`), map: null };
    },
    hotUpdate({ file: changed, modules }) {
      if (!changesStamp(changed)) return;
      return [...modules, ...(this.environment.moduleGraph.getModulesByFile(file) ?? [])];
    },
  };
}

export default defineConfig({
  plugins: [react(), devReports(), devIsolation(), devServer(), devBuildInfo()],
  define: {
    // The commit this build came from, carried by every bug report, and its engine, by every room.
    __BUILD__: JSON.stringify(buildInfo()),
  },
});
