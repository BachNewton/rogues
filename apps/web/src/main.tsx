import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { loadReportFromUrl } from "./report/report.ts";
import "./skins/index.ts";
import "./ui/sync.ts";
// Returns to the online room this tab was in, if any, and reconnects when the network comes back.
import "./net/online.ts";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Dev only: `/?report=<file>` loads a bug report from the repository's reports/ folder.
// Production builds drop this, and only the dev server serves that folder.
if (import.meta.env.DEV) void loadReportFromUrl();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
