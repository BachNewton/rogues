/**
 * The HUD over the map in the live game: the round across the top, the log's
 * button under it at the left, the "now" box in the column at the right, and
 * the band along the bottom with the rogue on screen's piles and cards. Each part is a pure view
 * (`Round.tsx`, `Now.tsx`, `Log.tsx`, `Band.tsx`, `Pile.tsx`) drawn from the
 * stores here, with what pressing, dragging and dropping does.
 */

import type { RogueId, RogueState, Uid } from "@rogues/engine";
import type { Attention } from "@rogues/server/protocol";
import { useEffect, useRef, useState } from "react";
import { viewedRogue } from "../game/describe.ts";
import { drawOption } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { dropZonesFor, pileAnswersHeld, sheetOption } from "../ui/menuModel.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { scaled } from "../ui/settings.ts";
import { type Device, type DropZone, useUi } from "../ui/store.ts";
import { BandView, bandData, type CardEvents } from "./Band.tsx";
import { activateCard, dropCard } from "./cardActions.ts";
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
import { StripOption } from "./strip/StripOption.tsx";
import { stripVariant } from "./strip/variant.ts";
import { useScene } from "./useScene.ts";

/** The key or button that goes back, which closes a pile's list. */
const BACK_HINT: Record<Device, string | null> = {
  keyboard: "Backspace",
  mouse: "Backspace",
  touch: null,
  gamepad: "B",
};

/** How long a refused card shows its reason. */
const REFUSAL_MS = 1800;
/** How far a press moves before it's a drag. */
const DRAG_PX = 10;
/** How long a dragged card takes to go back to where it was picked up. */
const SNAP_MS = 160;

/**
 * A card let go where it can't go goes back where it was picked up: a copy of
 * it travels back from where it was let go. Feedback on the drag, not a change
 * in the game, so it is the drag's own.
 */
function snapBack(el: Element | null | undefined, home: { x: number; y: number }): void {
  const at = el?.getBoundingClientRect();
  const app = document.querySelector(".r-app");
  if (!el || !at || !app || at.width === 0) return;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("r-flying");
  Object.assign(copy.style, {
    position: "fixed",
    left: `${at.left}px`,
    top: `${at.top}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
    margin: "0",
  });
  app.appendChild(copy);
  const dx = home.x - (at.left + at.width / 2);
  const dy = home.y - (at.top + at.height / 2);
  copy
    .animate([{ transform: "rotate(-3deg)" }, { transform: `translate(${dx}px, ${dy}px)` }], {
      duration: scaled(SNAP_MS),
      easing: "ease-out",
    })
    .finished.then(
      () => copy.remove(),
      () => copy.remove(),
    );
}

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

/** The pointer resting on a card: only the other players hear of it. */
function hoverEvents(uid: Uid) {
  return {
    onPointerEnter: () => useUi.getState().setHover({ kind: "card", card: uid }),
    onPointerLeave: () => useUi.getState().leaveHover({ kind: "card", card: uid }),
  };
}

/** The pointer on the ability or a pile. */
function onBandHover(target: Attention["target"], on: boolean): void {
  if (on) useUi.getState().setHover(target);
  else useUi.getState().leaveHover(target);
}

/** Clicking and Enter on a card in play. */
const inPlayEvents: CardEvents = (uid) => ({
  ...hoverEvents(uid),
  onClick: () => activateCard(uid),
  onKeyDown: (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    activateCard(uid);
  },
});

/** A rogue's menu, under their step in the round strip: switching to them (one the player holds) and finding them on the map. */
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

/** The round strip: pressing a rogue's step opens their menu under it, and closes it again. */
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
  const variant = stripVariant();
  if (variant !== "today") {
    return (
      <StripOption
        variant={variant}
        scene={scene}
        viewed={viewed}
        menu={menu}
        onSelect={onSelect}
      />
    );
  }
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

/** What on screen each place a card can be dropped is. */
const DROP_SELECTOR: Record<DropZone, string> = {
  table: ".r-inplay",
  play: ".r-map, .r-now",
  discard: '.r-pile[data-pile="discard"]',
  hand: ".r-hand",
};

/** Which of the places a card can go the point is over, if any. */
function overDrop(zones: readonly DropZone[], x: number, y: number): DropZone | null {
  const target = document.elementFromPoint(x, y);
  return zones.find((zone) => target?.closest(DROP_SELECTOR[zone]) != null) ?? null;
}

interface Press {
  /** The card pressed; null: the deck. */
  uid: Uid | null;
  el: HTMLElement;
  x: number;
  y: number;
  dragging: boolean;
  /** Set once the press has done something (a refusal), so letting go does nothing more. */
  done: boolean;
}

/**
 * The band. Clicking a card acts on it (`activateCard`). A card in hand can
 * also be dragged to where it goes: a ready item across the divider to the
 * cards in play, anything else ready onto the map or the "now" box, and a card
 * the rogue can scrap onto the discard pile; those places light up while it's
 * dragged. The deck draws, pressed or with its top card dragged into the
 * hand; the discard pile and the deck's Look tab open a pile's list.
 */
function Band({
  scene,
  rogue,
  handOver,
}: {
  scene: Scene;
  rogue: RogueState | null;
  handOver: HandOverData | null;
}) {
  const [ghost, setGhost] = useState<{ uid: Uid | null; x: number; y: number } | null>(null);
  const press = useRef<Press | null>(null);
  // The click that ends a drag of the deck's top card isn't a press of the deck.
  const deckDragged = useRef(false);
  const draw = () => {
    const game = useGame.getState();
    const option = drawOption(game.state.pending, rogue?.id);
    if (option) game.choose(option);
  };

  const release = () => {
    press.current = null;
    setGhost(null);
    useUi.getState().setDragging(null);
  };

  const onPointerDown = (uid: Uid | null) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    deckDragged.current = false;
    useUi.getState().setDevice(e.pointerType === "touch" ? "touch" : "mouse");
    press.current = {
      uid,
      el: e.currentTarget,
      x: e.clientX,
      y: e.clientY,
      dragging: false,
      done: false,
    };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || p.done) return;
    if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_PX) {
      const state = useGame.getState().state;
      const zones: DropZone[] =
        p.uid !== null
          ? dropZonesFor(state, p.uid)
          : drawOption(state.pending, rogue?.id)
            ? ["hand"]
            : [];
      if (zones.length === 0) {
        // Only a card that has somewhere to go can be picked up: any other
        // refuses; the deck, when it can't be drawn from, stays put.
        p.done = true;
        if (p.uid !== null) activateCard(p.uid);
        return;
      }
      p.dragging = true;
      p.el.setPointerCapture(e.pointerId);
      useUi.getState().setDragging({ uid: p.uid, zones, over: null });
    }
    if (p.dragging) {
      setGhost({ uid: p.uid, x: e.clientX, y: e.clientY });
      const dragging = useUi.getState().dragging;
      if (dragging) {
        const over = overDrop(dragging.zones, e.clientX, e.clientY);
        if (over !== dragging.over) useUi.getState().setDragging({ ...dragging, over });
      }
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    const zones = useUi.getState().dragging?.zones ?? [];
    const ghostEl = document.querySelector(".r-ghost");
    if (!p || p.done) {
      release();
      return;
    }
    if (!p.dragging) {
      release();
      // The deck answers its own click.
      if (p.uid !== null) activateCard(p.uid);
      return;
    }
    const zone = overDrop(zones, e.clientX, e.clientY);
    if (p.uid === null) {
      deckDragged.current = true;
      // The ghost is still on screen as the change is made: the card goes from where it was let go.
      if (zone === "hand") {
        release();
        draw();
        return;
      }
    } else if (zone) {
      release();
      dropCard(p.uid, zone);
      return;
    }
    // Dropped where it can't go: it snaps back to where it came from.
    const home = p.el.getBoundingClientRect();
    snapBack(ghostEl?.querySelector(".r-face, .r-ghost-back"), {
      x: home.left + home.width / 2,
      y: home.top + home.height / 2,
    });
    release();
  };

  const handEvents: CardEvents = (uid) => ({
    ...hoverEvents(uid),
    onPointerDown: onPointerDown(uid),
    onPointerMove,
    onPointerUp,
    onPointerCancel: release,
    onKeyDown: (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      activateCard(uid);
    },
  });

  return (
    <BandView
      band={bandData(scene, rogue, ghost)}
      slide={rogue ? slideOf(scene, rogue.id) : undefined}
      leaving={handOver && <LeavingRowView data={handOver} />}
      handEvents={handEvents}
      inPlayEvents={inPlayEvents}
      onUseAbility={() => {
        const option = rogue && sheetOption(useGame.getState().state, rogue.id);
        if (option) useGame.getState().choose(option);
      }}
      deckEvents={{
        onPointerDown: onPointerDown(null),
        onPointerMove,
        onPointerUp,
        onPointerCancel: release,
      }}
      onDraw={() => {
        if (deckDragged.current) {
          deckDragged.current = false;
          return;
        }
        draw();
      }}
      onPile={(pile) => useUi.getState().togglePile(pile)}
      onHover={onBandHover}
    />
  );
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
      <div className="r-side">
        <NowPanel scene={scene} />
      </div>
      {viewer && (
        <PileViewerView
          viewer={viewer}
          // While it answers an action being built up to, the back key is the "now" box's Back.
          hint={pileAnswersHeld(scene, scene.ui.pileOpen) ? null : BACK_HINT[scene.ui.device]}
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
