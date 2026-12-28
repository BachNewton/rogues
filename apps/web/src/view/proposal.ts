/**
 * What the "now" box shows while someone weighs an option: the roll it would
 * start, or what it would do to the roll that waits, before anyone commits to
 * it. The player's own pointing (`ui/weighing.ts`) and a partner's
 * (`net/attention.ts`) go through here alike, so the box has one way of saying
 * that something is being considered. This is the only place outside the
 * box's own buttons where odds are shown.
 */
import {
  getCardDef,
  type Option,
  type OptionPreview,
  priceNote,
  type SkillTest,
  type TestStatus,
  type TestTerm,
  zoneOf,
} from "@rogues/engine";
import { location, percent, rogueById, shownSide } from "../game/describe.ts";
import { extras, oddsOf, range, type TestPreview, testsOf } from "../game/odds.ts";
import { rollNumbers, type TestNumbersData, withWeighed } from "../game/roll.ts";
import { aimedTarget } from "../ui/acting.ts";
import { itemMarks } from "./Card.tsx";
import type { NowData, StagePiece } from "./Now.tsx";
import { type RogueBadge, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";
import { tableRogues } from "./Table.tsx";

/** One roll a proposal shows; several when the option asks something first and its answers roll differently. */
export interface ProposedRoll {
  /** What heads it: "Need 8", or "Will: need 9" among several. Null when the box's title says it. */
  head: string | null;
  numbers: TestNumbersData;
}

/** The most rolls a proposal shows, each with its bar; past this it says how many more there are. */
const MOST_ROLLS = 3;

type Outcome = Extract<OptionPreview, { kind: "outcome" }>;

/** The option being weighed, and by which partner; `who` null for this player. */
function considered(scene: Scene): { option: Option; who: RogueBadge | null } | null {
  const { state, step, weighing, attention, others } = scene;
  if (step) return null;
  if (weighing) return { option: weighing, who: null };
  for (const id of attention ? tableRogues(scene) : []) {
    const chosen = attention?.[id]?.on.option;
    const option = others.find((o) => o.id === chosen && o.player === id);
    if (option) return { option, who: rogueBadge(rogueById(state, id)) };
  }
  return null;
}

/** The name of the card an option plays from a partner's hand, which shows only its back; null for any other. */
function hiddenCard({ state }: Scene, option: Option, who: RogueBadge | null): string | null {
  if (!who || option.card === undefined || zoneOf(state, option.card).kind !== "hand") return null;
  return getCardDef(state.cards[option.card]?.defId ?? "").name;
}

/** What the roll would come out as, for a roll already made, if every answer comes to the same. */
function outcomeOf(preview: OptionPreview): Outcome | null {
  if (preview.kind === "outcome") return preview;
  if (preview.kind !== "choice") return null;
  const all = preview.answers.map((a) => (a.preview?.kind === "outcome" ? a.preview : null));
  const [first] = all;
  const same = all.every(
    (o) =>
      o?.chosen.status.total === first?.chosen.status.total &&
      o?.chosen.damage === first?.chosen.damage,
  );
  return first && same ? first : null;
}

/**
 * What an option adds to a roll, by name: "Skillful", or "Falo's ability", also
 * while that asks which card to discard. A card in a partner's hand has no name.
 */
function addedBy(
  scene: Scene,
  option: Option,
  who: RogueBadge | null,
  now: TestStatus,
  chosen: TestStatus,
): string {
  const boosts = (status: TestStatus) => status.terms.filter((t) => t.kind === "boost");
  const gained = boosts(chosen)[boosts(now).length];
  if (gained && gained.card === undefined) return gained.label;
  if (hiddenCard(scene, option, who) !== null) return "a card in hand";
  if (gained) return gained.label;
  const defId = option.card === undefined ? undefined : scene.state.cards[option.card]?.defId;
  return defId ? getCardDef(defId).name : option.label;
}

/** A roll that waits, with what these would add to it: one boost, or each answer to what it asks first. */
function boosted(
  now: TestNumbersData,
  tests: readonly TestPreview[],
  name: (now: TestStatus, chosen: TestStatus) => string,
): TestNumbersData {
  const [first] = tests;
  if (!first?.now) return now;
  const was = percent(first.now.chance);
  const then = range(tests.map((t) => t.chosen.chance));
  const more = Math.min(...tests.map((t) => t.chosen.modifier - (t.now?.modifier ?? 0)));
  const instead = tests.map((t) => extras(t.gains)).find(Boolean);
  const added = name(first.now, first.chosen);
  const chance = then === was ? `Still ${was} with ${added}` : `${was} now, ${then} with ${added}`;
  return withWeighed(now, more, instead ? `${chance}, ${instead}` : chance);
}

/** A roll already made, with what this would make of it; null when it would change nothing. */
function rescued(
  now: TestNumbersData,
  { now: was, chosen }: Outcome,
  name: (now: TestStatus, chosen: TestStatus) => string,
): TestNumbersData | null {
  const { result } = chosen.status;
  const less = chosen.damage !== was.damage;
  const more = chosen.status.total - was.status.total;
  if (!result || (more === 0 && !less && result.success === was.status.result?.success))
    return null;
  const damage = less ? `: ${chosen.damage} damage, not ${was.damage}` : "";
  const words = result.success
    ? `Would succeed with ${name(was.status, chosen.status)}`
    : result.margin < 0
      ? `Would still be ${-result.margin} short${damage}`
      : `Would still fail${damage}`;
  return withWeighed(now, more, words);
}

/** What a proposed roll is about, on the box's stage: the card that would be used, the enemy, or the room. */
function stageOf(scene: Scene, option: Option, test: SkillTest, otherwise: StagePiece): StagePiece {
  const { state } = scene;
  const card =
    option.card ?? option.enemy ?? (test.source?.kind === "card" ? test.source.card : null);
  const defId = card === null ? undefined : state.cards[card]?.defId;
  // No uid: the card itself is still where it was, and is what moves if it's played.
  if (card !== null && defId) return { kind: "card", defId, item: itemMarks(scene, card) };
  const cell = option.cell ?? test.cell;
  if (!cell) return otherwise;
  const { name, type } = shownSide(location(state, cell));
  return { kind: "location", name, type };
}

/** The rolls of some previews, those that come to the same under one head. */
function rollsOf(
  previews: readonly { label: string | null; test: TestPreview }[],
  veil: (terms: TestTerm[]) => TestTerm[],
  name: (now: TestStatus, chosen: TestStatus) => string,
): { labels: string[]; numbers: TestNumbersData }[] {
  const rolls = new Map<string, { labels: string[]; numbers: TestNumbersData }>();
  for (const { label, test } of previews) {
    const { chosen, now } = test;
    const standing = now ?? chosen;
    const plain = rollNumbers(test.test.id, { ...standing, terms: veil(standing.terms) });
    const numbers = boosted(plain, [test], name);
    const key = `${numbers.target} ${numbers.sum} ${numbers.words}`;
    const same = rolls.get(key);
    if (same) same.labels.push(...(label === null ? [] : [label]));
    else rolls.set(key, { labels: label === null ? [] : [label], numbers });
  }
  return [...rolls.values()];
}

/** What an option would roll; only for the answer it is held over, when that is where its card would go. */
function previewOf(
  scene: Scene,
  { option, who }: { option: Option; who: RogueBadge | null },
): OptionPreview | null {
  const preview = scene.previews(option);
  const answer = who ? null : aimedTarget(scene.ui.taken)?.answer;
  if (!answer || preview?.kind !== "choice") return preview;
  return preview.answers.find((a) => a.option.id === answer.id)?.preview ?? null;
}

/** The box with what is being weighed shown in it, if that rolls or changes a roll; the box as it is otherwise. */
export function withProposal(scene: Scene, now: NowData): NowData {
  const on = considered(scene);
  const preview = on && previewOf(scene, on);
  if (!on || !preview) return now;
  const { option, who } = on;
  const spoken = who ? null : (oddsOf(preview)?.label ?? null);
  const tests = testsOf(preview);
  const name = (was: TestStatus, chosen: TestStatus) => addedBy(scene, option, who, was, chosen);

  // The roll on screen stays, with what this would make of it on its bar.
  if (now.test && now.showing !== "rest") {
    if (tests?.every((t) => t.now)) return { ...now, test: boosted(now.test, tests, name), spoken };
    const outcome = outcomeOf(preview);
    const test = outcome && rescued(now.test, outcome, name);
    if (test) return { ...now, test, spoken };
  }

  const hidden = hiddenCard(scene, option, who);
  const veil = (terms: TestTerm[]) =>
    terms.map((t) => (hidden !== null && t.label === hidden ? { ...t, label: "their card" } : t));
  const lead = who ? `${who.name} is considering` : "You're considering";
  const asking = scene.state.pending?.kind === "choice";
  const empty = { summary: null, test: null, boosts: [], effects: [], why: null, hint: null };

  // A choice asked after a roll, whose answers change it.
  const outcome = outcomeOf(preview);
  if (outcome) {
    const numbers = rescued(rollNumbers(outcome.test.id, outcome.now.status), outcome, name);
    if (!numbers) return now;
    const roll = { head: `Need ${numbers.target}`, numbers };
    const kicker = [lead, hidden === null ? option.label : "A card in hand"];
    return { ...now, ...empty, kicker, proposal: { rolls: [roll], more: 0, stakes: null }, spoken };
  }

  const [first] = tests ?? [];
  if (!tests || !first) return now;
  const labels = preview.kind === "choice" ? preview.answers.map((a) => a.option.label) : [null];
  const rolls = rollsOf(
    tests.map((test, i) => ({ label: labels[i] ?? null, test })),
    veil,
    name,
  );
  const alone = rolls.length === 1 ? rolls[0] : null;
  const proposal = {
    rolls: rolls.slice(0, MOST_ROLLS).map(({ labels: of, numbers }): ProposedRoll => {
      const need = `need ${numbers.target}`;
      return {
        head: alone ? (asking ? `Need ${numbers.target}` : null) : `${of.join(", ")}: ${need}`,
        numbers,
      };
    }),
    more: Math.max(0, rolls.length - MOST_ROLLS),
    // What a partner's hidden card would do isn't this player's to read.
    stakes:
      hidden === null
        ? priceNote(
            scene.state,
            tests.map((t) => t.test),
          )
        : null,
  };
  // The question stays; the roll of the answer pointed at is under it.
  if (asking) {
    const kicker = [lead, hidden === null ? option.label : "A card in hand"];
    return { ...now, ...empty, kicker, proposal, spoken };
  }
  const { test } = first;
  // An enemy is attacked where it stands: its card is on stage, and naming the room too would wrap the line.
  const cell = option.enemy === undefined ? test.cell : null;
  const place = cell ? shownSide(location(scene.state, cell)).name : null;
  return {
    ...now,
    ...empty,
    kicker: [
      lead,
      hidden === null ? test.label : "A card in hand",
      // Said once, when they share it.
      ...(place && place !== test.label ? [place] : []),
    ],
    title: alone
      ? `Need ${alone.numbers.target}`
      : preview.kind === "choice"
        ? preview.message
        : now.title,
    stage:
      hidden !== null && who ? { kind: "rogue", who } : stageOf(scene, option, test, now.stage),
    proposal,
    spoken,
  };
}
