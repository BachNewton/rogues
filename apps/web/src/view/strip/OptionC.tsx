/**
 * Option C, a spotlight: the party at the left, small, and one phase at a time
 * at its full size, saying what is happening and what comes after it. The
 * other phases are tiles on either side of it: done to its left, still to come
 * to its right, each with how many things it will do. The Alarm runs along the
 * strip's foot, the width of the screen.
 */
import { anchor } from "../../game/motions.ts";
import { Glyph } from "../Glyph.tsx";
import { Marks, type PartyMember, VitalsView } from "../Party.tsx";
import { RogueName } from "../RogueBadge.tsx";
import { AlarmMeter } from "../Round.tsx";
import type { StripPhase } from "./data.ts";
import { phaseProps, RogueButton, RogueSlot, type StripProps, TurnMark } from "./parts.tsx";

function Chip({ m, menu, onSelect }: { m: PartyMember } & Omit<StripProps, "strip">) {
  const out = m.status !== "active";
  return (
    <RogueSlot m={m} menu={menu}>
      <RogueButton m={m} onSelect={onSelect}>
        <span className="r-sc-line">
          <RogueName who={m} />
          {!out && <Marks m={m} />}
          <TurnMark m={m} />
        </span>
        <span className="r-sc-line">
          {out ? m.status === "dead" ? "Dead" : "Escaped" : <VitalsView m={m} who={m.id} />}
        </span>
      </RogueButton>
    </RogueSlot>
  );
}

function Tile({ p }: { p: StripPhase }) {
  return (
    <div className="r-sc-tile" {...phaseProps(p)} role="img" aria-label={`${p.name}: ${p.note}`}>
      <span className="r-sc-tile-icon">
        <Glyph name={p.status === "done" ? "success" : p.glyph} />
        {p.count !== null && (
          <span
            className="r-sc-count"
            data-none={p.count === 0}
            data-motion={p.id === "attack" ? anchor.enemies : undefined}
          >
            {p.count}
          </span>
        )}
      </span>
      <span className="r-sc-tile-name">{p.id === "first" ? p.name.split(" ")[0] : p.name}</span>
    </div>
  );
}

function Spotlight({ p, next }: { p: StripPhase; next: StripPhase | null }) {
  // A step that has done something says how far it is; one with nothing to do says why.
  const said = p.id === "move" || p.id === "attack" ? (p.idle ? p.text : p.note) : null;
  return (
    <div className="r-sc-now" {...phaseProps(p)}>
      <span className="r-sc-now-icon">
        <Glyph name={p.glyph} />
      </span>
      <span className="r-sc-now-words">
        <span className="r-sc-now-title">{p.title}</span>
        <span className="r-sc-now-text">{said ?? (p.id === "encounters" ? p.note : p.text)}</span>
      </span>
      {next && (
        <span className="r-sc-next">
          <span className="r-sc-next-label">Next</span>
          <span>
            {next.name}: {next.note}
          </span>
        </span>
      )}
    </div>
  );
}

export function OptionC({ strip, menu, onSelect }: StripProps) {
  const { alarm, phases } = strip;
  const now = phases.findIndex((p) => p.status === "now");
  return (
    <section className="r-strip" data-strip="c" aria-label="The party and what is happening">
      <div className="r-sc-row">
        {strip.party.map((m) => (
          <Chip key={m.id} m={m} menu={menu} onSelect={onSelect} />
        ))}
        <div className="r-sc-phases">
          {phases.map((p, i) =>
            i === now ? (
              <Spotlight key={p.id} p={p} next={phases[i + 1] ?? null} />
            ) : (
              <Tile key={p.id} p={p} />
            ),
          )}
        </div>
      </div>
      <div className="r-sc-alarm">
        <span className="r-step-name">Alarm {alarm.level}</span>
        <AlarmMeter alarm={alarm} />
        {alarm.next !== null && <span className="r-step-note">Next at {alarm.next}</span>}
      </div>
    </section>
  );
}
