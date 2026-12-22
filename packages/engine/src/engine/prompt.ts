/**
 * Rules are written as generator functions. Whenever they need a player's input
 * they yield a Prompt and receive the chosen Option back. The Game driver stores
 * the prompt as `state.pending` and resumes the generator when a player answers.
 */
import type { Option, Prompt, RogueId, Uid } from "../types.ts";

/** A rule that may ask players questions and eventually returns T. */
export type Gen<T = void> = Generator<Prompt, T, Option>;

/** One answer to a choice, and the cell, enemy, rogue or card it picks, if it picks one. */
export type ChoiceAnswer = { value: string; label: string } & Pick<
  Option,
  "cell" | "enemy" | "rogue" | "card"
>;

/**
 * Asks one rogue to pick an answer. It asks even when there is only one: the
 * player is shown what they can choose and chooses it, so the same action
 * always takes the same steps. A rule with no answers to offer has no choice to
 * make, and doesn't call this.
 */
export function* choose(player: RogueId, message: string, options: ChoiceAnswer[]): Gen<string> {
  const prompt: Prompt = {
    kind: "choice",
    players: [player],
    message,
    options: options.map(({ value, label, ...about }) => ({
      id: `choice:${value}`,
      player,
      kind: "choice",
      label,
      value,
      ...about,
    })),
  };
  let answer = yield prompt;
  while (answer.kind === "refresh") answer = yield prompt;
  return answer.value ?? "";
}

/**
 * Asks one rogue to pick up to `max` of these cards, all in one answer, none
 * included. `label` is what answering does with them ("Shuffle back"). Gives
 * the cards picked in the order they were listed, so the same set always makes
 * the same game.
 */
export function* chooseCards(
  player: RogueId,
  message: string,
  label: string,
  cards: readonly Uid[],
  max: number,
): Gen<Uid[]> {
  const prompt: Prompt = {
    kind: "choice",
    players: [player],
    message,
    options: [
      { id: "choice:cards", player, kind: "choice", label, pick: [...cards], pickMax: max },
    ],
  };
  let answer = yield prompt;
  while (answer.kind === "refresh") answer = yield prompt;
  const picked = answer.picked ?? [];
  return cards.filter((uid) => picked.includes(uid));
}

/** Asks a yes/no question. */
export function* confirm(player: RogueId, message: string): Gen<boolean> {
  const answer = yield* choose(player, message, [
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
  ]);
  return answer === "yes";
}

/** Runs a rule that asks nothing and returns its result. Throws if it asks. */
export function runSync<T>(gen: Gen<T>): T {
  const step = gen.next();
  if (!step.done) throw new Error("runSync: the rule asked for input");
  return step.value;
}
