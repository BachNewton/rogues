/**
 * The round, across the top of the screen, in two rows. On top, where the
 * round is: its phases, joined into one track the width of the screen, left to
 * right in the order they happen. The phase happening now is solid, and one
 * with something to count has the number beside its name; the rest is on its
 * details card. Under them, who is
 * playing: every rogue's frame (`Party.tsx`), in seat order, and the Alarm at
 * the right, each a box of its own with the map clear between them.
 *
 * A pure view: it draws only its props, which `roundData` derives from a
 * scene. The order of play and where it stands come from the engine
 * (`roundProgress`, `roundOutlook`, `turnState`), by way of `roundPhases`.
 * The frames keep their seats, whatever order the rogues act in.
 */
import { getScenario, type RogueId, type RoundPhase } from "@rogues/engine";
import type { ReactNode } from "react";
import { anchor } from "../game/motions.ts";
import { type PhaseData, roundPhases } from "../game/round.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { useHold } from "./hold.ts";
import { HoldBar } from "./kit.tsx";
import { FrameView, type PartyMember, partyData } from "./Party.tsx";
import type { Scene } from "./scene.ts";

export interface AlarmData {
  level: number;
  /** The levels that set something off. */
  thresholds: number[];
  /** The next of them; null once it has passed them all. */
  next: number | null;
}

export interface RoundData {
  /** Every rogue, in seat order. */
  party: PartyMember[];
  alarm: AlarmData;
  phases: PhaseData[];
}

/** `viewed`: the rogue on screen, whose frame is ringed. */
export function roundData(scene: Scene, viewed: RogueId | null): RoundData {
  const { state } = scene;
  const thresholds = getScenario(state.scenario).alarmThresholds.map((t) => t.level);
  return {
    party: partyData(scene, viewed),
    alarm: {
      level: state.alarm,
      thresholds,
      next: thresholds.find((level) => level > state.alarm) ?? null,
    },
    phases: roundPhases(state),
  };
}

export const PHASE_GLYPHS: Record<RoundPhase, GlyphName> = {
  openingHands: "swap",
  refresh: "round",
  turns: "player",
  phaseEnd: "threat",
  move: "move",
  attack: "attack",
  alarm: "alarm",
  threats: "threat",
};

/** The Alarm: its level, the next one that sets something off, and a segment per level with those marked. */
function AlarmView({ alarm }: { alarm: AlarmData }) {
  const length = Math.max(alarm.thresholds.at(-1) ?? 0, alarm.level);
  return (
    <div className="r-step r-alarm" data-motion={anchor.alarm}>
      <span className="r-alarm-head">
        <span className="r-step-name r-alarm-name">
          <Glyph name="alarm" />
          Alarm {alarm.level}
        </span>
        {alarm.next !== null && (
          <span className="r-step-note">Next escalation at {alarm.next}</span>
        )}
      </span>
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
    </div>
  );
}

function PhaseView({ phase }: { phase: PhaseData }) {
  return (
    <li
      className="r-phase"
      data-phase={phase.id}
      data-step={phase.status}
      data-motion={anchor.phase(phase.id)}
      data-details={detailsKey.phase(phase.id)}
      aria-current={phase.status === "now" ? "step" : undefined}
    >
      <Glyph name={phase.status === "done" ? "success" : PHASE_GLYPHS[phase.id]} />
      <span className="r-step-name">{phase.name}</span>
      {phase.count && (
        <span
          className="r-step-note"
          data-motion={phase.id === "attack" ? anchor.enemies : undefined}
        >
          {phase.count}
        </span>
      )}
    </li>
  );
}

/** The game menu's button, for a touch screen, which has no key for it. A long press opens the debug menu. */
function TouchMenu({ onMenu, onLongPress }: { onMenu?: () => void; onLongPress?: () => void }) {
  const hold = useHold(onMenu, onLongPress);
  return (
    <button
      type="button"
      className="r-strip-menu r-holdable"
      aria-label="Game menu"
      {...hold.pointer}
    >
      <HoldBar filling={hold.filling} />
      <Glyph name="menu" />
    </button>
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
  /** A rogue's open menu, drawn under their frame. */
  menu?: { rogue: RogueId; view: ReactNode } | null;
  /** On a touch screen the strip has the game menu's button. */
  touch?: boolean;
  onSelect?: (rogue: RogueId) => void;
  onMenu?: () => void;
  onLongPress?: () => void;
}) {
  return (
    <section className="r-strip" aria-label="The party and the round">
      <ol className="r-phases" data-motion={anchor.phases}>
        {round.phases.map((phase) => (
          <PhaseView key={phase.id} phase={phase} />
        ))}
      </ol>
      <div className="r-party">
        {touch && (
          <TouchMenu {...(onMenu ? { onMenu } : {})} {...(onLongPress ? { onLongPress } : {})} />
        )}
        {round.party.map((m) => (
          <div key={m.id} className="r-step-slot">
            <FrameView m={m} {...(onSelect ? { onSelect } : {})} />
            {menu?.rogue === m.id && menu.view}
          </div>
        ))}
        <AlarmView alarm={round.alarm} />
      </div>
    </section>
  );
}
