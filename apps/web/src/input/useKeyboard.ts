/**
 * Keyboard input: Esc opens and closes the game menu, Backspace goes back, plus
 * arrows, Enter, Space, WASD, Q/E, [ and ], H, R, L, O, +/- and ~. WASD pan the
 * map for as long as they're held, a little every frame.
 */
import { useEffect } from "react";
import { useUi } from "../ui/store.ts";
import { dispatch, type Intent } from "./intents.ts";

/** How fast a held pan key moves the map, in screen pixels a millisecond. */
const PAN_SPEED = 0.9;
/** How much of that a key press pans at once, before the first frame: a frame's worth. */
const TAP_MS = 1000 / 60;
/** The pan keys, and which way each moves the map on screen. */
const PAN_KEYS: Record<string, readonly [x: number, y: number]> = {
  KeyW: [0, 1],
  KeyS: [0, -1],
  KeyA: [1, 0],
  KeyD: [-1, 0],
};

/** The intents a held key repeats: moving a cursor, zooming, and confirm (which, held, only moves on from steps). */
const REPEATS: ReadonlySet<Intent["type"]> = new Set(["move", "hand", "zoom", "confirm"]);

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

export function useKeyboard(): void {
  useEffect(() => {
    // The pan keys held down, and the frame that pans for them.
    const held = new Set<string>();
    let frame = 0;
    let last = 0;
    const pan = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      let x = 0;
      let y = 0;
      for (const code of held) {
        x += PAN_KEYS[code]?.[0] ?? 0;
        y += PAN_KEYS[code]?.[1] ?? 0;
      }
      if (x !== 0 || y !== 0)
        dispatch({ type: "pan", dx: x * PAN_SPEED * dt, dy: y * PAN_SPEED * dt });
      frame = held.size > 0 ? requestAnimationFrame(pan) : 0;
    };
    const release = (e: KeyboardEvent) => held.delete(e.code);
    const releaseAll = () => held.clear();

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
      if (e.code in PAN_KEYS) {
        e.preventDefault();
        useUi.getState().setDevice("keyboard");
        if (e.repeat || held.has(e.code)) return;
        held.add(e.code);
        // The first frame's worth goes at once, so the briefest tap still moves the map.
        const [x, y] = PAN_KEYS[e.code] ?? [0, 0];
        dispatch({ type: "pan", dx: x * PAN_SPEED * TAP_MS, dy: y * PAN_SPEED * TAP_MS });
        if (frame === 0) {
          last = performance.now();
          frame = requestAnimationFrame(pan);
        }
        return;
      }
      const intent = intentFor(e);
      if (!intent) return;
      e.preventDefault();
      // A held key steps a cursor and runs through steps on screen; it never repeats a decision.
      if (e.repeat && !REPEATS.has(intent.type)) return;
      useUi.getState().setDevice("keyboard");
      dispatch(intent);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", release);
    // A key let go while the window is elsewhere never says so.
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", releaseAll);
      cancelAnimationFrame(frame);
    };
  }, []);
}
