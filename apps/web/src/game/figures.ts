/**
 * What a run of events came to, in as few words as it can be told: "−1 health",
 * "+2 locks". It is for the "now" box, which says only what nothing else on
 * screen does: an enemy arriving is on the map, a card is in the hand or its
 * pile, and an objective settled is shown as its card. The log has all of it
 * in full.
 */
import { type GameEvent, type GameState, getCardDef, type RogueId } from "@rogues/engine";
import { plural, rogueName } from "./describe.ts";

type Counted = "health" | "gear" | "card";

const amount = (n: number) => `${n < 0 ? "−" : "+"}${Math.abs(n)}`;

/**
 * The lines, in the order things first happened, each kind of change added up:
 * three cards lost are "−3 cards". `about` is the rogue the box already
 * names, who isn't named again. What a danger in play did on the way is told
 * apart, after its name: "Dig Two Graves: −2 health".
 */
export function figures(
  state: GameState,
  events: readonly GameEvent[],
  about: RogueId | null,
): string[] {
  const sums = new Map<
    string,
    { rogue: RogueId; what: Counted; n: number; danger: string | null }
  >();
  const lines: (string | { key: string })[] = [];
  const named = (rogue: RogueId, text: string) =>
    rogue === about ? text : `${rogueName(state, rogue)} ${text}`;
  let danger: string | null = null;
  const count = (rogue: RogueId, what: Counted, n: number) => {
    // What came and what went are each told: a card drawn doesn't undo one lost.
    const key = `${rogue}:${what}:${n < 0}:${danger}`;
    const sum = sums.get(key);
    if (sum) sum.n += n;
    else {
      sums.set(key, { rogue, what, n, danger });
      lines.push({ key });
    }
  };
  let locks = 0;
  events.forEach((e, i) => {
    switch (e.type) {
      case "dangerActed":
        danger = getCardDef(state.cards[e.card]?.defId ?? "").name;
        break;
      case "moved":
        danger = null;
        break;
      case "damage":
        if (e.amount > 0) count(e.rogue, "health", -e.amount);
        break;
      case "healed":
        if (e.amount > 0) count(e.rogue, "health", e.amount);
        break;
      case "damagePrevented":
        lines.push(named(e.rogue, "No damage"));
        break;
      case "gear":
        if (e.amount !== 0) count(e.rogue, "gear", e.amount);
        break;
      case "cardMoved": {
        if (e.from.kind === "deck" && e.to.kind === "hand") count(e.to.rogue, "card", 1);
        // Discarded, unless the event before says why it went there: it was played.
        const before = events[i - 1];
        const played = before?.type === "played" && before.card === e.card;
        if (e.to.kind === "discard" && !played) count(e.to.rogue, "card", -1);
        break;
      }
      case "locks":
        if (locks === 0) lines.push({ key: "locks" });
        locks += e.change;
        break;
      case "died":
        lines.push(e.rogue === about ? "Died" : `${rogueName(state, e.rogue)} died`);
        break;
      case "xp":
        lines.push(`${amount(e.amount)} XP`);
        break;
    }
  });
  return lines.flatMap((line) => {
    if (typeof line === "string") return [line];
    if (line.key === "locks")
      return locks === 0 ? [] : [`${amount(locks)} ${plural(Math.abs(locks), "lock")}`];
    const sum = sums.get(line.key);
    if (!sum) return [];
    const unit = sum.what === "card" ? plural(Math.abs(sum.n), "card") : sum.what;
    const told = named(sum.rogue, `${amount(sum.n)} ${unit}`);
    return [sum.danger ? `${sum.danger}: ${told}` : told];
  });
}
