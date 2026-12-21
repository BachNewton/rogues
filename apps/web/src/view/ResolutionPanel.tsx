/**
 * The Resolution panel in the live game: the pure `ResolutionView` drawn from
 * the stores, answering through them. A result settles into Recent when it's
 * put away, or on the next answer.
 */
import { useEffect, useRef } from "react";
import { onBeforeChoose, onBeforeDismiss, useGame } from "../game/store.ts";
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

  // Done, or the next answer, settles a result into Recent.
  useEffect(() => {
    const settle = () => {
      if (showingResult.current) flyFrom(ref.current, [{ selector: ".r-recent-line", fade: true }]);
    };
    const stops = [onBeforeChoose(settle), onBeforeDismiss(settle)];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);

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
      onDone={() => useGame.getState().dismissResult()}
    />
  );
}
