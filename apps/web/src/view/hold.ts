/**
 * A long press: a thing held down for a moment does something else than when it
 * is pressed (one of the player's campaigns in the list asks to delete it). Once a press
 * has lasted longer than a click does, a bar fills the thing's background
 * (`HoldBar` in `kit.tsx`), and reaches the far end as the hold is done. From
 * then on the press is a hold and no longer a click: letting go early, or the
 * pointer moving off, takes the bar back and nothing happens.
 */
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react";

/** How long a hold takes, in milliseconds. It's the player's own press being timed, so the game's speed doesn't change it. */
export const HOLD_MS = 800;
/** How long a press lasts before the bar starts: longer than an ordinary click, so a click never shows it. */
export const HOLD_SHOWS_MS = 200;

export interface Hold {
  /** The press begins. */
  press(): void;
  /** It ends, or can't be held any longer. */
  letGo(): void;
  /** Whether the press last begun was only a press: it never lasted long enough to be a hold. */
  wasPress(): boolean;
}

/** Times one thing's presses: `onShow` says when its bar should be filling, `onDone` that it was held to the end. */
export function createHold(onShow: (filling: boolean) => void, onDone: () => void): Hold {
  let timers: ReturnType<typeof setTimeout>[] = [];
  let hold = false;
  const letGo = () => {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
    onShow(false);
  };
  return {
    press() {
      letGo();
      hold = false;
      timers = [
        setTimeout(() => {
          hold = true;
          onShow(true);
        }, HOLD_SHOWS_MS),
        setTimeout(() => {
          letGo();
          onDone();
        }, HOLD_MS),
      ];
    },
    letGo,
    wasPress: () => !hold,
  };
}

/** The bar's time to fill, for the stylesheet: what is left of the hold once it shows. */
export const HOLD_STYLE = {
  "--r-hold-fill": `${HOLD_MS - HOLD_SHOWS_MS}ms`,
} as CSSProperties;

/**
 * A button's long press: whether its bar is filling, and what the button passes
 * on. `keys` are for a button that takes its keys natively: Enter and Space
 * press it as the pointer does, so they can hold it too.
 */
export function useHold(onPress: (() => void) | undefined, onHold: (() => void) | undefined) {
  const [filling, setFilling] = useState(false);
  const latest = useRef(onHold);
  latest.current = onHold;
  const hold = useMemo(() => createHold(setFilling, () => latest.current?.()), []);
  useEffect(() => () => hold.letGo(), [hold]);
  /** The key holding it down. */
  const key = useRef<string | null>(null);
  const cancel = () => {
    key.current = null;
    hold.letGo();
  };
  return {
    filling,
    pointer: {
      onPointerDown: (e: { button: number }) => {
        if (e.button === 0) hold.press();
      },
      onPointerUp: hold.letGo,
      onPointerLeave: hold.letGo,
      onPointerCancel: hold.letGo,
      onClick: () => {
        if (hold.wasPress()) onPress?.();
      },
    },
    keys: {
      onKeyDown: (e: { key: string; repeat: boolean; preventDefault(): void }) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        // The browser would click at once, and again for as long as it's held.
        e.preventDefault();
        if (e.repeat || key.current !== null) return;
        key.current = e.key;
        hold.press();
      },
      onKeyUp: (e: { key: string; preventDefault(): void }) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        if (key.current !== e.key) return;
        cancel();
        if (hold.wasPress()) onPress?.();
      },
      onBlur: cancel,
    },
  };
}
