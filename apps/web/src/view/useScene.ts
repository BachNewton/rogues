/** The live game's scene, from the stores, for the connected views. */
import type { Option } from "@rogues/engine";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useGame } from "../game/store.ts";
import { useAttention } from "../net/attention.ts";
import { useOnline } from "../net/online.ts";
import { useUi } from "../ui/store.ts";
import { weighedOption } from "../ui/weighing.ts";
import type { Scene, ScenePlayer, SceneUi } from "./scene.ts";

/** The option the player is weighing now: drawn again only when that changes, however the pointer moves. */
export function useWeighing(scene: Scene): Option | null {
  return useUi((ui) => weighedOption(scene, ui));
}

export function useScene(): Scene {
  const state = useGame((s) => s.state);
  const step = useGame((s) => s.step);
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
        shownRogue: s.shownRogue,
        handOver: s.handOver,
        marked: s.marked,
        refusal: s.refusal,
        dragging: s.dragging,
        leftPanel: s.leftPanel,
        pileOpen: s.pileOpen,
      }),
    ),
  );
  const seats = useGame((s) => s.seats);
  const held = useGame((s) => s.held);
  const previews = useGame((s) => s.previews);
  const watching = useAttention((s) => s.others);
  const reached = useOnline((s) => s.room !== null && s.connection === "online");
  const players = useOnline((s) => s.players);
  const me = useOnline((s) => s.me);
  const online = useMemo(
    () =>
      reached
        ? {
            players: players
              .filter((p) => p.chosen && p.id !== me)
              .map((p): ScenePlayer => ({ name: p.name, seats: p.seats })),
          }
        : null,
    [reached, players, me],
  );
  // What a partner is on is about the game as it stands: shown only once the screen has caught up.
  const attention = step === null ? watching : undefined;
  return useMemo(() => {
    // The live game's prompt, for what a partner's menus offer them: the screen's offers only this player's.
    const pending = step === null ? useGame.getState().game.state.pending : null;
    const others = (pending?.options ?? []).filter((o) => !seats.includes(o.player));
    return {
      state,
      step,
      lastResult,
      ui,
      seats,
      online,
      held,
      previews,
      ...(attention ? { attention } : {}),
      others,
    };
  }, [state, step, lastResult, ui, seats, online, held, previews, attention]);
}
