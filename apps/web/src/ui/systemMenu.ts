/** The game menu (Esc): what it lists, and opening it. */

import { useOnline } from "../net/online.ts";
import type { ClientContext } from "../report/format.ts";
import { captureClient } from "../report/report.ts";
import { SYSTEM_ITEMS, type SystemItem } from "../view/SystemMenu.tsx";
import { leaveGame } from "./rooms.ts";
import { useUi } from "./store.ts";

export type { SystemItem, SystemItemId } from "../view/SystemMenu.tsx";

/** What the menu lists now. A game with no room has no players, and nothing to leave. */
export function systemItems(): readonly SystemItem[] {
  if (useOnline.getState().room) return SYSTEM_ITEMS;
  return SYSTEM_ITEMS.filter((item) => item.id === "settings" || item.id === "credits");
}

/**
 * The place of the header's report button among what the menu's cursor steps
 * through: before the first item, so up from the first item reaches it.
 */
export const REPORT_INDEX = -1;

/** Opens the report form, from the header's button on any of the menu's screens. */
export function openReport(): void {
  useUi.getState().setSystem("report");
}

export { SETTINGS } from "./settings.ts";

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

export function runSystemItem(id: SystemItem["id"]): void {
  if (id === "leave") leaveGame();
  else useUi.getState().setSystem(id);
}
