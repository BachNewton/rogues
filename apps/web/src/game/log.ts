/**
 * The log as a player reads it back: every event the engine logged, grouped
 * under its round and, within the round, under the phase or the rogue's turn
 * it happened in, with who, where and, for a test, its sum against what it
 * needed. Every number is the engine's (the events, `resolvedTestTerms`).
 */
import { type GameEvent, type GameState, type RogueId, resolvedTestTerms } from "@rogues/engine";
import {
  cardDef,
  location,
  PHASE_NAMES,
  rogueById,
  rogueName,
  shownSide,
  termsText,
} from "./describe.ts";
import { describeEvent } from "./events.ts";

export interface LogLine {
  /** The event's place in the engine's log. */
  index: number;
  text: string;
  /** For a test: its sum against the target, and how it came out. */
  test?: { sum: string; success: boolean };
}

/** A phase of a round, or one rogue's turn in it. */
export interface LogSection {
  key: string;
  /** The phase's name; null for a rogue's turn, and for what came before the first round. */
  title: string | null;
  /** Whose turn it is, for a turn. */
  rogue: RogueId | null;
  lines: LogLine[];
}

export interface LogRound {
  key: string;
  /** "Round 2"; "Setup" for what came before the first round. */
  title: string;
  sections: LogSection[];
}

/** Where damage came from, as the Resolution panel words it. */
const DAMAGE_FROM: Record<string, string> = {
  enemy: " from an enemy",
  danger: " from a danger",
  fatigue: " from fatigue",
};

/** One event's line; null for an event that only shapes the log (a round, a phase, a turn) or isn't worth a line. */
function lineFor(state: GameState, e: GameEvent): Omit<LogLine, "index"> | null {
  const who = (id: string) => rogueName(rogueById(state, id));
  const place = (cell: string) => shownSide(location(state, cell)).name;
  switch (e.type) {
    case "roundStarted":
    case "turnStarted":
      return null;
    case "testResolved": {
      const [a, b] = e.result.dice;
      const terms = termsText(resolvedTestTerms(state, e.test, e.result));
      const where = e.test.cell ? ` · ${place(e.test.cell)}` : "";
      return {
        text: `${who(e.test.rogue)} · ${e.test.label}${where}`,
        test: {
          sum: `${a} + ${b} ${terms} = ${e.result.total} vs ${e.test.target}`,
          success: e.result.success,
        },
      };
    }
    case "moved":
      return { text: `${who(e.rogue)} moved from ${place(e.from)} to ${place(e.to)}` };
    case "damage":
      return { text: `${who(e.rogue)} took ${e.amount} damage${DAMAGE_FROM[e.source] ?? ""}` };
    case "gear":
      return { text: `${who(e.rogue)}: ${e.amount < 0 ? "−" : "+"}${Math.abs(e.amount)} gear` };
    case "fatigue":
      return { text: `${who(e.rogue)} had no card left to draw` };
    case "unhidden":
      return { text: `${who(e.rogue)} is no longer hidden` };
    case "enemyDamaged":
      return { text: `${cardDef(state, e.enemy).name} took ${e.amount} damage` };
    default: {
      const text = describeEvent(state, e);
      return text === null ? null : { text };
    }
  }
}

/**
 * The whole log, oldest first: a round at a time, each with its phases and
 * turns in the order they came. A rogue's turn always shows, even with nothing
 * in it yet; a phase shows once something happened in it.
 */
export function logRounds(state: GameState): LogRound[] {
  const rounds: LogRound[] = [];
  let round: LogRound | null = null;
  let section: LogSection | null = null;
  const open = (key: string, title: string): LogRound => {
    round = { key, title, sections: [] };
    rounds.push(round);
    section = null;
    return round;
  };
  const begin = (title: string | null, rogue: RogueId | null, index: number): LogSection => {
    const into = round ?? open("setup", "Setup");
    section = { key: `${into.key}:${index}`, title, rogue, lines: [] };
    into.sections.push(section);
    return section;
  };
  state.log.forEach((e, index) => {
    if (e.type === "roundStarted") open(`round:${e.round}`, `Round ${e.round}`);
    else if (e.type === "phase") begin(PHASE_NAMES[e.phase] ?? e.phase, null, index);
    else if (e.type === "turnStarted") begin(null, e.rogue, index);
    const line = lineFor(state, e);
    if (line) (section ?? begin(null, null, index)).lines.push({ index, ...line });
  });
  for (const r of rounds) {
    r.sections = r.sections.filter((s) => s.rogue !== null || s.lines.length > 0);
  }
  return rounds.filter((r) => r.key !== "setup" || r.sections.length > 0);
}
