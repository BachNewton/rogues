/**
 * Gamepad input (standard mapping): D-pad or left stick moves the cursor, A
 * confirms, B goes back, X draws, LB/RB step through the hand, triggers zoom,
 * right stick pans, Start ends the turn, Back + Start opens the debug menu.
 */
import { useEffect } from "react";
import { useUi } from "../ui/store.ts";
import { type Direction, dispatch } from "./intents.ts";

const DEAD = 0.25;
const STICK_STEP = 0.6;
const REPEAT_MS = 220;
const PAN_SPEED = 14;

export function useGamepad(): void {
  useEffect(() => {
    let frame = 0;
    let previous: boolean[] = [];
    let stickDir: Direction | null = null;
    let stickAt = 0;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (!pad) return;
      const pressed = pad.buttons.map((b) => b.pressed);
      const down = (i: number) => pressed[i] === true && previous[i] !== true;
      const any = pressed.some(Boolean) || pad.axes.some((a) => Math.abs(a) > DEAD);
      if (any) useUi.getState().setDevice("gamepad");

      if (pressed[8] && down(9)) dispatch({ type: "debug" });
      else if (down(9)) dispatch({ type: "endTurn" });
      if (down(0)) dispatch({ type: "confirm" });
      if (down(1)) dispatch({ type: "back" });
      if (down(2)) dispatch({ type: "draw" });
      if (down(3)) dispatch({ type: "log" });
      if (down(4)) dispatch({ type: "hand", delta: -1 });
      if (down(5)) dispatch({ type: "hand", delta: 1 });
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
        dispatch({ type: "pan", dx: -rx * PAN_SPEED, dy: -ry * PAN_SPEED });
      }
      const lt = pad.buttons[6]?.value ?? 0;
      const rt = pad.buttons[7]?.value ?? 0;
      if (rt > 0.1 || lt > 0.1) dispatch({ type: "zoom", factor: 1 + (rt - lt) * 0.03 });
      previous = pressed;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
}
