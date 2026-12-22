/**
 * A roll's bar: a scale of its total, filling from the left towards a mark at
 * what it needs. What the rogue brings is filled in from the start, a stretch
 * for each thing that adds to the roll; how far the dice can take it is shown
 * faintly beyond. The dice fill it on from there. Reaching the mark is a
 * success, and stopping short of it is a failure by the gap. The mark never
 * moves.
 */
import { anchor } from "../game/motions.ts";
import type { TestNumbersData } from "../game/roll.ts";

export function RollBar({
  numbers: { bar, target, dice },
  live = true,
}: {
  numbers: TestNumbersData;
  /** It's the roll being made, which moves; not one only being weighed. */
  live?: boolean;
}) {
  const { end, parts, reach, ghost } = bar;
  const at = (points: number) => (Math.min(points, end) / end) * 100;
  /** A stretch of the scale. */
  const stretch = (from: number, to: number) => ({
    left: `${at(from)}%`,
    width: `${at(to) - at(from)}%`,
  });
  const filled = parts.reduce((sum, p) => sum + p.amount, 0);
  const named = (name: string) => (live ? name : undefined);
  return (
    <div className="r-roll" data-rolled={dice !== null} data-motion={named(anchor.rollBar)}>
      <span className="r-roll-track" aria-hidden="true">
        <span
          className="r-roll-reach"
          data-motion={named(anchor.rollReach)}
          style={stretch(reach.from, reach.to)}
        />
        {filled > 0 && (
          <span
            className="r-roll-fill"
            data-motion={named(anchor.rollFill)}
            // Past the end of the scale it just fills the bar.
            style={{ width: `${(filled / end) * 100}%` }}
          >
            {parts.map((p, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: parts only ever join the end
                key={i}
                className="r-roll-part"
                data-kind={p.kind}
                data-motion={p.kind === "dice" ? named(anchor.rollDice) : undefined}
                style={{ flexGrow: p.amount }}
              >
                {p.label}
              </span>
            ))}
          </span>
        )}
        {ghost && (
          <span className="r-roll-ghost" style={stretch(filled, filled + ghost.amount)}>
            {ghost.label}
          </span>
        )}
      </span>
      <span className="r-roll-mark" aria-hidden="true" style={{ left: `${at(target)}%` }}>
        {target}
      </span>
    </div>
  );
}
