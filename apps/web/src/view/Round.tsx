/**
 * The round, across the top of the screen: the round's number at the left
 * edge, the threat phase at the right, and between them, centred on the
 * screen, the round's other steps, all left to right in the order they happen. Refresh (in round 1, the opening
 * hands in its place); a step per rogue in seat
 * order, which is that rogue's frame (`Party.tsx`); the end of the player
 * phase; and the threat phase, which carries the Alarm, a count of the
 * enemies and its own steps. The step happening now is lit, finished steps are
 * quieter and say what they did where that fits, and steps to come are plain.
 *
 * A pure view: it draws only its props, which `roundData` derives from a
 * scene. The order of play and where it stands come from the engine
 * (`roundProgress`, `turnState`). The frames keep their seats, whatever order the
 * rogues act in.
 */
import {
  getScenario,
  type RogueId,
  roundProgress,
  type StepStatus,
  threatSummary,
} from "@rogues/engine";
import type { ReactNode } from "react";
import { useRef } from "react";
import { anchor } from "../game/motions.ts";
import { openingNote, phaseEndNote, refreshNote } from "../game/round.ts";
import { Glyph } from "./Glyph.tsx";
import { FrameView, type PartyMember, partyData } from "./Party.tsx";
import type { Scene } from "./scene.ts";

export interface AlarmData {
  level: number;
  /** The levels that set something off. */
  thresholds: number[];
}

export interface RoundData {
  round: number;
  /** The round's first step: Refresh, or in round 1 the opening hands. */
  refresh: { name: string; status: StepStatus; note: string | null };
  /** Every rogue, in seat order: their turn's step. */
  rogues: PartyMember[];
  phaseEnd: { status: StepStatus; note: string | null };
  threat: {
    status: StepStatus;
    alarm: AlarmData;
    /** The enemies on the map, in one line. */
    enemies: string;
    steps: { id: string; label: string; status: StepStatus }[];
  };
}

/** `viewed`: the rogue on screen, whose frame is ringed. */
export function roundData(scene: Scene, viewed: RogueId | null): RoundData {
  const { state } = scene;
  const progress = roundProgress(state);
  return {
    round: progress.round,
    refresh: progress.opening
      ? { name: "Opening hands", status: progress.refresh, note: openingNote(state) }
      : {
          name: "Refresh",
          status: progress.refresh,
          note: progress.refresh === "done" ? refreshNote(state) : null,
        },
    rogues: partyData(scene, viewed),
    phaseEnd: {
      status: progress.phaseEnd,
      note: progress.phaseEnd === "done" ? phaseEndNote(state) : null,
    },
    threat: {
      status: progress.threat,
      alarm: {
        level: state.alarm,
        thresholds: getScenario(state.scenario).alarmThresholds.map((t) => t.level),
      },
      enemies: threatSummary(state),
      steps: progress.threatSteps,
    },
  };
}

/** A step that is only a name and what it did: Refresh, the end of the player phase. */
function PlainStep({
  kind,
  name,
  step,
}: {
  kind: string;
  name: string;
  step: { status: StepStatus; note: string | null };
}) {
  return (
    <div
      className="r-step"
      data-kind={kind}
      data-step={step.status}
      aria-current={step.status === "now" ? "step" : undefined}
    >
      <span className="r-step-name">{name}</span>
      {step.note && <span className="r-step-note">{step.note}</span>}
    </div>
  );
}

/** The Alarm: its level, and a segment per level with the thresholds marked. */
function AlarmMeter({ alarm }: { alarm: AlarmData }) {
  const length = Math.max(20, alarm.level);
  return (
    <span className="r-meter" aria-hidden="true">
      {Array.from({ length }, (_, n) => n).map((i) => (
        <span
          key={i}
          className="r-seg"
          data-on={i < alarm.level}
          data-threshold={alarm.thresholds.includes(i + 1)}
        />
      ))}
    </span>
  );
}

export function RoundView({
  round,
  menu,
  touch = false,
  onSelect,
  onMenu,
  onLongPress,
}: {
  round: RoundData;
  /** A rogue's open menu, drawn under their step. */
  menu?: { rogue: RogueId; view: ReactNode } | null;
  /** A touch screen has no key for the game menu, so the round's number opens it. */
  touch?: boolean;
  onSelect?: (rogue: RogueId) => void;
  onMenu?: () => void;
  /** A long press on the round's number (touch): the debug menu. */
  onLongPress?: () => void;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { threat } = round;
  const number = (
    <>
      <span className="r-round-label">Round</span>
      <span className="r-round-n">{round.round}</span>
    </>
  );
  return (
    <section className="r-strip" aria-label={`Round ${round.round}`}>
      {touch ? (
        <button
          type="button"
          className="r-round"
          aria-label={`Round ${round.round}. Game menu`}
          onClick={() => onMenu?.()}
          onPointerDown={() => {
            if (onLongPress) timer.current = setTimeout(onLongPress, 800);
          }}
          onPointerUp={() => timer.current && clearTimeout(timer.current)}
          onPointerLeave={() => timer.current && clearTimeout(timer.current)}
        >
          {number}
          <span className="r-round-menu">
            <Glyph name="menu" />
          </span>
        </button>
      ) : (
        <div className="r-round">{number}</div>
      )}
      <div className="r-strip-steps">
        <PlainStep kind="refresh" name={round.refresh.name} step={round.refresh} />
        {round.rogues.map((m) => (
          <div key={m.id} className="r-step-slot">
            <FrameView m={m} {...(onSelect ? { onSelect } : {})} />
            {menu?.rogue === m.id && menu.view}
          </div>
        ))}
        <PlainStep kind="phaseEnd" name="Phase end" step={round.phaseEnd} />
      </div>
      <div className="r-strip-end">
        <div
          className="r-step"
          data-kind="threat"
          data-step={threat.status}
          aria-current={threat.status === "now" ? "step" : undefined}
        >
          <span className="r-threat-head">
            <span className="r-step-name">Alarm {threat.alarm.level}</span>
            <span className="r-step-note" data-motion={anchor.enemies}>
              {threat.enemies}
            </span>
          </span>
          <AlarmMeter alarm={threat.alarm} />
          <span className="r-threat-steps">
            {threat.steps.map((s) => (
              <span
                key={s.id}
                className="r-threat-step"
                data-step={s.status}
                data-motion={s.id === "encounters" ? anchor.encounters : undefined}
                aria-current={s.status === "now" ? "step" : undefined}
              >
                {s.label}
              </span>
            ))}
          </span>
        </div>
      </div>
    </section>
  );
}
