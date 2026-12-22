/**
 * What a finished step of the round did, in a few words, for the round strip:
 * read back from the events the engine logged this round. It tells what
 * happened; it decides nothing.
 */
import type { GameEvent, GameState } from "@rogues/engine";
import { PHASE_NAMES } from "./describe.ts";
import { logRounds } from "./log.ts";

/** This round's events, from the one that started it. */
export function roundEvents(state: GameState): GameEvent[] {
  for (let i = state.log.length - 1; i >= 0; i--) {
    if (state.log[i]?.type === "roundStarted") return state.log.slice(i);
  }
  return [];
}

/** The events of one phase of this round. */
function phaseEvents(state: GameState, phase: GameState["phase"]): GameEvent[] {
  const events = roundEvents(state);
  const from = events.findIndex((e) => e.type === "phase" && e.phase === phase);
  if (from < 0) return [];
  const rest = events.slice(from + 1);
  const to = rest.findIndex((e) => e.type === "phase");
  return to < 0 ? rest : rest.slice(0, to);
}

/**
 * What the opening hands came to, once every rogue has settled theirs: "3
 * cards replaced", "Hands kept". While some are still choosing, how many.
 */
export function openingNote(state: GameState): string | null {
  const settled = phaseEvents(state, "openingHands").filter((e) => e.type === "handReplaced");
  const rogues = state.rogues.filter((r) => r.status === "active").length;
  if (state.phase === "openingHands" && settled.length < rogues) {
    return `${rogues - settled.length} choosing`;
  }
  if (settled.length === 0) return null;
  const replaced = settled.reduce((sum, e) => sum + (e.type === "handReplaced" ? e.count : 0), 0);
  if (replaced === 0) return settled.length === 1 ? "Hand kept" : "Hands kept";
  return `${replaced} card${replaced === 1 ? "" : "s"} replaced`;
}

/** What Refresh did: "Drew a card, +1 gear". Null when it did nothing. */
export function refreshNote(state: GameState): string | null {
  const events = phaseEvents(state, "refresh");
  const draws = new Map<string, number>();
  const gear = new Set<number>();
  let fatigue = false;
  for (const e of events) {
    if (e.type === "cardMoved" && e.from.kind === "deck" && e.to.kind === "hand") {
      draws.set(e.to.rogue, (draws.get(e.to.rogue) ?? 0) + 1);
    } else if (e.type === "gear") gear.add(e.amount);
    else if (e.type === "fatigue") fatigue = true;
  }
  const parts: string[] = [];
  if (draws.size > 0) parts.push([...draws.values()].every((n) => n === 1) ? "a card" : "cards");
  const [amount] = gear;
  if (gear.size === 1 && amount !== undefined && amount > 0) parts.push(`+${amount} gear`);
  else if (gear.size > 0) parts.push("gear");
  if (fatigue) parts.push("fatigue");
  if (parts.length === 0) return null;
  const said = parts.join(", ");
  return draws.size > 0 ? `Drew ${said}` : said[0]?.toUpperCase() + said.slice(1);
}

/**
 * What the end of the player phase did, as the log tells it: its one line, or
 * how many things it resolved. "Nothing to resolve" when it passed with nothing.
 */
export function phaseEndNote(state: GameState): string {
  const title = PHASE_NAMES.endOfPlayerPhase;
  const lines =
    logRounds(state)
      .at(-1)
      ?.sections.filter((s) => s.title === title)
      .flatMap((s) => s.lines) ?? [];
  const [only] = lines;
  if (!only) return "Nothing to resolve";
  return lines.length === 1 ? only.text : `${lines.length} things resolved`;
}
