/**
 * The top left of the map, under the round: the objectives' summary, the log's
 * button on the row under it, and the one place their panels open, below both,
 * down the left side. One panel is open at a time: the other's control swaps what
 * the place holds, without closing it. A pure view: it draws only its props.
 */
import { type ReactNode, useState } from "react";
import type { LeftPanelName } from "../ui/store.ts";

export function LeftView({
  open,
  controls,
  panel,
}: {
  open: LeftPanelName | null;
  controls: ReactNode;
  /** Draws a panel. Called only while it is on screen. */
  panel: (name: LeftPanelName) => ReactNode;
}) {
  // A panel that was closed stays drawn until it has slid away.
  const [drawn, setDrawn] = useState(open);
  if (open !== null && open !== drawn) setDrawn(open);
  const shown = open ?? drawn;
  const closing = open === null;
  return (
    <div className="r-left">
      <div className="r-left-controls">{controls}</div>
      {shown && (
        <div
          className="r-left-place"
          data-closing={closing}
          inert={closing}
          onAnimationEnd={(e) => {
            if (closing && e.target === e.currentTarget) setDrawn(null);
          }}
        >
          {panel(shown)}
        </div>
      )}
    </div>
  );
}
