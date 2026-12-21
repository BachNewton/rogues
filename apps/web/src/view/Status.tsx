/**
 * The HUD's status views: the round status at the top left, the Alarm at the
 * top right, and the other rogues in the right column. Pure views: they draw
 * only their props, which `statusData`, `alarmData` and `othersData` derive
 * from a scene.
 */
import { getScenario, type RogueId, type RogueState } from "@rogues/engine";
import { useRef } from "react";
import { rogueName } from "../game/describe.ts";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

const PHASES: Record<string, string> = {
  setup: "Setup",
  refresh: "Refresh",
  turns: "Turns",
  endOfPlayerPhase: "End of player phase",
  threat: "Threat phase",
  over: "Game over",
};

export interface StatusData {
  round: number;
  phase: string;
  /** Whose turn it is, and their actions left. */
  turn: { name: string; actionsLeft: number } | null;
}

export function statusData({ state }: Scene): StatusData {
  const active = state.rogues.find((r) => r.id === state.activeRogue);
  return {
    round: state.round,
    phase: PHASES[state.phase] ?? state.phase,
    turn: active ? { name: rogueName(active), actionsLeft: active.actionsLeft } : null,
  };
}

/** End turn's state: its key, and what pressing it does (null while it can't be used). */
export interface EndTurnControl {
  hint: string | null;
  onPress: (() => void) | null;
}

/**
 * The round, the phase and whose turn it is, with End turn beside the actions
 * left: always in its place, dimmed while it can't be used. A long press (touch)
 * opens the debug menu.
 */
export function StatusView({
  status,
  endTurn,
  onLongPress,
}: {
  status: StatusData;
  endTurn: EndTurnControl;
  onLongPress?: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return (
    <div
      className="r-status r-panel"
      onPointerDown={(e) => {
        if (e.pointerType === "touch" && onLongPress) timer.current = setTimeout(onLongPress, 800);
      }}
      onPointerUp={() => timer.current && clearTimeout(timer.current)}
      onPointerLeave={() => timer.current && clearTimeout(timer.current)}
    >
      <span>
        Round {status.round} · {status.phase}
      </span>
      {status.turn && (
        <span className="r-status-turn">
          {status.turn.name}'s turn{" "}
          <span className="r-pips" title={`${status.turn.actionsLeft} of 4 actions left`}>
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="r-pip" data-on={i < (status.turn?.actionsLeft ?? 0)} />
            ))}
          </span>
        </span>
      )}
      <button
        type="button"
        className="r-button r-end-turn"
        aria-disabled={endTurn.onPress === null}
        tabIndex={endTurn.onPress === null ? -1 : undefined}
        onClick={() => endTurn.onPress?.()}
      >
        End turn
        {endTurn.hint && <span className="r-key">{endTurn.hint}</span>}
      </button>
    </div>
  );
}

export interface AlarmData {
  level: number;
  /** The levels that set something off. */
  thresholds: number[];
}

export function alarmData({ state }: Scene): AlarmData {
  return {
    level: state.alarm,
    thresholds: getScenario(state.scenario).alarmThresholds.map((t) => t.level),
  };
}

export function AlarmView({ alarm }: { alarm: AlarmData }) {
  const length = Math.max(20, alarm.level);
  return (
    <div className="r-alarm r-panel">
      <span>Alarm {alarm.level}</span>
      <div className="r-meter" aria-hidden="true">
        {Array.from({ length }, (_, n) => n).map((i) => (
          <span
            key={i}
            className="r-seg"
            data-on={i < alarm.level}
            data-threshold={alarm.thresholds.includes(i + 1)}
          />
        ))}
      </div>
    </div>
  );
}

export interface OtherRogue extends RogueBadge {
  status: RogueState["status"];
  health: number;
  maxHealth: number;
  gear: number;
}

/** Every rogue but the one on screen. */
export function othersData({ state }: Scene, focus: RogueId | null): OtherRogue[] {
  return state.rogues
    .filter((r) => r.id !== focus)
    .map((r) => ({
      ...rogueBadge(r),
      status: r.status,
      health: r.health,
      maxHealth: r.maxHealth,
      gear: r.gear,
    }));
}

/** The other rogues, one button each: pressing one brings them into view. */
export function OthersView({
  others,
  onSelect,
}: {
  others: OtherRogue[];
  onSelect?: (rogue: RogueId) => void;
}) {
  return (
    <>
      {others.map((r, i) => (
        <button
          type="button"
          key={r.id}
          className="r-other r-panel"
          style={{ "--i": i } as React.CSSProperties}
          onClick={() => onSelect?.(r.id)}
        >
          <RogueName who={r} />
          {r.status === "active"
            ? ` ${r.health}/${r.maxHealth} · Gear ${r.gear}`
            : ` · ${r.status}`}
        </button>
      ))}
    </>
  );
}
