/** The live game's scene, from the stores, for the connected views. */
import type { Option } from "@rogues/engine";
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { OnScreen } from "../game/onScreen.ts";
import { useGame } from "../game/store.ts";
import { useAttention } from "../net/attention.ts";
import { useOnline } from "../net/online.ts";
import { useUi } from "../ui/store.ts";
import { weighedOption } from "../ui/weighing.ts";
import { type Scene, type ScenePlayer, type SceneUi, sceneOf } from "./scene.ts";

/** The option the player is weighing now: drawn again only when that changes, however the pointer moves. */
export function useWeighing(scene: Scene): Option | null {
  return useUi((ui) => weighedOption(scene, ui));
}

export function useScene(): Scene {
  const game = useGame(
    useShallow(
      (s): OnScreen => ({
        state: s.state,
        step: s.step,
        rest: s.rest,
        seats: s.seats,
        held: s.held,
        previews: s.previews,
        asks: s.asks,
        others: s.others,
      }),
    ),
  );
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
        taken: s.taken,
        ending: s.ending,
        leftPanel: s.leftPanel,
        pileOpen: s.pileOpen,
        system: s.system,
        systemIndex: s.systemIndex,
      }),
    ),
  );
  const attention = useAttention((s) => s.others);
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
  return useMemo(() => sceneOf(game, ui, online, attention), [game, ui, online, attention]);
}
