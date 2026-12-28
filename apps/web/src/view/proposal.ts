/**
 * What the "now" box shows while the player points at something that rolls, or
 * that would change the roll that waits (`ui/weighing.ts`): the roll it would
 * be, before anyone commits to it. This is the only place odds are shown. What
 * a partner points at is theirs.
 */
import {
  getCardDef,
  type Option,
  type OptionPreview,
  type SkillTest,
  wouldSettle,
} from "@rogues/engine";
import { percent, rogueById } from "../game/describe.ts";
import { shownDiscard } from "../game/held.ts";
import { extras, oddsOf, type TestPreview, testsOf } from "../game/odds.ts";
import { rollNumbers, type TestNumbersData, termName, type Weighed } from "../game/roll.ts";
import { aimedTarget } from "../ui/acting.ts";
import { NOTHING, type NowData, testCard } from "./Now.tsx";
import { rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** One of several rolls an option could lead to, when it asks something first: what answers it, what it needs and its chance. */
export interface ProposedRoll {
  label: string;
  target: number;
  chance: string;
}

/** The most of them shown; past this the box says how many more there are. */
const MOST_ROLLS = 6;

/** What an option adds to a roll, by name: "Skillful", or "Falo's ability", also while that asks which card to discard. */
export function addedBy(
  { state }: Pick<Scene, "state">,
  option: Option,
  tests: readonly TestPreview[],
): string {
  const [first] = tests;
  const boosts = (terms: TestPreview["chosen"]["terms"]) => terms.filter((t) => t.kind === "boost");
  const gained = first && boosts(first.chosen.terms)[boosts(first.now?.terms ?? []).length];
  if (gained) return termName(gained);
  const defId = option.card === undefined ? undefined : state.cards[option.card]?.defId;
  return defId ? getCardDef(defId).name : option.label;
}

/** What the roll would come out as, for a roll already made, if every answer comes to the same. */
function outcomeOf(preview: OptionPreview): Extract<OptionPreview, { kind: "outcome" }> | null {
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

/** What an option would make of a roll that waits for its dice, or of one already made; null when it changes nothing. */
function weighedOn(scene: Scene, option: Option, preview: OptionPreview): Weighed | null {
  const odds = oddsOf(preview);
  const tests = testsOf(preview);
  if (tests?.every((t) => t.now)) {
    const more = Math.min(...tests.map((t) => t.chosen.modifier - (t.now?.modifier ?? 0)));
    return { label: addedBy(scene, option, tests), value: more, text: odds?.text ?? "" };
  }
  const outcome = outcomeOf(preview);
  const said = outcome && oddsOf(outcome);
  if (!outcome || !said) return null;
  const defId = option.card === undefined ? undefined : scene.state.cards[option.card]?.defId;
  return {
    label: defId ? getCardDef(defId).name : option.label,
    value: outcome.chosen.status.total - outcome.now.status.total,
    text: said.damage ? `${said.text}, damage ${said.damage}` : said.text,
  };
}

/**
 * The card beside the box for a roll being weighed. A choice keeps the card
 * that asks it. A card the player points at isn't shown a second time: its
 * details card is up already. Nor is one a discard pile still counts.
 */
function weighedCard(scene: Scene, now: NowData | null, option: Option, test: SkillTest) {
  if (now?.showing === "choice") return now.card;
  const card = testCard(scene, test);
  if (!card || card.uid === option.card) return null;
  // A card still counted in a discard pile isn't shown beside the box as well: a roll to come for one already played.
  const piled = scene.state.rogues.some((r) => shownDiscard(scene, r.id).includes(card.uid));
  return piled ? null : card;
}

/** What an option would roll; only for the answer it is held over, when that is where its card would go. */
function previewOf(scene: Scene, option: Option): OptionPreview | null {
  const preview = scene.previews(option);
  const answer = aimedTarget(scene.ui.taken)?.answer;
  if (!answer || preview?.kind !== "choice") return preview;
  return preview.answers.find((a) => a.option.id === answer.id)?.preview ?? null;
}

/** The box with what is being weighed shown in it, if that rolls or changes a roll; the box as it is otherwise. */
export function withProposal(scene: Scene, now: NowData | null): NowData | null {
  const { state, step, weighing } = scene;
  const preview = weighing && !step ? previewOf(scene, weighing) : null;
  if (!weighing || !preview) return now;
  // The buttons stay where they are while an answer is weighed: it may be the one under the pointer.
  const own = now?.buttons.some(
    ({ action: a }) =>
      a.kind === "entry" && a.entry.kind === "option" && a.entry.option.id === weighing.id,
  );
  const buttons = now && (own || now.showing === "choice") ? now.buttons : [];
  const spoken = oddsOf(preview)?.label ?? null;

  // The roll on screen stays, with what this would make of it.
  if (now?.test && now.showing !== "rest") {
    const weighed = weighedOn(scene, weighing, preview);
    if (!weighed) return now;
    // Once the dice are down, what it would make of them is said under them.
    const says = now.test.dice ? [weighed.text] : now.says;
    return { ...now, test: { ...now.test, weighed }, says, helps: [], spoken };
  }

  // A choice asked after a roll, whose answers change it.
  const outcome = outcomeOf(preview);
  const who = rogueBadge(rogueById(state, weighing.player));
  const about = { ...NOTHING, showing: "weighed" as const, label: weighing.label, who, spoken };
  if (outcome) {
    const weighed = weighedOn(scene, weighing, preview);
    if (!weighed) return now;
    const test = { ...rollNumbers(outcome.now.status), weighed };
    const card = weighedCard(scene, now, weighing, outcome.test);
    return { ...about, about: outcome.test.label, card, test, says: [weighed.text], buttons };
  }

  const tests = testsOf(preview);
  const [first] = tests ?? [];
  if (!tests || !first) return now;
  const labels = preview.kind === "choice" ? preview.answers.map((a) => a.option.label) : [];
  const ways = new Map<string, { labels: string[]; test: TestPreview; numbers: TestNumbersData }>();
  tests.forEach((test, i) => {
    const numbers = rollNumbers(test.chosen);
    const key = `${numbers.target} ${numbers.terms.map((t) => `${termName(t)} ${t.value}`).join()}`;
    const same = ways.get(key);
    if (same) same.labels.push(labels[i] ?? "");
    else ways.set(key, { labels: [labels[i] ?? ""], test, numbers });
  });
  const rolls = [...ways.values()];
  if (rolls.length > 1) {
    return {
      ...about,
      title: preview.kind === "choice" ? preview.message : weighing.label,
      buttons,
      rolls: rolls.slice(0, MOST_ROLLS).map((way) => ({
        label: way.labels.join(", "),
        target: way.numbers.target,
        chance: percent(way.test.chosen.chance),
      })),
      more: Math.max(0, rolls.length - MOST_ROLLS),
    };
  }
  const { test } = first;
  // What only one answer would settle isn't said of them all.
  const alone = tests.length === 1;
  return {
    ...about,
    about: test.label,
    card: alone ? weighedCard(scene, now, weighing, test) : null,
    test: rollNumbers(first.chosen),
    says: [extras(test), alone ? wouldSettle(state, test) : null].flatMap((line) =>
      line ? [line] : [],
    ),
    buttons,
  };
}
