/**
 * What every view is drawn from: the game's state, the last result, and the
 * UI state that changes how things look (cursor, open menu, device). The live
 * game builds it from the stores (`useScene`); the dev isolation route builds
 * it from an example run through the engine (`dev/examples.ts`). Each pure view
 * has a function that turns a scene into its props, so both draw the same way.
 */
import type { GameState } from "@rogues/engine";
import type { LastResult } from "../game/lastResult.ts";
import type { UiStore } from "../ui/store.ts";

export type SceneUi = Pick<
  UiStore,
  | "menu"
  | "menuIndex"
  | "cursor"
  | "cursorVisible"
  | "device"
  | "detailMode"
  | "viewRogue"
  | "refusal"
  | "dragging"
>;

export interface Scene {
  state: GameState;
  lastResult: LastResult | null;
  ui: SceneUi;
  /** The rogue this player sits as in an online game; null in hotseat or while watching. */
  seat: string | null;
}

/** The UI as a page load starts it: nothing open, mouse, no cursor ring. */
export const RESTING_UI: SceneUi = {
  menu: null,
  menuIndex: 0,
  cursor: { zone: "map", cell: "B1" },
  cursorVisible: false,
  device: "mouse",
  detailMode: false,
  viewRogue: null,
  refusal: null,
  dragging: null,
};
