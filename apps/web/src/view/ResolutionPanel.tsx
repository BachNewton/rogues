/**
 * The Resolution panel in the live game: the pure `ResolutionView` drawn from
 * the stores, answering through them. The next answer settles a result into
 * Recent.
 */
import { useEffect, useRef } from "react";
import { onBeforeChoose, useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { flyFrom } from "./motion.ts";
import { ResolutionView, resolutionData } from "./Resolution.tsx";
import { useScene } from "./useScene.ts";

export function ResolutionPanel() {
  const scene = useScene();
  const dragging = scene.ui.dragging;
  const ref = useRef<HTMLElement>(null);
  const data = resolutionData(scene);
  const showingResult = useRef(false);
  showingResult.current = data?.showing === "result";

  // The next answer settles a result into Recent.
  useEffect(
    () =>
      onBeforeChoose(() => {
        if (showingResult.current) {
          flyFrom(ref.current, [{ selector: ".r-recent-line", fade: true }]);
        }
      }),
    [],
  );

  return (
    <ResolutionView
      data={data}
      drop={dragging?.zone !== "play" ? "none" : dragging.over ? "over" : "drop"}
      panelRef={ref}
      onHover={(i) => useUi.getState().setMenuIndex(i)}
      onPress={(entry) => {
        if (entry.kind === "view") useUi.getState().setViewRogue(entry.rogue);
        else useGame.getState().choose(entry.option);
      }}
    />
  );
}
