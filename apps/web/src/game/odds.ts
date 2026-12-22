/**
 * What an option would do to a roll, in the few words that fit on the option
 * itself: its chance, the chance it changes from and to, or, once the dice are
 * down, how the roll would come out. Every number is the engine's
 * (`optionPreviews`); this only words them.
 */
import type { Option, OptionPreview, SkillTest, TestStatus } from "@rogues/engine";
import { percent } from "./describe.ts";

export interface Odds {
  /** A chance ("72%", "58–83%", "72% → 97%"), or how a roll already made would come out: it makes it, or it doesn't. */
  tone: "chance" | "success" | "failure";
  text: string;
  /** For a roll that still fails, but for less: the damage it deals now and then, "2 → 1". */
  damage: string | null;
  /** The same in full, for a tooltip and screen readers: "Pick a lock: 8 vs 2d6+2, 72%". */
  label: string;
}

/** The dice and what they need, as a room's menu words it: "8 vs 2d6+2". */
function sum({ target, modifier }: TestStatus): string {
  return `${target} vs 2d6${modifier < 0 ? "−" : "+"}${Math.abs(modifier)}`;
}

type TestPreview = Extract<OptionPreview, { kind: "test" }>;

/** The least and the greatest of some chances, as one figure: "72%", or "58–83%". */
function range(chances: number[]): string {
  const least = percent(Math.min(...chances));
  const most = percent(Math.max(...chances));
  return least === most ? least : `${least.slice(0, -1)}–${most}`;
}

/** What a success of this roll does beyond the usual: ", +1 damage", ", +1 lock". */
function extras({ bonusDamage, extraLocks }: SkillTest): string {
  const damage = bonusDamage > 0 ? `, +${bonusDamage} damage` : "";
  return `${damage}${extraLocks > 0 ? `, +${extraLocks} lock${extraLocks === 1 ? "" : "s"}` : ""}`;
}

function chanceOdds(tests: TestPreview[]): Odds | null {
  const [first] = tests;
  if (!first) return null;
  const then = range(tests.map((t) => t.chosen.chance));
  const now = first.now && percent(first.now.chance);
  const sums = [
    ...new Set(tests.map((t) => `${sum(t.chosen)}, ${percent(t.chosen.chance)}${extras(t.test)}`)),
  ];
  return {
    tone: "chance",
    text: now ? `${now} → ${then}` : then,
    damage: null,
    label: `${first.test.label}: ${sums.join(" or ")}${now ? ` (now ${now})` : ""}`,
  };
}

function outcomeOdds({ now, chosen }: Extract<OptionPreview, { kind: "outcome" }>): Odds | null {
  const { result, target } = chosen.status;
  if (!result) return null;
  // It changes nothing: passing.
  if (result.total === now.status.result?.total && result.success === now.status.result.success) {
    return null;
  }
  const total = `${result.total} vs ${target}`;
  if (result.success) {
    return { tone: "success", text: "Succeeds", damage: null, label: `Would succeed: ${total}` };
  }
  const less = chosen.damage !== now.damage;
  return {
    tone: "failure",
    // Double 1s fail whatever they add up to.
    text: result.margin < 0 ? `${-result.margin} short` : "Fails",
    damage: less ? `${now.damage} → ${chosen.damage}` : null,
    label: `Would still fail: ${total}${less ? `, for ${chosen.damage} damage, not ${now.damage}` : ""}`,
  };
}

/**
 * An option's odds; null when there are none to show. An option that asks a
 * choice first shows the spread of its answers, unless one of them rolls
 * nothing: then only the answers can say.
 */
export function oddsOf(preview: OptionPreview | null): Odds | null {
  switch (preview?.kind) {
    case "test":
      return chanceOdds([preview]);
    case "outcome":
      return outcomeOdds(preview);
    case "choice": {
      const tests = preview.answers.flatMap(({ preview: p }) => (p?.kind === "test" ? [p] : []));
      return tests.length === preview.answers.length ? chanceOdds(tests) : null;
    }
    default:
      return null;
  }
}

/** What an option costs: "1 action", "free"; "" for one that costs nothing to speak of. */
function costOf({ actionCost }: Option): string {
  if (actionCost === undefined) return "";
  return actionCost === 0 ? "free" : `${actionCost} action${actionCost === 1 ? "" : "s"}`;
}

/** An option's side in a menu: its odds, with the dice where it leads to one roll, or what it costs. */
export function optionSide(option: Option, preview: OptionPreview | null): string {
  const odds = oddsOf(preview);
  if (!odds) return costOf(option);
  const roll =
    preview?.kind === "test"
      ? `${sum(preview.chosen)} · ${percent(preview.chosen.chance)}`
      : odds.text;
  // A move isn't what is rolled for: it costs what it costs, and then the room asks for a roll.
  return option.kind === "move" ? `${costOf(option)}, then ${roll}` : roll;
}
