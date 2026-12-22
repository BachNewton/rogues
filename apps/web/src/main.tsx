import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { loadReportFromUrl } from "./report/report.ts";
import "./styles/index.ts";
import "./ui/sync.ts";
import "./ui/handOver.ts";
import "./ui/pileList.ts";
import { openAddress } from "./ui/rooms.ts";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

// Dev only: `/?report=<file>` loads a bug report from the repository's reports/ folder.
// Production builds drop this, and only the dev server serves that folder.
if (import.meta.env.DEV) void loadReportFromUrl();

// The room the address names, if it names one; else the title screen.
openAddress();

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
