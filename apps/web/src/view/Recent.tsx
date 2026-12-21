/** Recent: the last few things that happened, under the round status; and the full log on demand. */
import { useRef, useState } from "react";
import { describeEvent } from "../game/events.ts";
import { useGame } from "../game/store.ts";
import { type Device, useUi } from "../ui/store.ts";

const LINES = 5;

const LOG_HINT: Record<Device, string | null> = {
  keyboard: "L",
  mouse: "L",
  touch: null,
  gamepad: "Y",
};

/**
 * The newest few lines of the log, newest first. A line that arrives while it's
 * on screen is highlighted briefly. The list has a fixed size and shows only
 * whole lines (the oldest that don't fit aren't shown), and while the pointer
 * or focus is on it, it holds still: lines that arrive meanwhile join it when
 * the pointer or focus leaves, so the line being read never moves.
 */
export function Recent() {
  const state = useGame((s) => s.state);
  const device = useUi((s) => s.device);
  const [held, setHeld] = useState<number | null>(null);
  // Lines already in the log when the page loaded aren't news.
  const loadedAt = useRef(state.log.length);
  if (state.log.length < loadedAt.current) loadedAt.current = state.log.length; // undo or new game
  const shown = held === null ? state.log.length : Math.min(held, state.log.length);
  const lines: { index: number; text: string }[] = [];
  for (let i = shown - 1; i >= 0 && lines.length < LINES; i--) {
    const e = state.log[i];
    const text = e ? describeEvent(state, e) : null;
    if (text) lines.push({ index: i, text });
  }
  const hint = LOG_HINT[device];
  const hold = () => setHeld((h) => h ?? useGame.getState().state.log.length);
  return (
    <section
      className="r-recent"
      aria-label="Recent"
      aria-live="polite"
      onPointerEnter={hold}
      onPointerLeave={() => setHeld(null)}
      onFocus={hold}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHeld(null);
      }}
    >
      <button type="button" className="r-recent-head" onClick={() => useUi.getState().toggleLog()}>
        Full log{hint ? ` · ${hint}` : ""}
      </button>
      {lines.map((l) => (
        <div key={l.index} className="r-recent-line" data-fresh={l.index >= loadedAt.current}>
          {l.text}
        </div>
      ))}
    </section>
  );
}

export function LogPanel() {
  const state = useGame((s) => s.state);
  const open = useUi((s) => s.logOpen);
  if (!open) return null;
  const lines = state.log
    .map((e) => describeEvent(state, e))
    .filter((t): t is string => t !== null)
    .reverse();
  return (
    <div className="r-sidepanel r-panel" role="dialog" aria-label="Log">
      <div className="r-field" style={{ justifyContent: "space-between" }}>
        <h2>Log</h2>
        <button type="button" className="r-button" onClick={() => useUi.getState().toggleLog()}>
          Close
        </button>
      </div>
      {lines.map((text, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: log lines are append-only
        <div key={i}>{text}</div>
      ))}
    </div>
  );
}
