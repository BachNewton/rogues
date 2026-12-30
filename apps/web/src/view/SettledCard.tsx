/**
 * An objective as a card, for the moment it is achieved or lost: a sticker is
 * slapped on it, or it is ripped in two (`view/settledObjectives.ts`). A pure
 * view; its width is `--w`, set on what holds it.
 */
import { Glyph } from "./Glyph.tsx";
import { type ObjectiveData, ObjectiveGlyph } from "./Objectives.tsx";

export function SettledCard({ objective: o }: { objective: ObjectiveData }) {
  return (
    <span className="r-settled-card">
      <span className="r-settled-kind">Objective</span>
      <span className="r-settled-name">{o.name}</span>
      <span className="r-settled-glyph">
        <ObjectiveGlyph objective={o} />
      </span>
      <span className="r-settled-reward">
        {o.xp} XP
        {o.card && <small>{o.card}</small>}
      </span>
      {o.standing === "done" && (
        <span className="r-settled-sticker">
          <Glyph name="success" />
        </span>
      )}
    </span>
  );
}
