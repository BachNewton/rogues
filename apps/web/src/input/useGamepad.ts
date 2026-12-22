/**
 * Gamepad input (standard mapping): D-pad or left stick moves the cursor, A
 * confirms (held, it runs through the steps the rules play on their own), B
 * goes back, X draws, Y opens the log, LB/RB step along the band, R3 opens the
 * card's menu, triggers zoom, right stick pans, Start ends the turn, L3 holds it. Select (Back, View) opens the game menu when released,
 * unless another button was pressed while it was held: Select + LB/RB brings
 * the previous or next rogue on screen (as [ and ]), and Select + Start opens
 * the debug menu.
 */
import { useEffect } from "react";
import { useUi } from "../ui/store.ts";
import { type Direction, dispatch } from "./intents.ts";

const DEAD = 0.25;
const STICK_STEP = 0.6;
const REPEAT_MS = 220;
/** How long A is held before it starts running through the steps on screen, and how often it then moves on. */
const HOLD_MS = 400;
const HOLD_REPEAT_MS = 140;
/** How fast the right stick pans at full tilt, in screen pixels a millisecond. */
const PAN_SPEED = 0.84;
/** How fast a trigger zooms when fully pressed: the zoom doubles in about 0.4 seconds. */
const ZOOM_SPEED = 0.0018;

export function useGamepad(): void {
  useEffect(() => {
    let frame = 0;
    let previous: boolean[] = [];
    /** Whether Start was pressed while Select was held, making it the debug chord. */
    let chord = false;
    /** When A went down, and when it last moved on while held. */
    let confirmAt = 0;
    let stickDir: Direction | null = null;
    let stickAt = 0;
    let last = 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // Panning and zooming go by time, so they're as fast at any frame rate.
      const dt = last === 0 ? 1000 / 60 : Math.min(50, now - last);
      last = now;
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (!pad) return;
      const pressed = pad.buttons.map((b) => b.pressed);
      const down = (i: number) => pressed[i] === true && previous[i] !== true;
      const any = pressed.some(Boolean) || pad.axes.some((a) => Math.abs(a) > DEAD);
      if (any) useUi.getState().setDevice("gamepad");

      const released = (i: number) => pressed[i] !== true && previous[i] === true;

      if (pressed[8] && down(9)) {
        chord = true;
        dispatch({ type: "debug" });
      } else if (down(9)) dispatch({ type: "endTurn" });
      if (pressed[8] && (down(4) || down(5))) {
        chord = true;
        dispatch({ type: "rogue", delta: down(4) ? -1 : 1 });
      } else {
        if (down(4)) dispatch({ type: "hand", delta: -1 });
        if (down(5)) dispatch({ type: "hand", delta: 1 });
      }
      if (released(8)) {
        if (!chord) dispatch({ type: "systemMenu" });
        chord = false;
      }
      if (down(0)) {
        dispatch({ type: "confirm" });
        confirmAt = now + HOLD_MS - HOLD_REPEAT_MS;
      } else if (pressed[0] && now - confirmAt > HOLD_REPEAT_MS) {
        dispatch({ type: "confirm", held: true });
        confirmAt = now;
      }
      if (down(1)) dispatch({ type: "back" });
      if (down(2)) dispatch({ type: "draw" });
      if (down(3)) dispatch({ type: "log" });
      if (down(10)) dispatch({ type: "holdTurn" });
      if (down(11)) dispatch({ type: "cardMenu" });
      if (down(12)) dispatch({ type: "move", dir: "up" });
      if (down(13)) dispatch({ type: "move", dir: "down" });
      if (down(14)) dispatch({ type: "move", dir: "left" });
      if (down(15)) dispatch({ type: "move", dir: "right" });

      const [lx = 0, ly = 0, rx = 0, ry = 0] = pad.axes;
      let dir: Direction | null = null;
      if (Math.abs(lx) > STICK_STEP || Math.abs(ly) > STICK_STEP) {
        dir = Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? "right" : "left") : ly > 0 ? "down" : "up";
      }
      if (dir && (dir !== stickDir || now - stickAt > REPEAT_MS)) {
        dispatch({ type: "move", dir });
        stickAt = now;
      }
      stickDir = dir;

      if (Math.abs(rx) > DEAD || Math.abs(ry) > DEAD) {
        dispatch({ type: "pan", dx: -rx * PAN_SPEED * dt, dy: -ry * PAN_SPEED * dt });
      }
      const lt = pad.buttons[6]?.value ?? 0;
      const rt = pad.buttons[7]?.value ?? 0;
      if (rt > 0.1 || lt > 0.1) {
        dispatch({ type: "zoom", factor: Math.exp((rt - lt) * ZOOM_SPEED * dt) });
      }
      previous = pressed;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
}
