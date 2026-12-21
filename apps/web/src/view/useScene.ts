/** The live game's scene, from the stores, for the connected views. */
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useGame } from "../game/store.ts";
import { useOnline } from "../net/online.ts";
import { useUi } from "../ui/store.ts";
import type { Scene, ScenePlayer, SceneUi } from "./scene.ts";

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
        shownRogue: s.shownRogue,
        handOver: s.handOver,
        refusal: s.refusal,
        dragging: s.dragging,
      }),
    ),
  );
  const seats = useGame((s) => s.seats);
  const canBackOut = useGame((s) => s.canBackOut);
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
  return useMemo(
    () => ({ state, lastResult, ui, seats, online, canBackOut }),
    [state, lastResult, ui, seats, online, canBackOut],
  );
}
