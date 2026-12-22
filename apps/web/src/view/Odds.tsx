/**
 * An option's odds on its button in the "now" box (`game/odds.ts`): a die and
 * a chance, or a tick or a cross and how a roll already made would come out.
 * Odds are only ever shown in that box, so nothing outside it has this mark.
 */
import type { Odds } from "../game/odds.ts";
import { Glyph } from "./Glyph.tsx";

const GLYPHS = { chance: "test", success: "success", failure: "failure" } as const;

export function OddsMark({ odds }: { odds: Odds | null }) {
  if (!odds) return null;
  return (
    <span className="r-odds-mark" data-tone={odds.tone} role="img" aria-label={odds.label}>
      <Glyph name={GLYPHS[odds.tone]} />
      <span>{odds.text}</span>
      {odds.damage && (
        <span className="r-odds-damage">
          <Glyph name="damage" />
          {odds.damage}
        </span>
      )}
    </span>
  );
}
