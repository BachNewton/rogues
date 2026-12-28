/** Over what a click has picked up: what a second one does ("Click again to put it in play"), when there is only one thing it can do. */
import type { SceneUi } from "./scene.ts";

export interface AgainData {
  text: string;
}

export function againData(
  { device }: Pick<SceneUi, "device">,
  does: string | null,
): AgainData | null {
  if (does === null) return null;
  return { text: `${device === "keyboard" ? "Press Enter" : "Click"} again to ${does}` };
}

export function Again({ again }: { again: AgainData | null }) {
  return again && <span className="r-again">{again.text}</span>;
}
