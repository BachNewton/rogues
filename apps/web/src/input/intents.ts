/**
 * Every input device turns its presses into these intents, so keyboard, gamepad
 * and the on-screen controls all drive the game the same way.
 */
import { generalOptions } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { openOptions } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import {
  cellCenter,
  cellInDirection,
  focusOn,
  panBy,
  worldBounds,
  zoomAt,
} from "../view/geometry.ts";

export type Direction = "up" | "down" | "left" | "right";

export type Intent =
  | { type: "move"; dir: Direction }
  | { type: "confirm" }
  | { type: "back" }
  | { type: "pan"; dx: number; dy: number }
  | { type: "zoom"; factor: number }
  | { type: "hand"; delta: number }
  | { type: "endTurn" }
  | { type: "draw" }
  | { type: "debug" }
  | { type: "log" };

function world() {
  return worldBounds(useGame.getState().state.locations.map((l) => l.cell));
}

export function dispatch(intent: Intent): void {
  const ui = useUi.getState();
  const { state } = useGame.getState();

  if (intent.type === "debug") {
    ui.toggleDebug();
    return;
  }
  if (intent.type === "log") {
    ui.toggleLog();
    return;
  }
  if (ui.debugOpen || ui.logOpen) {
    if (intent.type === "back") {
      if (ui.debugOpen) ui.toggleDebug();
      else ui.toggleLog();
    }
    return;
  }
  if (state.result) return;

  if (intent.type === "pan" && ui.camera) {
    ui.setCamera(panBy(ui.camera, intent.dx, intent.dy, world()));
    return;
  }
  if (intent.type === "zoom" && ui.camera) {
    const centre = { x: ui.viewport.width / 2, y: ui.viewport.height / 2 };
    ui.setCamera(zoomAt(ui.camera, intent.factor, centre, ui.viewport, world()));
    return;
  }

  // A reaction window or choice, or an open menu, takes the input first.
  const options = openOptions(state, ui.menu);
  const modal = state.pending !== null && state.pending.kind !== "action";
  if (modal || ui.menu) {
    if (
      intent.type === "move" &&
      (intent.dir === "up" || intent.dir === "down") &&
      options.length > 0
    ) {
      const step = intent.dir === "up" ? -1 : 1;
      ui.setMenuIndex((ui.menuIndex + step + options.length) % options.length);
      useUi.setState({ cursorVisible: true });
      return;
    }
    if (intent.type === "confirm") {
      const option = options[ui.menuIndex];
      if (option) {
        ui.closeMenu();
        useGame.getState().choose(option);
      }
      return;
    }
    if (intent.type === "back" && !modal) {
      ui.closeMenu();
      return;
    }
    if (modal) return;
  }

  const general = generalOptions(state.pending);
  if (intent.type === "endTurn") {
    const option = general.find((o) => o.kind === "endTurn");
    if (option) useGame.getState().choose(option);
    return;
  }
  if (intent.type === "draw") {
    const option = general.find((o) => o.kind === "draw");
    if (option) useGame.getState().choose(option);
    return;
  }

  const hand = state.rogues.find((r) => r.id === state.activeRogue)?.hand ?? [];
  const cursor = ui.cursor;
  if (intent.type === "hand") {
    if (hand.length === 0) return;
    const index =
      cursor.zone === "hand" ? (cursor.index + intent.delta + hand.length) % hand.length : 0;
    ui.setCursor({ zone: "hand", index });
    return;
  }
  if (intent.type === "move") {
    if (cursor.zone === "hand") {
      if (intent.dir === "up") {
        const here = state.rogues.find((r) => r.id === state.activeRogue)?.location;
        ui.setCursor({ zone: "map", cell: here ?? state.locations[0]?.cell ?? "B1" });
        return;
      }
      if (intent.dir === "down") return;
      const delta = intent.dir === "left" ? -1 : 1;
      ui.setCursor({
        zone: "hand",
        index: (cursor.index + delta + hand.length) % Math.max(1, hand.length),
      });
      return;
    }
    if (!ui.cursorVisible) {
      ui.setCursor(cursor);
      return;
    }
    const cells = state.locations.map((l) => l.cell);
    const next = cellInDirection(cells, cursor.cell, intent.dir);
    if (next === cursor.cell && intent.dir === "down" && hand.length > 0) {
      ui.setCursor({ zone: "hand", index: 0 });
      return;
    }
    ui.setCursor({ zone: "map", cell: next });
    if (ui.camera) ui.setCamera(focusOn(cellCenter(next), ui.camera.zoom));
    return;
  }
  if (intent.type === "confirm") {
    if (cursor.zone === "map") {
      ui.openMenu({ kind: "cell", cell: cursor.cell });
      return;
    }
    const uid = hand[cursor.index];
    if (uid !== undefined) ui.openMenu({ kind: "card", uid });
  }
}
