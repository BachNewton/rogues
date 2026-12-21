/**
 * What a rogue's menu does, for the click on its buttons and for the keyboard
 * and gamepad cursor alike.
 */
import type { RogueId } from "@rogues/engine";
import { useGame } from "../game/store.ts";
import { cellCenter, focusOn } from "../view/geometry.ts";
import type { RogueMenuAction } from "../view/RogueMenu.tsx";
import { useUi } from "./store.ts";

export function runRogueAction(rogue: RogueId, action: RogueMenuAction): void {
  const ui = useUi.getState();
  ui.closeMenu();
  if (action === "switch") {
    ui.setViewRogue(rogue);
    return;
  }
  const cell = useGame.getState().state.rogues.find((r) => r.id === rogue)?.location;
  if (ui.camera && cell) ui.setCamera(focusOn(cellCenter(cell), ui.camera.zoom));
}
