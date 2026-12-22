/**
 * What an option would do to a roll, in few words. Its odds, for a button of
 * the "now" box and for screen readers: its chance, the chance it changes from
 * and to, or, once the dice are down, how the roll would come out. And for a
 * menu's row, only what is rolled: the dice and what is added to them. Every
 * number is the engine's (`optionPreviews`); this only words them.
 */
import type { Option, OptionPreview, SuccessGains, TestStatus, TestTerm } from "@rogues/engine";
import { percent } from "./describe.ts";

export interface Odds {
  /** A chance ("72%", "58–83%", "72% → 97%"), or how a roll already made would come out: it makes it, or it doesn't. */
  tone: "chance" | "success" | "failure";
  /** The figure. For an option that leaves the chance as it is, that it does, or what it adds instead: "Still 97%", "97%, +1 lock". */
  text: string;
  /** For a roll that still fails, but for less: the damage it deals now and then, "2 → 1". */
  damage: string | null;
  /** All of it in one line, for screen readers: "Pick a lock: 2d6 + 2 against 8, 72%". */
  label: string;
}

/** The dice and what they need: "2d6 + 2 against 8". */
function against({ target, modifier }: TestStatus): string {
  const added = modifier === 0 ? "" : ` ${modifier < 0 ? "−" : "+"} ${Math.abs(modifier)}`;
  return `2d6${added} against ${target}`;
}

export type TestPreview = Extract<OptionPreview, { kind: "test" }>;

/** The least and the greatest of some chances, as one figure: "72%", or "58–83%". */
export function range(chances: number[]): string {
  const least = percent(Math.min(...chances));
  const most = percent(Math.max(...chances));
  return least === most ? least : `${least.slice(0, -1)}–${most}`;
}

/** What a success does beyond the usual: "+1 damage", "+1 lock"; "" for nothing. */
export function extras({ bonusDamage, extraLocks }: SuccessGains): string {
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
      label: `Would succeed: ${total}`,
    };
  }
  const less = chosen.damage !== now.damage;
  return {
    tone: "failure",
    // Double 1s fail whatever they add up to, so adding to them does nothing.
    text: result.margin < 0 ? `${-result.margin} short` : less ? "Fails" : "Still fails",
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
    case "choice":
      return chanceOdds(testsOf(preview) ?? []);
    default:
      return null;
  }
}

/** What an option costs: "1 action", "1 event action" for one kept for events, "free"; "" for one that costs nothing to speak of. */
function costOf({ actionCost, eventAction }: Option): string {
  if (actionCost === undefined) return "";
  if (eventAction) return "1 event action";
  return actionCost === 0 ? "free" : `${actionCost} action${actionCost === 1 ? "" : "s"}`;
}

/**
 * What a roll adds to its dice, by name: its stat, then everything else as one
 * number, since that is an item's or the round's. "Dexterity + 2".
 */
function adds(terms: readonly TestTerm[]): { stats: string; bonus: number } {
  const stats = terms.filter((t) => t.kind === "stat").map((t) => t.label);
  const bonus = terms.reduce((sum, t) => (t.kind === "stat" ? sum : sum + t.value), 0);
  return { stats: stats.join(" + "), bonus };
}

/**
 * What an option rolls: "2d6 + Dexterity", "2d6 + Dexterity + 2" with an
 * item's bonus, "2d6 + Will or Might" when it asks which. Null for one that
 * rolls nothing, or that asks something an answer of which rolls nothing.
 */
export function rollOf(preview: OptionPreview | null): string | null {
  const tests = testsOf(preview);
  if (!tests) return null;
  // Which stats go with each bonus: answers that differ only in the stat share it.
  const byBonus = new Map<number, Set<string>>();
  for (const { chosen } of tests) {
    const { stats, bonus } = adds(chosen.terms);
    byBonus.set(bonus, (byBonus.get(bonus) ?? new Set()).add(stats));
  }
  const ways = [...byBonus].map(([bonus, stats]) => {
    const sign = bonus < 0 ? ` − ${-bonus}` : bonus > 0 ? ` + ${bonus}` : "";
    return `${[...stats].join(" or ")}${sign}`;
  });
  return `2d6 + ${ways.join(" or ")}`;
}

/** The rolls an option leads to: its own, or one for each answer of what it asks first. Null when there are none, or an answer rolls nothing. */
export function testsOf(preview: OptionPreview | null): TestPreview[] | null {
  if (preview?.kind === "test") return [preview];
  if (preview?.kind !== "choice") return null;
  const tests = preview.answers.flatMap(({ preview: p }) => (p?.kind === "test" ? [p] : []));
  return tests.length > 0 && tests.length === preview.answers.length ? tests : null;
}

/** An option's side in a menu's row, in quiet words: what it costs, then what it rolls. "1 action · 2d6 + Dexterity"; "" for nothing. */
export function optionSide(option: Option, preview: OptionPreview | null): string {
  const cost = costOf(option);
  const roll = rollOf(preview);
  if (!roll || !cost) return roll ?? cost;
  // A move isn't what is rolled for: it costs what it costs, and then the room asks for a roll.
  return option.kind === "move" ? `${cost}, then ${roll}` : `${cost} · ${roll}`;
}
