/**
 * Keyboard input: Esc opens and closes the game menu, Backspace goes back, plus
 * arrows, Enter, Space, WASD, Q/E, [ and ], F, R, L, +/- and ~.
 */
import { useEffect } from "react";
import { useUi } from "../ui/store.ts";
import { dispatch, type Intent } from "./intents.ts";

const PAN = 60;

function intentFor(e: KeyboardEvent): Intent | null {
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
      return { type: "confirm" };
    case "Space":
      return { type: "endTurn" };
    case "ArrowUp":
      return { type: "move", dir: "up" };
    case "ArrowDown":
      return { type: "move", dir: "down" };
    case "ArrowLeft":
      return { type: "move", dir: "left" };
    case "ArrowRight":
      return { type: "move", dir: "right" };
    case "KeyW":
      return { type: "pan", dx: 0, dy: PAN };
    case "KeyS":
      return { type: "pan", dx: 0, dy: -PAN };
    case "KeyA":
      return { type: "pan", dx: PAN, dy: 0 };
    case "KeyD":
      return { type: "pan", dx: -PAN, dy: 0 };
    case "KeyQ":
      return { type: "hand", delta: -1 };
    case "KeyE":
      return { type: "hand", delta: 1 };
    case "KeyR":
      return { type: "draw" };
    case "BracketLeft":
      return { type: "rogue", delta: -1 };
    case "BracketRight":
      return { type: "rogue", delta: 1 };
    case "KeyL":
      return { type: "log" };
    case "KeyF":
      return { type: "cardMenu" };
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

export function useKeyboard(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      // Typing never triggers game keys. Esc (the game menu) always works, and ~
      // works in the debug panel's fields; in text areas and [data-native-keys]
      // forms, Esc is the only game key.
      const target = e.target instanceof Element ? e.target : null;
      const debugKey = e.code === "Backquote" || e.key === "`" || e.key === "~";
      if (e.code !== "Escape") {
        if (target?.closest("textarea, [data-native-keys]")) return;
        if (target?.closest("input, select") && !debugKey) return;
      }
      const intent = intentFor(e);
      if (!intent) return;
      e.preventDefault();
      useUi.getState().setDevice("keyboard");
      dispatch(intent);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
