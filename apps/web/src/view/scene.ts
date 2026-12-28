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
  | "shownRogue"
  | "handOver"
  | "marked"
  | "refusal"
  | "taken"
  | "ending"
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
   * What the other players are holding something over, by rogue (`net/attention.ts`): only while
   * the screen has caught up with the game, since it is about the game as it
   * stands. None when it isn't known.
   */
  attention?: Partial<Record<RogueId, Watching>>;
}

/** The scene of what a screen has of its game, with the UI and what is known of the others in its room. */
export function sceneOf(
  { state, step, rest, seats, held, previews, asks, others }: OnScreen,
  ui: SceneUi,
  online: Scene["online"],
  attention: Scene["attention"],
): Scene {
  return {
    state,
    step,
    rest,
    seats,
    held,
    previews,
    asks,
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

/** Whether nobody in the room holds a rogue: no one can act for them until someone takes the seat. False when who is there isn't known. */
export function nobodyHolds({ seats, online }: Pick<Scene, "seats" | "online">, rogue: RogueId) {
  return (
    online !== null &&
    !seats.includes(rogue) &&
    !online.players.some((p) => p.seats.includes(rogue))
  );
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
  taken: null,
  ending: false,
  leftPanel: null,
  pileOpen: null,
  system: null,
  systemIndex: 0,
};
