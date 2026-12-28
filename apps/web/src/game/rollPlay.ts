/**
 * How a roll is told, from the press to its outcome, in milliseconds as
 * designed: the dice land and are seen by themselves; then what they come to
 * is said; then each thing the rogue adds goes onto the total, one after
 * another; and the outcome comes last. The motion layer plays it, and the
 * "now" box draws whichever moment it has got to.
 */

export const ROLL_MS = {
  /** One die's throw, from the hand to lying still, */
  throw: 1000,
  /** and how long after the first the second leaves. */
  second: 130,
  /** The dice alone, before any number about them. */
  see: 480,
  /** Their sum, before anything is added to it. */
  read: 330,
  /** The longest one bonus has to itself, */
  add: 340,
  /** and the longest all of them have together: with many, each goes quicker. */
  adds: 1500,
  /** From the last bonus to the outcome. */
  out: 260,
} as const;

/** When each thing about a roll is said, with this many bonuses added to the dice. */
export function rollTimes(bonuses: number) {
  const { see, read, add, adds, out } = ROLL_MS;
  const land = ROLL_MS.throw + ROLL_MS.second;
  const each = Math.min(add, adds / Math.max(1, bonuses));
  const summed = land + see;
  const added = Array.from({ length: bonuses }, (_, i) => summed + read + each * i);
  return { landed: land, summed, added, outcome: summed + read + each * bonuses + out };
}

/** What of a roll has been told. */
export interface RollMoment {
  /** The dice are in the air, or down. */
  thrown: boolean;
  landed: boolean;
  /** What the dice come to is said. */
  summed: boolean;
  /** How many of the bonuses are on the total. */
  added: number;
  /** The outcome is out. */
  settled: boolean;
}

/** A roll still to be made. */
export const UNROLLED: RollMoment = {
  thrown: false,
  landed: false,
  summed: false,
  added: 0,
  settled: false,
};

/** A roll with all of it told, as it rests. */
export function rolled(bonuses: number): RollMoment {
  return { thrown: true, landed: true, summed: true, added: bonuses, settled: true };
}

/** What has been told `ms` into a roll. */
export function rollAt(bonuses: number, ms: number): RollMoment {
  const times = rollTimes(bonuses);
  return {
    thrown: ms >= 0,
    landed: ms >= times.landed,
    summed: ms >= times.summed,
    added: times.added.filter((at) => ms >= at).length,
    settled: ms >= times.outcome,
  };
}
