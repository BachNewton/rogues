/** Recent happenings, fading out; and the full log on demand. */
import { useEffect, useRef, useState } from "react";
import { describeEvent } from "../game/events.ts";
import { useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";

const SHOW_MS = 6000;
const MAX_LINES = 5;

export function Feed() {
  const state = useGame((s) => s.state);
  const seen = useRef(state.log.length);
  const [lines, setLines] = useState<{ id: number; text: string }[]>([]);

  useEffect(() => {
    if (state.log.length < seen.current) seen.current = 0; // undo or new game
    const fresh = state.log.slice(seen.current);
    seen.current = state.log.length;
    const texts = fresh.map((e) => describeEvent(state, e)).filter((t): t is string => t !== null);
    if (texts.length === 0) return;
    const base = Date.now();
    const added = texts.map((text, i) => ({ id: base + i, text }));
    setLines((old) => [...old, ...added].slice(-MAX_LINES));
    setTimeout(() => setLines((old) => old.filter((l) => !added.includes(l))), SHOW_MS);
  }, [state]);

  if (lines.length === 0) return null;
  return (
    <div className="r-feed" aria-live="polite">
      {lines.map((l) => (
        <div key={l.id} className="r-feed-line r-panel">
          {l.text}
        </div>
      ))}
    </div>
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
