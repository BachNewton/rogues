/** The game menu (Esc): what it lists, and opening it. */

import type { ClientContext } from "../report/format.ts";
import { captureClient } from "../report/report.ts";
import { useUi } from "./store.ts";

export const SYSTEM_ITEMS = [
  { id: "report", label: "Report a bug or give feedback" },
  { id: "credits", label: "Credits" },
  { id: "close", label: "Close" },
] as const;

export type SystemItemId = (typeof SYSTEM_ITEMS)[number]["id"];

let openedOver: ClientContext | null = null;

/** Opens the game menu, first noting what the screen was showing for any report filed from it. */
export function openSystemMenu(): void {
  openedOver = captureClient();
  useUi.getState().setSystem("menu");
}

/** What the screen was showing when the game menu was last opened. */
export function clientAtOpen(): ClientContext {
  return openedOver ?? captureClient();
}

export function runSystemItem(id: SystemItemId): void {
  const ui = useUi.getState();
  if (id === "report" || id === "credits") ui.setSystem(id);
  else ui.setSystem(null);
}
