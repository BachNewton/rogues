/**
 * The "now" box in the live game: the pure `NowView` drawn from the stores,
 * answering through them.
 */
import { generalOptions } from "../game/options.ts";
import { PLAYBACK_GUARD_MS } from "../game/steps.ts";
import { sincePlayback, useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import { answerOption } from "./cardActions.ts";
import { NowView, nowData } from "./Now.tsx";
import type { Scene } from "./scene.ts";

export function NowPanel({ scene }: { scene: Scene }) {
  const dragging = scene.ui.dragging;
  return (
    <NowView
      data={nowData(scene)}
      drop={dragging?.zone !== "play" ? "none" : dragging.over ? "over" : "drop"}
      onHover={(i) => useUi.getState().setMenuIndex(i)}
      onPress={(action) => {
        const game = useGame.getState();
        if (action.kind === "continue") {
          game.advance();
          return;
        }
        // A press meant for the last step of a run of them answers nothing that took its place.
        if (sincePlayback() < PLAYBACK_GUARD_MS) return;
        if (action.kind === "done") game.dismissResult();
        else if (action.kind === "back") game.backOut();
        else if (action.kind === "endTurn" || action.kind === "hold") {
          const option = generalOptions(game.state.pending).find((o) => o.kind === action.kind);
          if (option) game.choose(option);
        } else if (action.entry.kind === "view") useUi.getState().setViewRogue(action.entry.rogue);
        else answerOption(action.entry.option);
      }}
    />
  );
}
