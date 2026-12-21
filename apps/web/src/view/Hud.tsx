/**
 * The HUD over the map in the live game: status, the Alarm and the log, the
 * party, the rogue on screen (table, hand) and turn controls. Each part
 * is a pure view (`Status.tsx`, `Party.tsx`, `Corner.tsx`, `Hand.tsx`,
 * `Log.tsx`) drawn from the stores here, with what pressing, dragging
 * and dropping does.
 */
import type { Option, RogueId, RogueState, Uid } from "@rogues/engine";
import { useEffect, useRef, useState } from "react";
import { viewedRogue } from "../game/describe.ts";
import { generalOptions } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { sheetOption } from "../ui/menuModel.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { type Device, useUi } from "../ui/store.ts";
import { CornerView, tableData } from "./Corner.tsx";
import { activateCard, dropZoneFor, openCardMenu } from "./cardActions.ts";
import { type CardEvents, HandView, handData } from "./Hand.tsx";
import { HandOverView, handOverData, slideOf } from "./HandOver.tsx";
import { LogButton, LogPanel } from "./LogPanel.tsx";
import { snapBack } from "./motion.ts";
import { PartyView, partyData } from "./Party.tsx";
import { RogueMenuView, rogueMenuActions, rogueMenuData } from "./RogueMenu.tsx";
import { AlarmView, alarmData, StatusView, statusData } from "./Status.tsx";
import { type Scene, viewerOf } from "./scene.ts";
import { useScene } from "./useScene.ts";

/** Button hints for the device used last: the key or button for each control. */
export const HINTS: Record<Device, Record<"draw" | "endTurn" | "menu", string | null>> = {
  keyboard: { draw: "R", endTurn: "Space", menu: "Esc" },
  mouse: { draw: "R", endTurn: "Space", menu: "Esc" },
  touch: { draw: null, endTurn: null, menu: null },
  gamepad: { draw: "X", endTurn: "Start", menu: "Select" },
};

/** How long a refused card shows its reason. */
const REFUSAL_MS = 1800;
/** How far a press moves before it's a drag. */
const DRAG_PX = 10;
/** How long a touch holds still to open a card's menu. */
const LONG_PRESS_MS = 500;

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
        { duration: 220, easing: "ease-in-out" },
      );
    const timer = setTimeout(() => {
      if (useUi.getState().refusal?.at === refusal.at) useUi.setState({ refusal: null });
    }, REFUSAL_MS);
    return () => clearTimeout(timer);
  }, [refusal]);
}

/** Right-click (mouse) opens a card's menu: what it is, and what else it can do now. */
function onCardMenu(uid: Uid) {
  return (e: React.MouseEvent) => {
    e.preventDefault();
    openCardMenu(uid);
  };
}

/** Clicking, Enter and right-click on a card on the table. */
const tileEvents: CardEvents = (uid) => ({
  onClick: (e) => activateCard(uid, e.currentTarget),
  onKeyDown: (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    activateCard(uid, e.currentTarget);
  },
  onContextMenu: onCardMenu(uid),
});

/** Bottom left: the rogue on screen's table; where a dragged item is dropped. */
function Corner({ scene, rogue }: { scene: Scene; rogue: RogueState }) {
  const dragging = scene.ui.dragging;
  return (
    <CornerView
      table={tableData(scene, rogue)}
      drop={dragging?.zone !== "table" ? "none" : dragging.over ? "over" : "drop"}
      cardEvents={tileEvents}
      onUseAbility={() => {
        const option = sheetOption(useGame.getState().state, rogue.id);
        if (option) useGame.getState().choose(option);
      }}
    />
  );
}

/** A rogue's menu, beside their party frame: switching to them (one the player holds) and finding them on the map. */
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
  if (!menu) return null;
  const { cursorVisible, menuIndex } = scene.ui;
  return (
    <RogueMenuView
      menu={menu}
      focused={cursorVisible ? (rogueMenuActions(menu)[menuIndex] ?? null) : null}
      onSwitch={() => runRogueAction(rogue, "switch")}
      onShowOnMap={() => runRogueAction(rogue, "showOnMap")}
    />
  );
}

/** A turn control: always in its place, and shown disabled (with its key) when it can't be used now. */
function ControlButton({
  label,
  hint,
  onPress,
}: {
  label: string;
  hint: string | null;
  /** What it does; null while it can't be used. */
  onPress: (() => void) | null;
}) {
  return (
    <button
      type="button"
      className="r-button r-panel"
      aria-disabled={onPress === null}
      tabIndex={onPress === null ? -1 : undefined}
      onClick={() => onPress?.()}
    >
      {label}
      {hint && <span className="r-key">{hint}</span>}
    </button>
  );
}

/** Plays a general option (Draw, End turn), or null while the engine doesn't offer it. */
function chooser(o: Option | undefined): (() => void) | null {
  return o ? () => useGame.getState().choose(o) : null;
}

/**
 * Draw, in the right column. Esc (Select on a gamepad) opens the game menu, as
 * in most games, so it has no button, except on a touch screen, which has no
 * key for it.
 */
function Controls({ touch }: { touch: boolean }) {
  const prompt = useGame((s) => s.state.pending);
  const device = useUi((s) => s.device);
  const draw = generalOptions(prompt).find((o) => o.kind === "draw");
  const hints = HINTS[device];
  return (
    <div className="r-controls">
      {touch && (
        <ControlButton
          label="Menu"
          hint={hints.menu}
          onPress={() => dispatch({ type: "systemMenu" })}
        />
      )}
      <ControlButton label="Draw" hint={hints.draw} onPress={chooser(draw)} />
    </div>
  );
}

/** The round status, with End turn on it. */
function Status({ scene }: { scene: Scene }) {
  const device = useUi((s) => s.device);
  const endTurn = generalOptions(scene.state.pending).find((o) => o.kind === "endTurn");
  return (
    <StatusView
      status={statusData(scene)}
      endTurn={{ hint: HINTS[device].endTurn, onPress: chooser(endTurn) }}
      onLongPress={() => useUi.getState().toggleDebug()}
    />
  );
}

/** Whether the point is over a place a card can be dropped. */
function overDrop(zone: "table" | "play", x: number, y: number): boolean {
  const target = document.elementFromPoint(x, y);
  return zone === "table"
    ? target?.closest(".r-corner") != null
    : target?.closest(".r-map, .r-resolution") != null;
}

interface Press {
  uid: Uid;
  el: HTMLElement;
  x: number;
  y: number;
  dragging: boolean;
  /** Set once the press has done something (a refusal, a long press), so letting go does nothing more. */
  done: boolean;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * The rogue's hand. Clicking a card acts on it (`activateCard`). A ready card
 * can also be dragged to where it goes: an item onto the table, anything else
 * onto the map or the Resolution panel; those places light up while it's dragged.
 */
function Hand({ scene, rogue }: { scene: Scene; rogue: RogueState }) {
  const [ghost, setGhost] = useState<{ uid: Uid; x: number; y: number } | null>(null);
  const press = useRef<Press | null>(null);

  const release = () => {
    const p = press.current;
    if (p?.timer) clearTimeout(p.timer);
    press.current = null;
    setGhost(null);
    useUi.getState().setDragging(null);
  };

  const onPointerDown = (uid: Uid) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const touch = e.pointerType === "touch";
    useUi.getState().setDevice(touch ? "touch" : "mouse");
    const p: Press = {
      uid,
      el: e.currentTarget,
      x: e.clientX,
      y: e.clientY,
      dragging: false,
      done: false,
      timer: null,
    };
    if (touch) {
      p.timer = setTimeout(() => {
        p.done = true;
        openCardMenu(uid);
      }, LONG_PRESS_MS);
    }
    press.current = p;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p || p.done) return;
    if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_PX) {
      if (p.timer) clearTimeout(p.timer);
      const zone = dropZoneFor(p.uid);
      if (!zone) {
        // Only a card that's ready can be picked up: any other refuses.
        p.done = true;
        activateCard(p.uid, p.el);
        return;
      }
      p.dragging = true;
      p.el.setPointerCapture(e.pointerId);
      useUi.getState().setDragging({ uid: p.uid, zone, over: false });
    }
    if (p.dragging) {
      setGhost({ uid: p.uid, x: e.clientX, y: e.clientY });
      const dragging = useUi.getState().dragging;
      if (dragging) {
        const over = overDrop(dragging.zone, e.clientX, e.clientY);
        if (over !== dragging.over) useUi.getState().setDragging({ ...dragging, over });
      }
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    const zone = useUi.getState().dragging?.zone;
    const ghostEl = document.querySelector(".r-ghost");
    if (!p || p.done) {
      release();
      return;
    }
    if (!p.dragging) {
      release();
      activateCard(p.uid, p.el);
      return;
    }
    if (zone && overDrop(zone, e.clientX, e.clientY)) {
      release();
      activateCard(p.uid, ghostEl ?? p.el);
      return;
    }
    // Dropped where it can't go: it snaps back to the hand.
    const home = p.el.getBoundingClientRect();
    snapBack(ghostEl?.querySelector(".r-face"), {
      x: home.left + home.width / 2,
      y: home.top + home.height / 2,
    });
    release();
  };

  const events: CardEvents = (uid) => ({
    onPointerDown: onPointerDown(uid),
    onPointerMove,
    onPointerUp,
    onPointerCancel: release,
    onContextMenu: onCardMenu(uid),
    onKeyDown: (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      activateCard(uid, e.currentTarget);
    },
  });

  return (
    <HandView
      hand={handData(scene, rogue, ghost)}
      cardEvents={events}
      slide={slideOf(scene, rogue.id)}
    />
  );
}

/** A hand-over, as `HandOver.tsx` presents it, ended once it has been shown. */
function HandOver({ scene }: { scene: Scene }) {
  const data = handOverData(scene);
  if (!data) return null;
  return <HandOverView data={data} onDone={() => useUi.getState().endHandOver(data.n)} />;
}

/**
 * Every part of the HUD has a fixed place and size, set in the stylesheets
 * (`styles/base/`): the hand along the bottom, the party at the top of the
 * left column and the rogue on screen's table at its foot, the turn controls in
 * the right
 * column. The columns sit beside the hand, and rise above it only when the hand
 * has too many cards to fit between them, which the stylesheet works out from the card
 * count (`--n`). Nothing is measured.
 */
export function Hud() {
  const scene = useScene();
  const focus = viewedRogue(scene.state, viewerOf(scene));
  const touch = useUi((s) => s.device) === "touch";
  useRefusal();
  return (
    <div
      className="r-hud"
      style={
        {
          "--n": focus?.status === "active" ? Math.max(1, focus.hand.length) : 1,
          "--r-controls-n": touch ? 2 : 1,
        } as React.CSSProperties
      }
    >
      <div className="r-topleft">
        <Status scene={scene} />
      </div>
      <AlarmView alarm={alarmData(scene)} />
      <LogButton />
      <LogPanel />
      <PartyView
        party={partyData(scene, focus?.id ?? null)}
        onSelect={(id) => {
          const ui = useUi.getState();
          if (ui.menu?.kind === "rogue" && ui.menu.rogue === id) ui.closeMenu();
          else {
            // Opened by pointer: no button is focused until an arrow key or the d-pad moves in.
            ui.openMenu({ kind: "rogue", rogue: id });
            useUi.setState({ cursorVisible: false });
          }
        }}
      />
      {scene.ui.menu?.kind === "rogue" && (
        <RogueMenu scene={scene} rogue={scene.ui.menu.rogue} viewed={focus?.id ?? null} />
      )}
      {focus && <Corner scene={scene} rogue={focus} />}
      {focus && focus.status === "active" && <Hand key={focus.id} scene={scene} rogue={focus} />}
      <HandOver scene={scene} />
      <Controls touch={touch} />
    </div>
  );
}
