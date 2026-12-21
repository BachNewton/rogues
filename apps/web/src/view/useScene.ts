/** The live game's scene, from the stores, for the connected views. */
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useGame } from "../game/store.ts";
import { useOnline } from "../net/online.ts";
import { useUi } from "../ui/store.ts";
import type { Scene, SceneUi } from "./scene.ts";

export function useScene(): Scene {
  const state = useGame((s) => s.state);
  const lastResult = useGame((s) => s.lastResult);
  const ui = useUi(
    useShallow(
      (s): SceneUi => ({
        menu: s.menu,
        menuIndex: s.menuIndex,
        cursor: s.cursor,
        cursorVisible: s.cursorVisible,
        device: s.device,
        detailMode: s.detailMode,
        viewRogue: s.viewRogue,
        refusal: s.refusal,
        dragging: s.dragging,
      }),
    ),
  );
  const seat = useOnline((s) => s.seat);
  return useMemo(() => ({ state, lastResult, ui, seat }), [state, lastResult, ui, seat]);
}
