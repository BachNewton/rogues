/** The HUD over the map: status and Recent, alarm, the rogue on screen (table, sheet, hand), other rogues and turn controls. */
import {
  type CardState,
  getRogueDef,
  getScenario,
  type Option,
  type RogueState,
  type Uid,
} from "@rogues/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { reasonLine, statesByCard } from "../game/cardStatus.ts";
import { cardDef, rogueName, viewedRogue } from "../game/describe.ts";
import { generalOptions } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { dispatch } from "../input/intents.ts";
import { useOnline } from "../net/online.ts";
import { choiceFor, sheetOption } from "../ui/menuModel.ts";
import { type Device, useUi } from "../ui/store.ts";
import { CardFace } from "./Card.tsx";
import { activateCard, dropZoneFor, openCardMenu } from "./cardActions.ts";
import { Glyph, waitingGlyph } from "./Glyph.tsx";
import { cellCenter, focusOn } from "./geometry.ts";
import { snapBack } from "./motion.ts";
import { Recent } from "./Recent.tsx";

/** Button hints for the device used last: the key or button for each control. */
export const HINTS: Record<Device, Record<"draw" | "endTurn" | "menu", string | null>> = {
  keyboard: { draw: "R", endTurn: "Space", menu: "Esc" },
  mouse: { draw: "R", endTurn: "Space", menu: "Esc" },
  touch: { draw: null, endTurn: null, menu: null },
  gamepad: { draw: "X", endTurn: "Start", menu: "Select" },
};

const PHASES: Record<string, string> = {
  setup: "Setup",
  refresh: "Refresh",
  turns: "Turns",
  endOfPlayerPhase: "End of player phase",
  threat: "Threat phase",
  over: "Game over",
};

/** How long a refused card shows its reason. */
const REFUSAL_MS = 1800;
/** How far a press moves before it's a drag. */
const DRAG_PX = 10;
/** How long a touch holds still to open a card's menu. */
const LONG_PRESS_MS = 500;

function Swatches({ rogue }: { rogue: RogueState }) {
  const def = getRogueDef(rogue.defId);
  return (
    <>
      <span className="r-swatch" data-class={def.classes[0]} title={def.classes[0]} />
      <span className="r-swatch" data-class={def.classes[1]} title={def.classes[1]} />
    </>
  );
}

function Status() {
  const state = useGame((s) => s.state);
  const active = state.rogues.find((r) => r.id === state.activeRogue);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return (
    <div
      className="r-status r-panel"
      onPointerDown={(e) => {
        if (e.pointerType === "touch")
          timer.current = setTimeout(() => useUi.getState().toggleDebug(), 800);
      }}
      onPointerUp={() => timer.current && clearTimeout(timer.current)}
      onPointerLeave={() => timer.current && clearTimeout(timer.current)}
    >
      <span>
        Round {state.round} · {PHASES[state.phase]}
      </span>
      {active && (
        <span>
          {rogueName(active)}'s turn{" "}
          <span className="r-pips" title={`${active.actionsLeft} of 4 actions left`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="r-pip" data-on={i < active.actionsLeft} />
            ))}
          </span>
        </span>
      )}
    </div>
  );
}

function Alarm() {
  const alarm = useGame((s) => s.state.alarm);
  const scenario = useGame((s) => s.state.scenario);
  const thresholds = getScenario(scenario).alarmThresholds.map((t) => t.level);
  const length = Math.max(20, alarm);
  return (
    <div className="r-alarm r-panel">
      <span>Alarm {alarm}</span>
      <div className="r-meter" aria-hidden="true">
        {Array.from({ length }, (_, n) => n).map((i) => (
          <span
            key={i}
            className="r-seg"
            data-on={i < alarm}
            data-threshold={thresholds.includes(i + 1)}
          />
        ))}
      </div>
    </div>
  );
}

/** What a card's peek says about its state: the reason, for waiting and blocked cards (and every card in detail mode). */
function noteFor(card: CardState | undefined, detail: boolean): string | null {
  if (!card || (card.status === "ready" && !detail)) return null;
  return reasonLine(card, detail);
}

/** The card shown large over a hovered or focused card, with the rules and its state's reason. */
function Peek({ uid, note }: { uid: Uid; note: string | null }) {
  const state = useGame((s) => s.state);
  return (
    <span className="r-card-peek" aria-hidden="true">
      <CardFace state={state} uid={uid} size="large" />
      {note && <span className="r-card-note">{note}</span>}
    </span>
  );
}

/** The reason a card just refused to be played, beside it for a moment. */
function Refusal({ uid }: { uid: Uid }) {
  const refusal = useUi((s) => s.refusal);
  if (refusal?.uid !== uid) return null;
  return (
    <span key={refusal.at} className="r-card-refusal" role="status">
      {refusal.text}
    </span>
  );
}

/** Shakes a refused card, and clears the refusal once it has been read. */
function useRefusal(): void {
  const refusal = useUi((s) => s.refusal);
  useEffect(() => {
    if (!refusal) return;
    document
      .querySelector(`.r-card[data-uid="${refusal.uid}"]`)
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

/** Up to this many cards in play show as full tiles, two to a row; more show as their art alone. */
const FULL_TILES = 4;

/**
 * The rogue's cards in play, as tiles on the table above the character sheet.
 * The table has a fixed size: each tile has a slot from its place in the row,
 * filled from the bottom left, so a card arriving or leaving moves no other.
 * With more cards than fit as full tiles, they show as their art alone, five
 * to a row; rows past what fits overlap upwards.
 */
function Table({ rogue }: { rogue: RogueState }) {
  const state = useGame((s) => s.state);
  const detail = useUi((s) => s.detailMode);
  const menu = useUi((s) => s.menu);
  const cursor = useUi((s) => s.cursor);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const states = useMemo(() => statesByCard(state, rogue.id), [state, rogue.id]);
  const dense = rogue.inPlay.length > FULL_TILES;
  const cols = dense ? 5 : 2;
  return (
    <section
      className="r-table"
      data-dense={dense}
      aria-label={`${rogueName(rogue)}'s cards in play`}
      style={{ "--rows": Math.ceil(rogue.inPlay.length / cols) } as React.CSSProperties}
    >
      {rogue.inPlay.map((item, i) => {
        const card = states.get(item.uid);
        return (
          <button
            type="button"
            key={item.uid}
            className="r-card"
            style={{ "--col": i % cols, "--row": Math.floor(i / cols) } as React.CSSProperties}
            data-uid={item.uid}
            data-size="tile"
            data-state={choiceFor(state, item.uid) ? "ready" : card?.status}
            data-exhausted={item.exhausted}
            data-selected={menu?.kind === "card" && menu.uid === item.uid}
            data-cursor={cursorVisible && cursor.zone === "table" && cursor.index === i}
            aria-label={cardDef(state, item.uid).name}
            aria-description={card ? reasonLine(card, detail) : undefined}
            onClick={(e) => activateCard(item.uid, e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              activateCard(item.uid, e.currentTarget);
            }}
            onContextMenu={onCardMenu(item.uid)}
          >
            <CardFace state={state} uid={item.uid} size="tile" item={item} />
            <Peek uid={item.uid} note={noteFor(card, detail)} />
            <Refusal uid={item.uid} />
          </button>
        );
      })}
    </section>
  );
}

/**
 * The character sheet. When the rogue's own ability can be used now (Falo's,
 * before a test), the sheet lights up like a ready card, and clicking it uses it.
 */
function Sheet({ rogue }: { rogue: RogueState }) {
  const state = useGame((s) => s.state);
  const cursor = useUi((s) => s.cursor);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const def = getRogueDef(rogue.defId);
  const option = sheetOption(state, rogue.id);
  return (
    <button
      type="button"
      className="r-sheet r-panel"
      data-state={option ? "ready" : undefined}
      data-cursor={cursorVisible && cursor.zone === "sheet"}
      aria-disabled={!option}
      aria-description={option?.label}
      title={option?.label}
      onClick={() => option && useGame.getState().choose(option)}
    >
      <span className="r-sheet-name">
        {def.name}, {def.title} <Swatches rogue={rogue} />
      </span>
      <span>
        Health {rogue.health}/{rogue.maxHealth} · Gear {rogue.gear}
        {rogue.hidden ? " · hidden" : ""}
      </span>
      <span className="r-muted r-stats">
        Might {def.stats.might} · Dex {def.stats.dexterity} · Agility {def.stats.agility} · Will{" "}
        {def.stats.will}
      </span>
      <span className="r-muted r-ability">{def.ability}</span>
    </button>
  );
}

/** Bottom left: the rogue on screen's table and character sheet; where a dragged item is dropped. */
function Corner({ rogue }: { rogue: RogueState }) {
  const dragging = useUi((s) => s.dragging);
  return (
    <div
      className="r-corner"
      data-drop={dragging?.zone === "table"}
      data-over={dragging?.zone === "table" && dragging.over}
    >
      <Table rogue={rogue} />
      <Sheet rogue={rogue} />
    </div>
  );
}

function Others({ focus }: { focus: RogueState | null }) {
  const rogues = useGame((s) => s.state.rogues);
  const others = rogues.filter((r) => r.id !== focus?.id);
  return (
    <>
      {others.map((r, i) => (
        <button
          type="button"
          key={r.id}
          className="r-other r-panel"
          style={{ "--i": i } as React.CSSProperties}
          onClick={() => {
            const ui = useUi.getState();
            if (ui.camera && r.location)
              ui.setCamera(focusOn(cellCenter(r.location), ui.camera.zoom));
          }}
        >
          {rogueName(r)} <Swatches rogue={r} />
          {r.status === "active"
            ? ` ${r.health}/${r.maxHealth} · Gear ${r.gear}`
            : ` · ${r.status}`}
        </button>
      ))}
    </>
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

/** Menu, Draw and End turn, in a column of their own. */
function Controls() {
  const prompt = useGame((s) => s.state.pending);
  const device = useUi((s) => s.device);
  const options = generalOptions(prompt);
  const draw = options.find((o) => o.kind === "draw");
  const endTurn = options.find((o) => o.kind === "endTurn");
  const hints = HINTS[device];
  const choose = (o: Option | undefined) => (o ? () => useGame.getState().choose(o) : null);
  return (
    <div className="r-controls">
      <ControlButton
        label="Menu"
        hint={hints.menu}
        onPress={() => dispatch({ type: "systemMenu" })}
      />
      <ControlButton label="Draw" hint={hints.draw} onPress={choose(draw)} />
      <ControlButton label="End turn" hint={hints.endTurn} onPress={choose(endTurn)} />
    </div>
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
function Hand({ rogue }: { rogue: RogueState }) {
  const state = useGame((s) => s.state);
  const menu = useUi((s) => s.menu);
  const cursor = useUi((s) => s.cursor);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const detail = useUi((s) => s.detailMode);
  const states = useMemo(() => statesByCard(state, rogue.id), [state, rogue.id]);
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

  return (
    <>
      <section
        className="r-hand"
        data-dragging={ghost !== null}
        aria-label={`${rogueName(rogue)}'s hand`}
        style={{ "--n": Math.max(1, rogue.hand.length) } as React.CSSProperties}
      >
        {rogue.hand.map((uid, i) => {
          const card = states.get(uid);
          return (
            <button
              type="button"
              key={uid}
              className="r-card"
              style={{ "--i": i } as React.CSSProperties}
              data-uid={uid}
              data-size="hand"
              data-state={choiceFor(state, uid) ? "ready" : card?.status}
              data-lifted={ghost?.uid === uid}
              data-selected={menu?.kind === "card" && menu.uid === uid}
              data-cursor={cursorVisible && cursor.zone === "hand" && cursor.index === i}
              aria-label={cardDef(state, uid).name}
              aria-description={card ? reasonLine(card, detail) : undefined}
              onPointerDown={onPointerDown(uid)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={release}
              onContextMenu={onCardMenu(uid)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                activateCard(uid, e.currentTarget);
              }}
            >
              <CardFace state={state} uid={uid} size="hand" />
              {card?.status === "waiting" && (
                // The full sentence is the card's description, and its peek's note.
                <span className="r-card-wait" aria-hidden="true">
                  <Glyph name={waitingGlyph(card.waitingFor)} />
                </span>
              )}
              <Peek uid={uid} note={noteFor(card, detail)} />
              <Refusal uid={uid} />
            </button>
          );
        })}
      </section>
      {ghost && (
        <div className="r-ghost" style={{ left: ghost.x, top: ghost.y }}>
          <CardFace state={state} uid={ghost.uid} size="hand" />
        </div>
      )}
    </>
  );
}

/**
 * Every part of the HUD has a fixed place and size, set in the skin layer
 * (`skins/base.css`): the hand along the bottom, the rogue on screen's table and
 * sheet in the left gutter above it, the other rogues and the turn controls in
 * the right gutter. Nothing is measured, so nothing moves when something else
 * appears or goes.
 */
export function Hud() {
  const state = useGame((s) => s.state);
  const picked = useUi((s) => s.viewRogue);
  const seat = useOnline((s) => s.seat);
  const focus = viewedRogue(state, picked, seat);
  useRefusal();
  return (
    <div className="r-hud">
      <div className="r-topleft">
        <Status />
        <Recent />
      </div>
      <Alarm />
      {focus && <Corner rogue={focus} />}
      {focus && focus.status === "active" && <Hand rogue={focus} />}
      <Others focus={focus} />
      <Controls />
    </div>
  );
}
