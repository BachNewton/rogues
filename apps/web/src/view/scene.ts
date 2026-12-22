/**
 * What every view is drawn from: what the player's screen has of the game
 * (`game/onScreen.ts`), who else is in its room, and the UI state that changes
 * how things look (cursor, open menu, device). `sceneOf` puts one together:
 * for the live game from the stores (`useScene`), for the dev isolation route
 * from an example run through the engine (`dev/examples.ts`). Each pure view
 * has a function that turns a scene into its props, so both draw the same way.
 */
import type { Option, RogueId } from "@rogues/engine";
import type { Viewer } from "../game/describe.ts";
import type { OnScreen } from "../game/onScreen.ts";
import type { Watching } from "../net/attention.ts";
import type { DropZone, UiStore } from "../ui/store.ts";

export type SceneUi = Pick<
  UiStore,
  | "menu"
  | "menuIndex"
  | "cursor"
  | "cursorVisible"
  | "device"
  | "detailMode"
  | "viewRogue"
  | "shownRogue"
  | "handOver"
  | "marked"
  | "refusal"
  | "dragging"
  | "leftPanel"
  | "pileOpen"
  | "system"
  | "systemIndex"
>;

/** Someone else in the game's room who has chosen seats or to spectate. */
export interface ScenePlayer {
  /** The name they gave; "" until they give one. */
  name: string;
  /** The rogues they play; none while spectating. */
  seats: readonly string[];
}

export interface Scene extends OnScreen {
  ui: SceneUi;
  /**
   * The game's room, with who else is in it, so each rogue's frame can say who
   * plays them; null when that isn't known (a game with no room, a room that
   * can't be reached).
   */
  online: { players: ScenePlayer[] } | null;
  /** The option this player is weighing: what a click would choose where they point (`ui/weighing.ts`). */
  weighing?: Option | null;
  /**
   * What the other players are on, by rogue (`net/attention.ts`): only while
   * the screen has caught up with the game, since it is about the game as it
   * stands. None when it isn't known.
   */
  attention?: Partial<Record<RogueId, Watching>>;
}

/** The scene of what a screen has of its game, with the UI and what is known of the others in its room. */
export function sceneOf(
  { state, step, lastResult, seats, held, previews, others }: OnScreen,
  ui: SceneUi,
  online: Scene["online"],
  attention: Scene["attention"],
): Scene {
  return {
    state,
    step,
    lastResult,
    seats,
    held,
    previews,
    others,
    ui,
    online,
    // What a partner is on is about the game as it stands: shown only once the screen has caught up.
    ...(step === null && attention ? { attention } : {}),
  };
}

/** Who a scene's player is, for `viewedRogue`: what they hold, picked and saw last. */
export function viewerOf({ seats, ui }: Pick<Scene, "seats" | "ui">): Viewer {
  return { held: seats, picked: ui.viewRogue, last: ui.shownRogue };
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
  shownRogue: null,
  handOver: null,
  marked: [],
  refusal: null,
  dragging: null,
  leftPanel: null,
  pileOpen: null,
  system: null,
  systemIndex: 0,
};

/** Where a dragged card is, for one place it might go: it can't go there, it can, or it's over it now. */
export type DropState = "none" | "drop" | "over";

/** The drop state of one place, from the card being dragged. */
export function dropState(dragging: SceneUi["dragging"], zone: DropZone): DropState {
  if (!dragging?.zones.includes(zone)) return "none";
  return dragging.over === zone ? "over" : "drop";
}
