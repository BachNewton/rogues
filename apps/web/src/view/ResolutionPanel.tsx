/**
 * The Resolution panel in the live game: the pure `ResolutionView` drawn from
 * the stores, answering through them.
 */
import { useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { ResolutionView, resolutionData } from "./Resolution.tsx";
import { useScene } from "./useScene.ts";

export function ResolutionPanel() {
  const scene = useScene();
  const dragging = scene.ui.dragging;
  return (
    <ResolutionView
      data={resolutionData(scene)}
      drop={dragging?.zone !== "play" ? "none" : dragging.over ? "over" : "drop"}
      onHover={(i) => useUi.getState().setMenuIndex(i)}
      onPress={(entry) => {
        if (entry.kind === "view") useUi.getState().setViewRogue(entry.rogue);
        else useGame.getState().choose(entry.option);
      }}
      onBack={() => useGame.getState().backOut()}
      onDone={() => useGame.getState().dismissResult()}
    />
  );
}
