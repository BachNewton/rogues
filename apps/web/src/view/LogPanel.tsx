/**
 * The log's button and panel in the live game, drawn from the stores. Open,
 * its newest line is in view, and stays in view as lines arrive, unless the
 * player has scrolled back to read.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { useUi } from "../ui/store.ts";
import { LOG_HINT, type LogData, LogView, logData } from "./Log.tsx";

/** How close to its end the log counts as at its end, in pixels. */
const AT_END = 24;

export function LogPanel() {
  const state = useGame((s) => s.state);
  const open = useUi((s) => s.logOpen);
  const device = useUi((s) => s.device);
  // What was already in the log when the game came on screen isn't news.
  const [shownFrom] = useState(state.log.length);
  const atEnd = useRef(true);
  const scroll = useRef<HTMLDivElement>(null);
  // Closed, nothing of the log is drawn, so nothing of it is worked out.
  const log = useMemo<LogData>(() => (open ? logData(state) : { rounds: [] }), [open, state]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the lines change, to follow them
  useLayoutEffect(() => {
    const el = scroll.current;
    if (el && open && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [open, log]);
  return (
    <LogView
      log={log}
      open={open}
      hint={LOG_HINT[device]}
      // An undo or a new game makes the log shorter: nothing in it is news then.
      freshFrom={Math.min(shownFrom, state.log.length)}
      scrollRef={scroll}
      onScroll={() => {
        const el = scroll.current;
        if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < AT_END;
      }}
      onToggle={() => {
        atEnd.current = true;
        dispatch({ type: "log" });
      }}
    />
  );
}
