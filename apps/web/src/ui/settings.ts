/**
 * The player's own settings: kept on this device, like their name, and never
 * sent to a room, so each player has the game their own way. Nothing that
 * screens in a room have to agree on is one: how fast the game goes is
 * `game/speed.ts`.
 */
import type { ReactNode } from "react";

export interface Setting {
  id: string;
  /** Its row on the Settings screen; `focused` while the keyboard's cursor is on it. */
  row: (focused: boolean) => ReactNode;
  /** Left or right while it's highlighted: a step down or up. */
  step: (by: -1 | 1) => void;
}

/**
 * The settings there are, in the order the Settings screen lists them. The
 * game menu and the title screen offer Settings while there is at least one
 * (`offersSettings`).
 */
export const SETTINGS: readonly Setting[] = [];

export function offersSettings(): boolean {
  return SETTINGS.length > 0;
}
