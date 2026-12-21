/**
 * The HUD's status views: the round status at the top left and the Alarm at
 * the top right. Pure views: they draw only their props, which `statusData`
 * and `alarmData` derive from a scene.
 */
import { getScenario } from "@rogues/engine";
import { useRef } from "react";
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
}

/** The round and its phase. Whose turn it is, and their actions, are on the party frames. */
export function statusData({ state }: Scene): StatusData {
  return { round: state.round, phase: PHASES[state.phase] ?? state.phase };
}

/** End turn's state: its key, and what pressing it does (null while it can't be used). */
export interface EndTurnControl {
  hint: string | null;
  onPress: (() => void) | null;
}

/**
 * The round and the phase, with End turn at the end of the line: always in its
 * place, dimmed while it can't be used. Whose turn it is, and their actions,
 * are on the party frames. A long press (touch) opens the debug menu.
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
