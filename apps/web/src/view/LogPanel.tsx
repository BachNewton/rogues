/**
 * The log in the live game: its button and its panel, drawn from the stores.
 * The newest line is in view when it opens, and stays in view as lines arrive,
 * unless the player has scrolled back to read.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { useUi } from "../ui/store.ts";
import { EMPTY_LOG, LOG_HINT, LogButtonView, LogView, logData } from "./Log.tsx";

/** How close to its end the log counts as at its end, in pixels. */
const AT_END = 24;

export function LogButton() {
  const open = useUi((s) => s.logOpen);
  const device = useUi((s) => s.device);
  return (
    <LogButtonView open={open} hint={LOG_HINT[device]} onPress={() => dispatch({ type: "log" })} />
  );
}

export function LogPanel() {
  const state = useGame((s) => s.state);
  const open = useUi((s) => s.logOpen);
  // Its lines are drawn while it's open, and until it has slid away.
  const [drawn, setDrawn] = useState(open);
  // What was already in the log when it opened isn't news.
  const [openedAt, setOpenedAt] = useState(state.log.length);
  const [wasOpen, setWasOpen] = useState(open);
  const atEnd = useRef(true);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDrawn(true);
      setOpenedAt(state.log.length);
      atEnd.current = true;
    }
  }
  const scroll = useRef<HTMLDivElement>(null);
  const log = useMemo(() => (drawn ? logData(state) : EMPTY_LOG), [drawn, state]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the lines change, to follow them
  useLayoutEffect(() => {
    const el = scroll.current;
    if (el && open && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [open, log]);
  return (
    <LogView
      log={log}
      open={open}
      // An undo or a new game makes the log shorter: nothing in it is news then.
      freshFrom={Math.min(openedAt, state.log.length)}
      scrollRef={scroll}
      onScroll={() => {
        const el = scroll.current;
        if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < AT_END;
      }}
      onSlid={() => {
        if (!useUi.getState().logOpen) setDrawn(false);
      }}
    />
  );
}
