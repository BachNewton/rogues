/**
 * What each key does, and what a control on screen calls the key or the
 * controller button that does the same. A controller's own bindings are in
 * `useGamepad.ts`, and the keys held to pan the map in `useKeyboard.ts`.
 */
import type { Device } from "../ui/store.ts";
import type { Intent } from "./intents.ts";

/** What a key does; null: nothing. */
export function intentFor(e: Pick<KeyboardEvent, "code" | "key" | "repeat">): Intent | null {
  // ~ and ` by character too, for layouts where the key isn't on Backquote.
  if (e.key === "`" || e.key === "~") return { type: "debug" };
  switch (e.code) {
    case "Backquote":
      return { type: "debug" };
    case "Escape":
      return { type: "systemMenu" };
    case "Backspace":
      return { type: "back" };
    case "Enter":
    case "NumpadEnter":
      return { type: "confirm", held: e.repeat };
    case "Space":
      return { type: "endTurn" };
    case "KeyH":
      return { type: "holdTurn" };
    case "ArrowUp":
      return { type: "move", dir: "up" };
    case "ArrowDown":
      return { type: "move", dir: "down" };
    case "ArrowLeft":
      return { type: "move", dir: "left" };
    case "ArrowRight":
      return { type: "move", dir: "right" };
    case "KeyQ":
      return { type: "hand", delta: -1 };
    case "KeyE":
      return { type: "hand", delta: 1 };
    case "Digit1":
      return { type: "act", action: "attack" };
    case "Digit2":
      return { type: "act", action: "pickLock" };
    case "Digit3":
      return { type: "act", action: "sneak" };
    case "KeyR":
      return { type: "draw" };
    case "BracketLeft":
      return { type: "rogue", delta: -1 };
    case "BracketRight":
      return { type: "rogue", delta: 1 };
    case "KeyL":
      return { type: "log" };
    case "KeyO":
      return { type: "objectives" };
    case "Equal":
    case "NumpadAdd":
      return { type: "zoom", factor: 1.15 };
    case "Minus":
    case "NumpadSubtract":
      return { type: "zoom", factor: 1 / 1.15 };
    default:
      return null;
  }
}

/** What each intent's key and controller button are called; null: it has none. */
export const HINTS = {
  confirm: { key: "Enter", button: "A" },
  back: { key: "Backspace", button: "B" },
  endTurn: { key: "Space", button: "Start" },
  holdTurn: { key: "H", button: "L3" },
  attack: { key: "1", button: null },
  pickLock: { key: "2", button: null },
  sneak: { key: "3", button: null },
  log: { key: "L", button: "Y" },
  objectives: { key: "O", button: null },
  systemMenu: { key: "Esc", button: "Select" },
} as const satisfies Record<string, { key: string; button: string | null }>;

/** What a control says for the device in use: its key beside a keyboard and mouse, its button on a controller, nothing on touch. */
export function keyHint(intent: keyof typeof HINTS, device: Device): string | null {
  if (device === "touch") return null;
  return device === "gamepad" ? HINTS[intent].button : HINTS[intent].key;
}
