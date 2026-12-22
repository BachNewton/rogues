/**
 * Option A, two rows: who is playing on top, where the round is under it. The
 * party keep today's frames, with the Alarm beside them; the phases have a row
 * of their own the width of the screen, each always saying what it did, is
 * doing or will do.
 */
import { anchor } from "../../game/motions.ts";
import { Glyph } from "../Glyph.tsx";
import { FrameView } from "../Party.tsx";
import { AlarmMeter } from "../Round.tsx";
import { phaseProps, RogueSlot, type StripProps } from "./parts.tsx";

export function OptionA({ strip, menu, onSelect }: StripProps) {
  const { alarm } = strip;
  return (
    <section className="r-strip" data-strip="a" aria-label="The party and the round">
      <div className="r-sa-party">
        {strip.party.map((m) => (
          <RogueSlot key={m.id} m={m} menu={menu}>
            <FrameView m={m} {...(onSelect ? { onSelect } : {})} />
          </RogueSlot>
        ))}
        <div className="r-step r-sa-alarm">
          <span className="r-sa-alarm-head">
            <span className="r-step-name">
              <Glyph name="alarm" />
              Alarm {alarm.level}
            </span>
            {alarm.next !== null && <span className="r-step-note">Next at {alarm.next}</span>}
          </span>
          <AlarmMeter alarm={alarm} />
        </div>
      </div>
      <ol className="r-sa-track">
        {strip.phases.map((p) => (
          <li key={p.id} className="r-sa-phase" {...phaseProps(p)}>
            <Glyph name={p.status === "done" ? "success" : p.glyph} />
            <span className="r-step-name">{p.name}</span>
            {p.note && (
              <span
                className="r-step-note"
                data-motion={p.id === "attack" ? anchor.enemies : undefined}
              >
                {p.note}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
