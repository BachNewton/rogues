import { createReadStream, existsSync } from "node:fs";
import { basename, join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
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

export default defineConfig({
  plugins: [react(), devReports()],
  define: {
    // The commit this build came from, carried by every bug report.
    __BUILD__: JSON.stringify(buildInfo()),
  },
});
