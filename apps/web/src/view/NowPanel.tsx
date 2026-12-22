/**
 * The "now" box in the live game: the pure `NowView` drawn from the stores,
 * answering through them.
 */
import type { Option } from "@rogues/engine";
import { useEffect, useState } from "react";
import { generalOptions } from "../game/options.ts";
import { PLAYBACK_GUARD_MS } from "../game/steps.ts";
import { sincePlayback, useGame } from "../game/store.ts";
import { scaled } from "../ui/settings.ts";
import { useUi } from "../ui/store.ts";
import { answerOption } from "./cardActions.ts";
import { NowView, nowData } from "./Now.tsx";
import { dropState, type Scene } from "./scene.ts";
import { useWeighing } from "./useScene.ts";

/** How long what was weighed stays once the pointer is off it: crossing the gap to the next card doesn't bring the box back for a moment in between. */
const LINGER_MS = 90;
/** How long the player rests on something before a screen reader is told of it. */
const REST_MS = 500;

/** The option being weighed, kept across the gap from one thing to the next; gone at once when the game moves on. */
function useLingering(scene: Scene): Option | null {
  const weighing = useWeighing(scene);
  const [last, setLast] = useState<Option | null>(null);
  useEffect(() => {
    if (weighing) {
      setLast(weighing);
      return;
    }
    const timer = setTimeout(() => setLast(null), scaled(LINGER_MS));
    return () => clearTimeout(timer);
  }, [weighing]);
  if (weighing) return weighing;
  return last && !scene.step && scene.state.pending?.options.includes(last) ? last : null;
}

/** A line once it has stayed the same for a moment; null until then. */
function useRested(line: string | null): string | null {
  const [rested, setRested] = useState<string | null>(null);
  useEffect(() => {
    setRested(null);
    if (line === null) return;
    const timer = setTimeout(() => setRested(line), scaled(REST_MS));
    return () => clearTimeout(timer);
  }, [line]);
  return rested;
}

export function NowPanel({ scene }: { scene: Scene }) {
  const dragging = scene.ui.dragging;
  const data = nowData({ ...scene, weighing: useLingering(scene) });
  return (
    <NowView
      data={data}
      drop={dropState(dragging, "play")}
      announced={useRested(data.spoken ?? null)}
      onHover={(button) => {
        const ui = useUi.getState();
        const { entry } = button?.action.kind === "entry" ? button.action : { entry: null };
        if (button) ui.setMenuIndex(button.index);
        ui.setOver(entry?.kind === "option" ? entry.option.id : null);
      }}
      onPress={(action) => {
        const game = useGame.getState();
        if (action.kind === "continue") {
          game.acknowledge(false);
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
