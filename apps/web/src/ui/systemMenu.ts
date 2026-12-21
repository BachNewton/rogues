/** The game menu (Esc): what it lists, and opening it. */

import { useOnline } from "../net/online.ts";
import type { ClientContext } from "../report/format.ts";
import { captureClient } from "../report/report.ts";
import { leaveGame } from "./rooms.ts";
import { useUi } from "./store.ts";

const ITEMS = [
  { id: "players", label: "Players and seats" },
  { id: "report", label: "Report a bug or give feedback" },
  { id: "credits", label: "Credits" },
  { id: "leave", label: "Leave game" },
] as const;

export type SystemItem = (typeof ITEMS)[number];
export type SystemItemId = SystemItem["id"];

/** What the menu lists now. A game with no room has no players, and nothing to leave. */
export function systemItems(): readonly SystemItem[] {
  if (useOnline.getState().room) return ITEMS;
  return ITEMS.filter((item) => item.id === "report" || item.id === "credits");
}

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
  if (id === "leave") leaveGame();
  else useUi.getState().setSystem(id);
}
