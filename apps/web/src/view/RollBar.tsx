/**
 * A roll's bar: a scale of its total, filling from the left towards a mark at
 * what it needs. What the rogue brings is filled in from the start, a stretch
 * for each thing that adds to the roll, with its number on it; the dice then
 * fill the bar on. Reaching the mark is a success, and stopping short of it is
 * a failure by the gap. The mark never moves.
 */
import { anchor } from "../game/motions.ts";
import { type PlacedPart, placeParts, type TestNumbersData } from "../game/roll.ts";

const percent = (fraction: number) => `${fraction * 100}%`;

export function RollBar({
  numbers: { bar, target },
  live = true,
}: {
  numbers: TestNumbersData;
  /** It's the roll being made, which moves; not one only being weighed. */
  live?: boolean;
}) {
  const placed = placeParts(bar, target);
  const filled = placed.filter((p) => !p.weighed);
  const ghost = placed.find((p) => p.weighed);
  const named = (name: string) => (live ? name : undefined);
  const label = (p: PlacedPart) => (
    <span className="r-roll-label" style={{ left: percent((p.x - p.from) / (p.to - p.from)) }}>
      {p.label}
    </span>
  );
  return (
    <div className="r-roll" data-motion={named(anchor.rollBar)}>
      <span className="r-roll-track" aria-hidden="true">
        {filled.length > 0 && (
          <span
            className="r-roll-fill"
            data-motion={named(anchor.rollFill)}
            style={{ width: percent(filled.at(-1)?.to ?? 0) }}
          >
            {filled.map((p) => (
              <span
                key={p.from}
                className="r-roll-part"
                data-kind={p.kind}
                data-motion={p.kind === "dice" ? named(anchor.rollDice) : undefined}
                style={{ width: percent((p.to - p.from) / (filled.at(-1)?.to ?? 1)) }}
              >
                {label(p)}
              </span>
            ))}
          </span>
        )}
        {ghost && (
          <span
            className="r-roll-ghost"
            style={{ left: percent(ghost.from), width: percent(ghost.to - ghost.from) }}
          >
            {label(ghost)}
          </span>
        )}
      </span>
      <span className="r-roll-mark" aria-hidden="true" style={{ left: percent(target / bar.end) }}>
        {target}
      </span>
    </div>
  );
}
