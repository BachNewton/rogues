/**
 * A roll, in the order it is told: the dice, then what they come to, then each
 * thing the rogue adds going onto the total, against what it needs, and how it
 * came out. Before the dice there is no bar, only what will be added, what it
 * needs and, quietly, the chance.
 *
 * A pure view of one moment of it (`RollMoment`): the motion layer says which.
 * Every number is the engine's.
 */
import type { CSSProperties } from "react";
import { percent } from "../game/describe.ts";
import { anchor } from "../game/motions.ts";
import {
  scaleEnd,
  type TestNumbersData,
  termName,
  totalSoFar,
  type Weighed,
} from "../game/roll.ts";
import type { RollMoment } from "../game/rollPlay.ts";
import { Dice } from "./Dice.tsx";

const plus = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** What the total is made of, against the mark at what it needs: the dice first, then each thing added. */
function Track({ numbers, at }: { numbers: TestNumbersData; at: RollMoment }) {
  const { target, terms, dice } = numbers;
  const end = scaleEnd(numbers);
  const width = (points: number) => ({ width: `${(Math.max(0, points) / end) * 100}%` });
  return (
    <span className="r-roll-track" data-on={at.summed} aria-hidden="true">
      {dice && at.summed && (
        <span data-kind="dice" data-motion={anchor.rollPart(0)} style={width(dice[0] + dice[1])} />
      )}
      {terms.slice(0, at.summed ? at.added : 0).map((t, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: terms keep their order
          key={i}
          data-kind="mine"
          data-motion={anchor.rollPart(i + 1)}
          style={width(t.value)}
        />
      ))}
      <i style={{ left: `${(target / end) * 100}%` }} />
    </span>
  );
}

/** How it came out. */
function Outcome({ success }: { success: boolean }) {
  return (
    <span
      className="r-roll-outcome"
      data-success={success}
      data-motion={anchor.outcome}
      role="status"
    >
      {success ? "Success" : "Failure"}
    </span>
  );
}

function WeighedTerm({ weighed }: { weighed: Weighed }) {
  return (
    <div className="r-roll-term" data-weighed="true">
      <span>{weighed.label}</span>
      {weighed.value !== 0 && <b>{plus(weighed.value)}</b>}
    </div>
  );
}

/** The most room a term has, and what they all share, in pixels: with many, each has less, so the box never grows. */
const LINE = { most: 23, all: 118, beside: 88 };

export function RollView({
  numbers,
  at,
  held,
  crowded,
}: {
  numbers: TestNumbersData;
  at: RollMoment;
  /** Whether a card that adds to it could still go back to the hand. */
  held: (uid: number) => boolean;
  /** Something is listed under it, which needs some of the room. */
  crowded: boolean;
}) {
  const { dice, terms, target, weighed, success } = numbers;
  const total = totalSoFar(numbers, at.added);
  const lines = terms.length + (weighed ? 1 : 0);
  const line = Math.min(LINE.most, (crowded ? LINE.beside : LINE.all) / Math.max(1, lines));
  // Double 1s fail, whatever they add up to.
  const made = at.summed && total >= target && !(success === false && at.settled);
  return (
    <div className="r-rolling" style={{ "--line": `${line}px` } as CSSProperties}>
      <div className="r-roll-top">
        <Dice dice={dice} thrown={at.thrown} />
        {dice && at.summed && (
          <b className="r-roll-sum" data-motion={anchor.rollSum}>
            {dice[0] + dice[1]}
          </b>
        )}
      </div>
      {terms.map((t, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: terms keep their order
          key={i}
          className="r-roll-term"
          data-waiting={dice !== null && i >= at.added}
          data-held={t.card !== undefined && held(t.card)}
          data-motion={t.card === undefined ? undefined : anchor.term(t.card)}
        >
          <span>{termName(t)}</span>
          <b data-motion={anchor.rollTerm(i)}>{plus(t.value)}</b>
        </div>
      ))}
      {weighed && <WeighedTerm weighed={weighed} />}
      <Track numbers={numbers} at={at} />
      <div className="r-roll-total" data-made={made} data-weighed={weighed !== null}>
        <span className="r-roll-need">
          Need <b>{target}</b>
        </span>
        {success !== null && at.settled && <Outcome success={success} />}
        {dice ? (
          at.summed && (
            <b className="r-roll-now" data-motion={anchor.rollTotal}>
              {total}
            </b>
          )
        ) : (
          <em>{weighed?.text ?? percent(numbers.chance)}</em>
        )}
      </div>
    </div>
  );
}
