/** The HUD over the map: status, alarm, the focused rogue, the hand and turn controls. */
import { getRogueDef, type Option, type RogueState, type Uid } from "@rogues/engine";
import { useRef, useState } from "react";
import { cardDef, focusRogue, rogueName } from "../game/describe.ts";
import { cardOptions, generalOptions } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { type Device, useUi } from "../ui/store.ts";
import { CardFace } from "./Card.tsx";
import { cellCenter, focusOn } from "./geometry.ts";

/** Jailbreak's Alarm thresholds (Codex A and B). */
const ALARM_THRESHOLDS = [10, 20];

const HINTS: Record<Device, Record<"draw" | "endTurn", string | null>> = {
  keyboard: { draw: "R", endTurn: "Space" },
  mouse: { draw: "R", endTurn: "Space" },
  touch: { draw: null, endTurn: null },
  gamepad: { draw: "X", endTurn: "Start" },
};

const PHASES: Record<string, string> = {
  setup: "Setup",
  refresh: "Refresh",
  turns: "Turns",
  threat: "Threat phase",
  endOfRound: "End of round",
  over: "Game over",
};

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
            data-threshold={ALARM_THRESHOLDS.includes(i + 1)}
          />
        ))}
      </div>
    </div>
  );
}

function Sheet({ rogue }: { rogue: RogueState }) {
  const state = useGame((s) => s.state);
  const def = getRogueDef(rogue.defId);
  return (
    <div className="r-sheet r-panel">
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
      {rogue.inPlay.length > 0 && (
        <div className="r-items">
          {rogue.inPlay.map((item) => {
            const d = cardDef(state, item.uid);
            return (
              <button
                type="button"
                key={item.uid}
                className="r-button r-item"
                data-class={d.category === "player" ? d.cardClass : "neutral"}
                data-exhausted={item.exhausted}
                onClick={() => useUi.getState().openMenu({ kind: "card", uid: item.uid })}
              >
                <span className="r-swatch" />
                {d.name}
                {item.usesLeft !== null ? ` (${item.usesLeft})` : ""}
              </button>
            );
          })}
        </div>
      )}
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

function Controls() {
  const prompt = useGame((s) => s.state.pending);
  const device = useUi((s) => s.device);
  const options = generalOptions(prompt);
  return (
    <div className="r-controls">
      {options.map((o) => {
        const hint = HINTS[device][o.kind === "draw" ? "draw" : "endTurn"];
        return (
          <button
            key={o.id}
            type="button"
            className="r-button r-panel"
            onClick={() => useGame.getState().choose(o)}
          >
            {o.kind === "draw" ? "Draw" : "End turn"}
            {hint && <span className="r-key">{hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

function playOption(uid: Uid): Option | undefined {
  return cardOptions(useGame.getState().state.pending, uid).find((o) => o.kind === "play");
}

function Hand({ rogue }: { rogue: RogueState }) {
  const state = useGame((s) => s.state);
  const menu = useUi((s) => s.menu);
  const cursor = useUi((s) => s.cursor);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const [ghost, setGhost] = useState<{ uid: Uid; x: number; y: number } | null>(null);
  const press = useRef<{ uid: Uid; x: number; y: number; dragging: boolean } | null>(null);

  const onPointerDown = (uid: Uid) => (e: React.PointerEvent) => {
    useUi.getState().setDevice(e.pointerType === "touch" ? "touch" : "mouse");
    press.current = { uid, x: e.clientX, y: e.clientY, dragging: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = press.current;
    if (!p) return;
    if (!p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10 && playOption(p.uid)) {
      p.dragging = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    if (p.dragging) setGhost({ uid: p.uid, x: e.clientX, y: e.clientY });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    setGhost(null);
    if (!p) return;
    if (!p.dragging) {
      useUi.getState().openMenu({ kind: "card", uid: p.uid });
      return;
    }
    const target = document.elementFromPoint(e.clientX, e.clientY);
    const option = playOption(p.uid);
    if (option && target?.closest(".r-map")) {
      useUi.getState().closeMenu();
      useGame.getState().choose(option);
    }
  };

  return (
    <>
      <section
        className="r-hand"
        aria-label={`${rogueName(rogue)}'s hand`}
        style={{ "--n": Math.max(2, rogue.hand.length) } as React.CSSProperties}
      >
        {rogue.hand.map((uid, i) => (
          <button
            type="button"
            key={uid}
            className="r-card"
            data-selected={menu?.kind === "card" && menu.uid === uid}
            data-cursor={cursorVisible && cursor.zone === "hand" && cursor.index === i}
            data-playable={cardOptions(state.pending, uid).some((o) => o.kind === "play")}
            onPointerDown={onPointerDown(uid)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => {
              press.current = null;
              setGhost(null);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              useUi.getState().openMenu({ kind: "card", uid });
            }}
          >
            <CardFace state={state} uid={uid} />
          </button>
        ))}
      </section>
      {ghost && (
        <div className="r-card r-ghost r-panel" style={{ left: ghost.x, top: ghost.y }}>
          <CardFace state={state} uid={ghost.uid} />
        </div>
      )}
    </>
  );
}

export function Hud() {
  const state = useGame((s) => s.state);
  const focus =
    state.rogues.find((r) => r.id === state.activeRogue) ??
    focusRogue(state) ??
    state.rogues.find((r) => r.status === "active") ??
    null;
  return (
    <div className="r-hud">
      <Status />
      <Alarm />
      {focus && <Sheet rogue={focus} />}
      {focus && focus.status === "active" && <Hand rogue={focus} />}
      <Others focus={focus} />
      <Controls />
    </div>
  );
}
