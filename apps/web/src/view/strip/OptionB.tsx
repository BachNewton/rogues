/**
 * Option B, one line: the whole round is a rail with a stop for each thing
 * that happens in it. A rogue's turn is a stop, drawn as their token with
 * their state under it; the game's own phases are the stops after them. The
 * line is filled as far as the round has come, and the stop it is at is lit.
 */
import type { StepStatus } from "@rogues/engine";
import type { ReactNode } from "react";
import { anchor } from "../../game/motions.ts";
import { Glyph } from "../Glyph.tsx";
import { Marks, type PartyMember, VitalsView } from "../Party.tsx";
import { RogueToken } from "../RogueBadge.tsx";
import type { StripData, StripPhase } from "./data.ts";
import { phaseProps, RogueButton, RogueSlot, type StripProps, TurnMark } from "./parts.tsx";

/** A stop's mark on the line. The line reaches it once its turn has come, and leaves it once it's done. */
function Node({ children }: { children: ReactNode }) {
  return <span className="r-sb-node">{children}</span>;
}

/** The Alarm's stop is its gauge: a ring filled to its level, with the thresholds marked on it. */
function AlarmRing({ alarm }: { alarm: StripData["alarm"] }) {
  const top = Math.max(20, alarm.level);
  const r = 15;
  const at = (level: number) => {
    const turn = (level / top) * 2 * Math.PI - Math.PI / 2;
    return { x: 18 + r * Math.cos(turn), y: 18 + r * Math.sin(turn) };
  };
  return (
    <span className="r-sb-ring">
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle className="r-sb-ring-off" cx="18" cy="18" r={r} pathLength={top} />
        <circle
          className="r-sb-ring-on"
          cx="18"
          cy="18"
          r={r}
          pathLength={top}
          strokeDasharray={`${alarm.level} ${top}`}
          transform="rotate(-90 18 18)"
        />
        {alarm.thresholds.map((t) => (
          <circle key={t} className="r-sb-ring-mark" cx={at(t).x} cy={at(t).y} r="3" />
        ))}
      </svg>
      <span className="r-sb-ring-n">{alarm.level}</span>
    </span>
  );
}

function RogueStop({ m, menu, onSelect }: { m: PartyMember } & Omit<StripProps, "strip">) {
  const out = m.status !== "active";
  return (
    <RogueSlot m={m} menu={menu}>
      <RogueButton m={m} onSelect={onSelect}>
        <Node>
          <RogueToken who={m} />
          {(m.turn === "done" || m.turn === "held") && <TurnMark m={m} />}
        </Node>
        <span className="r-sb-name">
          {m.name}
          {m.you && <span className="r-frame-you">You</span>}
          {!out && <Marks m={m} />}
          {m.turn !== "done" && m.turn !== "held" && <TurnMark m={m} />}
        </span>
        <span className="r-sb-note">
          {out ? m.status === "dead" ? "Dead" : "Escaped" : <VitalsView m={m} who={m.id} />}
        </span>
      </RogueButton>
    </RogueSlot>
  );
}

function PhaseStop({ p, alarm }: { p: StripPhase; alarm: StripData["alarm"] }) {
  return (
    <div className="r-sb-phase" {...phaseProps(p)}>
      <Node>{p.id === "alarm" ? <AlarmRing alarm={alarm} /> : <Glyph name={p.glyph} />}</Node>
      <span className="r-sb-name">{p.name}</span>
      {p.note && (
        <span className="r-sb-note" data-motion={p.id === "attack" ? anchor.enemies : undefined}>
          {p.note}
        </span>
      )}
    </div>
  );
}

export function OptionB({ strip, menu, onSelect }: StripProps) {
  const status = (id: string): StepStatus =>
    strip.phases.find((p) => p.id === id)?.status ?? "next";
  return (
    <section
      className="r-strip"
      data-strip="b"
      data-turns={status("turns")}
      aria-label="The round, with the party's turns in it"
    >
      {strip.phases.map((p) =>
        p.id === "turns" ? (
          strip.party.map((m) => <RogueStop key={m.id} m={m} menu={menu} onSelect={onSelect} />)
        ) : (
          <PhaseStop key={p.id} p={p} alarm={strip.alarm} />
        ),
      )}
    </section>
  );
}
