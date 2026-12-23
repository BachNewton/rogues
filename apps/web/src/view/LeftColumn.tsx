/**
 * The log and the objectives in the live game, drawn from the stores. Open,
 * the log's newest line is in view, and stays in view as lines arrive, unless
 * the player has scrolled back to read.
 */
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { keyHint } from "../input/keys.ts";
import { useUi } from "../ui/store.ts";
import { LeftView } from "./Left.tsx";
import { LogButton, LogPanelView, logData } from "./Log.tsx";
import { ObjectivesButton, ObjectivesPanelView, objectivesData } from "./Objectives.tsx";

/** How close to its end the log counts as at its end, in pixels. */
const AT_END = 24;

/** The open log. Drawn only while it's on screen, so nothing of a closed log is worked out. */
function LogPanel({ freshFrom }: { freshFrom: number }) {
  const state = useGame((s) => s.state);
  const atEnd = useRef(true);
  const scroll = useRef<HTMLDivElement>(null);
  const log = useMemo(() => logData(state), [state]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the lines change, to follow them
  useLayoutEffect(() => {
    const el = scroll.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [log]);
  return (
    <LogPanelView
      log={log}
      // An undo or a new game makes the log shorter: nothing in it is news then.
      freshFrom={Math.min(freshFrom, state.log.length)}
      scrollRef={scroll}
      onScroll={() => {
        const el = scroll.current;
        if (el) atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < AT_END;
      }}
    />
  );
}

export function LeftColumn() {
  const state = useGame((s) => s.state);
  const open = useUi((s) => s.leftPanel);
  const device = useUi((s) => s.device);
  // What was already in the log when the game came on screen isn't news.
  const [shownFrom] = useState(state.log.length);
  const objectives = useMemo(() => objectivesData(state), [state]);
  return (
    <LeftView
      open={open}
      controls={
        <>
          <ObjectivesButton
            objectives={objectives}
            open={open === "objectives"}
            hint={keyHint("objectives", device)}
            onToggle={() => dispatch({ type: "objectives" })}
          />
          <LogButton
            open={open === "log"}
            hint={keyHint("log", device)}
            onToggle={() => dispatch({ type: "log" })}
          />
        </>
      }
      panel={(name) =>
        name === "log" ? (
          <LogPanel freshFrom={shownFrom} />
        ) : (
          <ObjectivesPanelView objectives={objectives} />
        )
      }
    />
  );
}
