/** Recent: the last few things that happened, under the round status; and the full log on demand. */
import { useRef, useState } from "react";
import { describeEvent } from "../game/events.ts";
import { useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { RecentView, recentData } from "./RecentList.tsx";
import { useScene } from "./useScene.ts";

/**
 * Recent in the live game. A line that arrives while it's on screen is
 * highlighted briefly. While the pointer or focus is on it, it holds still:
 * lines that arrive meanwhile join it when the pointer or focus leaves.
 */
export function Recent() {
  const scene = useScene();
  const { state } = scene;
  const [held, setHeld] = useState<number | null>(null);
  // Lines already in the log when the page loaded aren't news.
  const loadedAt = useRef(state.log.length);
  if (state.log.length < loadedAt.current) loadedAt.current = state.log.length; // undo or new game
  return (
    <RecentView
      recent={recentData(scene, held ?? state.log.length, loadedAt.current)}
      onOpenLog={() => useUi.getState().toggleLog()}
      onHold={(hold) =>
        hold ? setHeld((h) => h ?? useGame.getState().state.log.length) : setHeld(null)
      }
    />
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
