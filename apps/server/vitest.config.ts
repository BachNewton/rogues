import { defineConfig } from "vitest/config";

export default defineConfig({
  // Durable Objects run only in the Workers runtime: tests run them on a stand-in for it.
  test: {
    alias: {
      "cloudflare:workers": new URL("./src/testing/workers.ts", import.meta.url).pathname,
    },
  },
});
