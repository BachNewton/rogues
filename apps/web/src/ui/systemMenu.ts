/** The game menu (Esc): what it lists, and opening it. */

import { hostOnline } from "../net/online.ts";
import type { ClientContext } from "../report/format.ts";
import { captureClient } from "../report/report.ts";
import { useUi } from "./store.ts";

export const SYSTEM_ITEMS = [
  { id: "multiplayer", label: "Multiplayer" },
  { id: "report", label: "Report a bug or give feedback" },
  { id: "credits", label: "Credits" },
] as const;

export type SystemItemId = (typeof SYSTEM_ITEMS)[number]["id"];

/** Hosts the game on screen online, then asks for a seat. */
export async function host(): Promise<void> {
  useUi.getState().setSystemNotice("Hosting…");
  try {
    await hostOnline();
    useUi.getState().setSystem("seat");
  } catch (e) {
    useUi.getState().setSystemNotice(e instanceof Error ? e.message : String(e));
  }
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
  useUi.getState().setSystem(id);
}
