/**
 * What every view is drawn from: the game's state, the last result, and the
 * UI state that changes how things look (cursor, open menu, device). The live
 * game builds it from the stores (`useScene`); the dev isolation route builds
 * it from an example run through the engine (`dev/examples.ts`). Each pure view
 * has a function that turns a scene into its props, so both draw the same way.
 */
import type { GameState, HeldCosts, Option, OptionPreviews, RogueId } from "@rogues/engine";
import type { Viewer } from "../game/describe.ts";
import type { LastResult } from "../game/lastResult.ts";
import type { StepShown } from "../game/steps.ts";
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
>;

/** Someone else in the game's room who has chosen seats or to spectate. */
export interface ScenePlayer {
  /** The name they gave; "" until they give one. */
  name: string;
  /** The rogues they play; none while spectating. */
  seats: readonly string[];
}

export interface Scene {
  /** The game as the screen shows it: as it stood at `step`, while one is being shown. */
  state: GameState;
  /** A step the rules played on their own, being shown before the game moves on; null otherwise. */
  step: StepShown | null;
  lastResult: LastResult | null;
  ui: SceneUi;
  /** The rogues this player holds and acts for; none while watching. Every rogue, in a game with no room. */
  seats: readonly string[];
  /**
   * The game's room, with who else is in it, so each rogue's frame can say who
   * plays them; null when that isn't known (a game with no room, a room that
   * can't be reached).
   */
  online: { players: ScenePlayer[] } | null;
  /**
   * What the action being built up to costs, while its rogue can still back out
   * of it: the engine's `heldCosts`. Everyone sees it held; whoever plays that
   * rogue can back out (`mayBackOut`). Null when nothing is held.
   */
  held: HeldCosts | null;
  /** The option this player is weighing: what a click would choose where they point (`ui/weighing.ts`). */
  weighing?: Option | null;
  /** What each option of the pending prompt would do to a roll: the engine's `optionPreviews`. */
  previews: OptionPreviews;
  /**
   * What the other players are on, by rogue (`net/attention.ts`): only while
   * the screen has caught up with the game, since it is about the game as it
   * stands. None when it isn't known.
   */
  attention?: Partial<Record<RogueId, Watching>>;
  /** The pending prompt's options for the rogues this player doesn't hold: what a partner's menus offer them. */
  others?: readonly Option[];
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
};

/** Where a dragged card is, for one place it might go: it can't go there, it can, or it's over it now. */
export type DropState = "none" | "drop" | "over";

/** The drop state of one place, from the card being dragged. */
export function dropState(dragging: SceneUi["dragging"], zone: DropZone): DropState {
  if (!dragging?.zones.includes(zone)) return "none";
  return dragging.over === zone ? "over" : "drop";
}
