/**
 * The HUD over the map in the live game: the round across the top, the
 * objectives and the log under it at the left (`LeftColumn.tsx`), the "now" box
 * in the column at the right, and the band along the bottom with the rogue on
 * screen's piles and cards. Each part is a pure view (`Round.tsx`, `Now.tsx`,
 * `Band.tsx`, `Pile.tsx`) drawn from the stores here.
 */

import type { RogueId, RogueState } from "@rogues/engine";
import { useEffect, useRef } from "react";
import { viewedRogue } from "../game/describe.ts";
import { dispatch } from "../input/intents.ts";
import { keyHint } from "../input/keys.ts";
import { pointerAt } from "../input/useTaking.ts";
import { pileAnswersHeld } from "../ui/menuModel.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { scaled } from "../ui/settings.ts";
import { useUi } from "../ui/store.ts";
import { type BandEvents, BandView, bandData } from "./Band.tsx";
import { activateCard, press, pressEndTurn, pressHold } from "./cardActions.ts";
import { EncounterDeck } from "./EncounterDeck.tsx";
import { GhostView, ghostData, labelOver, useTrail } from "./Ghost.tsx";
import {
  type HandOverData,
  HandOverView,
  handOverData,
  LeavingRowView,
  slideOf,
} from "./HandOver.tsx";
import { LeftColumn } from "./LeftColumn.tsx";
import { NowPanel } from "./NowPanel.tsx";
import { PileViewerView, pileViewerData } from "./Pile.tsx";
import { RogueMenuView, rogueMenuActions, rogueMenuData } from "./RogueMenu.tsx";
import { RoundView, roundData } from "./Round.tsx";
import { type Scene, viewerOf } from "./scene.ts";
import { takeKey } from "./takeKey.ts";
import { useScene, useWeighing } from "./useScene.ts";

/** How long a refused card shows its reason. */
const REFUSAL_MS = 1800;

/**
 * Shakes a refused card's face, and clears the refusal once it has been read.
 * Only the face shakes: the reason beside it holds still, so it can be read.
 */
function useRefusal(): void {
  const refusal = useUi((s) => s.refusal);
  useEffect(() => {
    if (!refusal) return;
    document
      .querySelector(`.r-card[data-uid="${refusal.uid}"] > .r-face`)
      ?.animate(
        [
          { transform: "translateX(0)" },
          { transform: "translateX(-5px)" },
          { transform: "translateX(5px)" },
          { transform: "translateX(-3px)" },
          { transform: "translateX(0)" },
        ],
        { duration: scaled(220), easing: "ease-in-out" },
      );
    const timer = setTimeout(() => {
      if (useUi.getState().refusal?.at === refusal.at) useUi.setState({ refusal: null });
    }, scaled(REFUSAL_MS));
    return () => clearTimeout(timer);
  }, [refusal]);
}

/** The pointer resting on a thing in the band, or the focus reaching it: it's what the player is weighing. Enter presses it. */
const bandEvents: BandEvents = (target) => {
  const on = () => useUi.getState().setHover(target);
  const off = () => useUi.getState().leaveHover(target);
  return {
    onPointerEnter: on,
    onPointerLeave: off,
    onFocus: on,
    onBlur: off,
    onKeyDown: (e) => {
      const source = e.key === "Enter" ? takeKey.source(e.currentTarget) : null;
      if (!source) return;
      e.preventDefault();
      if (!e.repeat) press(source, "cursor");
    },
  };
};

/** A rogue's menu, under their frame in the round strip: switching to them (one the player holds) and finding them on the map. */
function RogueMenu({
  scene,
  rogue,
  viewed,
}: {
  scene: Scene;
  rogue: RogueId;
  viewed: RogueId | null;
}) {
  const menu = rogueMenuData(scene, rogue, viewed);
  const viewport = useUi((s) => s.viewport);
  if (!menu) return null;
  const { cursorVisible, menuIndex } = scene.ui;
  return (
    <RogueMenuView
      menu={menu}
      viewport={viewport}
      focused={cursorVisible ? (rogueMenuActions(menu)[menuIndex] ?? null) : null}
      onSwitch={() => runRogueAction(rogue, "switch")}
      onShowOnMap={() => runRogueAction(rogue, "showOnMap")}
    />
  );
}

/** The round strip: pressing a rogue's frame opens their menu under it, and closes it again. */
function Round({ scene, viewed }: { scene: Scene; viewed: RogueId | null }) {
  const open = scene.ui.menu?.kind === "rogue" ? scene.ui.menu.rogue : null;
  const menu = open
    ? { rogue: open, view: <RogueMenu scene={scene} rogue={open} viewed={viewed} /> }
    : null;
  const onSelect = (id: RogueId) => {
    const ui = useUi.getState();
    if (ui.menu?.kind === "rogue" && ui.menu.rogue === id) ui.closeMenu();
    else {
      // Opened by pointer: no button is focused until an arrow key or the d-pad moves in.
      ui.openMenu({ kind: "rogue", rogue: id });
      useUi.setState({ cursorVisible: false });
    }
  };
  return (
    <RoundView
      round={roundData(scene, viewed)}
      menu={menu}
      touch={scene.ui.device === "touch"}
      onSelect={onSelect}
      onMenu={() => dispatch({ type: "systemMenu" })}
      onLongPress={() => useUi.getState().toggleDebug()}
    />
  );
}

/** The band. What is picked up from it, and where it goes, is `input/useTaking.ts`'s. */
function Band({
  scene,
  rogue,
  handOver,
}: {
  scene: Scene;
  rogue: RogueState | null;
  handOver: HandOverData | null;
}) {
  const weighing = useWeighing(scene);
  const band = bandData({ ...scene, weighing }, rogue);
  return (
    <>
      <BandView
        band={band}
        slide={rogue ? slideOf(scene, rogue.id) : undefined}
        leaving={handOver && <LeavingRowView data={handOver} />}
        events={bandEvents}
        onPile={(pile) => useUi.getState().togglePile(pile)}
        onEnd={pressEndTurn}
        onHold={pressHold}
        onOverEnd={(on) => {
          const end = scene.state.pending?.options.find((o) => o.kind === "endTurn");
          useUi.getState().setOver(on ? (end?.id ?? null) : null);
        }}
      />
      <Ghost scene={scene} label={labelOver(band.piles, scene.ui.taken)} />
    </>
  );
}

/** What is being dragged, following the pointer. */
function Ghost({ scene, label }: { scene: Scene; label: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  const ghost = ghostData(scene, label);
  useTrail(ref, ghost?.from ?? null, pointerAt);
  return ghost && <GhostView ghost={ghost} ref={ref} />;
}

/**
 * Every part of the HUD has a fixed place and size, set in the stylesheets
 * (`styles/base/`): the round strip along the top, the "now" box at the bottom
 * of the column under it at the right, the objectives' summary under it at the
 * left with the log's button below, the band along the bottom. The band's row
 * of cards is laid out by its stylesheet from the window's width and the number
 * of cards. The map's free area is what's left, and what the player centres goes there
 * (`ui/freeArea.ts`).
 */
export function Hud() {
  const scene = useScene();
  const focus = viewedRogue(scene.state, viewerOf(scene));
  const handOver = handOverData(scene);
  const viewer = pileViewerData(scene, focus);
  useRefusal();
  return (
    <div className="r-hud">
      <Round scene={scene} viewed={focus?.id ?? null} />
      <LeftColumn />
      <EncounterDeck state={scene.state} />
      <div className="r-side">
        <NowPanel scene={scene} />
      </div>
      {viewer && (
        <PileViewerView
          viewer={viewer}
          // While it answers an action being built up to, the back key is the "now" box's Back.
          hint={pileAnswersHeld(scene, scene.ui.pileOpen) ? null : keyHint("back", scene.ui.device)}
          onClose={() => useUi.getState().togglePile(null)}
          onPick={activateCard}
        />
      )}
      <Band scene={scene} rogue={focus} handOver={handOver} />
      {handOver && (
        <HandOverView data={handOver} onDone={() => useUi.getState().endHandOver(handOver.n)} />
      )}
    </div>
  );
}
