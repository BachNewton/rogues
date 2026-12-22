/**
 * What an option would do to a roll, in the few words that fit on the option
 * itself: its chance, the chance it changes from and to, or, once the dice are
 * down, how the roll would come out. Every number is the engine's
 * (`optionPreviews`); this only words them.
 */
import type { Option, OptionPreview, SuccessGains, TestStatus } from "@rogues/engine";
import { percent } from "./describe.ts";

export interface Odds {
  /** A chance ("72%", "58–83%", "72% → 97%"), or how a roll already made would come out: it makes it, or it doesn't. */
  tone: "chance" | "success" | "failure";
  /** The figure. For an option that leaves the chance as it is, that it does, or what it adds instead: "Still 97%", "97%, +1 lock". */
  text: string;
  /** For a roll that still fails, but for less: the damage it deals now and then, "2 → 1". */
  damage: string | null;
  /** The dice and what they need, for a menu's row: "2d6 + 2 against 8"; "" once they are down. */
  roll: string;
  /** All of it in one line, for screen readers: "Pick a lock: 2d6 + 2 against 8, 72%". */
  label: string;
}

/** The dice and what they need: "2d6 + 2 against 8". */
function against({ target, modifier }: TestStatus): string {
  const added = modifier === 0 ? "" : ` ${modifier < 0 ? "−" : "+"} ${Math.abs(modifier)}`;
  return `2d6${added} against ${target}`;
}

/** The rolls an option can lead to, each once: "2d6 + 2 against 8", "2d6 + 1 or + 2 against 9". */
function rolls(tests: TestPreview[]): string {
  const each = [...new Set(tests.map((t) => against(t.chosen)))];
  const targets = new Set(tests.map((t) => t.chosen.target));
  const [target] = targets;
  if (each.length < 2 || targets.size > 1 || tests.some((t) => t.chosen.modifier <= 0)) {
    return each.join(" or ");
  }
  const added = [...new Set(tests.map((t) => `+ ${t.chosen.modifier}`))];
  return `2d6 ${added.join(" or ")} against ${target}`;
}

type TestPreview = Extract<OptionPreview, { kind: "test" }>;

/** The least and the greatest of some chances, as one figure: "72%", or "58–83%". */
function range(chances: number[]): string {
  const least = percent(Math.min(...chances));
  const most = percent(Math.max(...chances));
  return least === most ? least : `${least.slice(0, -1)}–${most}`;
}

/** What a success does beyond the usual: "+1 damage", "+1 lock"; "" for nothing. */
function extras({ bonusDamage, extraLocks }: SuccessGains): string {
  return [
    ...(bonusDamage > 0 ? [`+${bonusDamage} damage`] : []),
    ...(extraLocks > 0 ? [`+${extraLocks} lock${extraLocks === 1 ? "" : "s"}`] : []),
  ].join(", ");
}

function chanceOdds(tests: TestPreview[]): Odds | null {
  const [first] = tests;
  if (!first) return null;
  const then = range(tests.map((t) => t.chosen.chance));
  const now = first.now && percent(first.now.chance);
  const each = tests.map((t) =>
    [against(t.chosen), percent(t.chosen.chance), extras(t.test)].filter(Boolean).join(", "),
  );
  const instead = tests.map((t) => extras(t.gains)).find(Boolean);
  return {
    tone: "chance",
    text:
      now === null
        ? then
        : now !== then
          ? `${now} → ${then}`
          : instead
            ? `${then}, ${instead}`
            : `Still ${then}`,
    damage: null,
    roll: rolls(tests),
    label: `${first.test.label}: ${[...new Set(each)].join(" or ")}${now ? ` (now ${now})` : ""}`,
  };
}

function outcomeOdds({ now, chosen }: Extract<OptionPreview, { kind: "outcome" }>): Odds | null {
  const { result, target } = chosen.status;
  if (!result) return null;
  // It changes nothing: passing.
  if (result.total === now.status.result?.total && result.success === now.status.result.success) {
    return null;
  }
  const total = `${result.total} against ${target}`;
  if (result.success) {
    return {
      tone: "success",
      text: "Succeeds",
      damage: null,
      roll: "",
      label: `Would succeed: ${total}`,
    };
  }
  const less = chosen.damage !== now.damage;
  return {
    tone: "failure",
    // Double 1s fail whatever they add up to, so adding to them does nothing.
    text: result.margin < 0 ? `${-result.margin} short` : less ? "Fails" : "Still fails",
    damage: less ? `${now.damage} → ${chosen.damage}` : null,
    roll: "",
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

/** An option's side in a menu's row: in quiet words what it costs or rolls, then its odds, as the mark they have everywhere. */
export interface OptionSide {
  /** "1 action", "2d6 + 2 against 8", "1 action, then 2d6 + 1 against 8"; "" for nothing. */
  text: string;
  odds: Odds | null;
}

export function optionSide(option: Option, preview: OptionPreview | null): OptionSide {
  const odds = oddsOf(preview);
  if (!odds) return { text: costOf(option), odds: null };
  // A move isn't what is rolled for: it costs what it costs, and then the room asks for a roll.
  return {
    text: option.kind === "move" ? `${costOf(option)}, then ${odds.roll}` : odds.roll,
    odds,
  };
}
