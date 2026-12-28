/**
 * What an option would do to a roll, in few words. Its odds, for a button of
 * the "now" box and for screen readers: its chance, the chance it changes from
 * and to, or, once the dice are down, how the roll would come out. Every
 * number is the engine's (`optionPreviews`); this only words them.
 */
import type { Option, OptionPreview, SuccessGains, TestStatus } from "@rogues/engine";
import { counted, percent } from "./describe.ts";

export interface Odds {
  /** A chance ("72%", "58–83%", "72% → 97%"), or how a roll already made would come out: it makes it, or it doesn't. */
  tone: "chance" | "success" | "failure";
  /** The figure, and what else it adds to a success: "72% → 83%, +1 lock". For an option that changes nothing, that it doesn't: "Still 97%". */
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
    ...(extraLocks > 0 ? [`+${counted(extraLocks, "lock")}`] : []),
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
  const gains = tests.map((t) => extras(t.gains)).find(Boolean);
  return {
    tone: "chance",
    text:
      now === null
        ? then
        : now === then && !gains
          ? `Still ${then}`
          : [now === then ? then : `${now} → ${then}`, gains].filter(Boolean).join(", "),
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
    text: less ? "Fails" : "Still fails",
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
export function costOf({ actionCost, eventAction }: Option): string {
  if (actionCost === undefined) return "";
  if (eventAction) return "1 event action";
  return actionCost === 0 ? "free" : counted(actionCost, "action");
}

/** The rolls an option leads to: its own, or one for each answer of what it asks first. Null when there are none, or an answer rolls nothing. */
export function testsOf(preview: OptionPreview | null): TestPreview[] | null {
  if (preview?.kind === "test") return [preview];
  if (preview?.kind !== "choice") return null;
  const tests = preview.answers.flatMap(({ preview: p }) => (p?.kind === "test" ? [p] : []));
  return tests.length > 0 && tests.length === preview.answers.length ? tests : null;
}
