/**
 * The log as a player reads it back: every event the engine logged, grouped
 * under its round and, within the round, under the phase or the rogue's turn
 * it happened in, with who, where and, for a test, its sum against what it
 * needed. Every number is the engine's (the events, `resolvedTestTerms`); the
 * one count made here is of lines that repeat.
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
  /** The event's place in the engine's log; the last one's, for a line that stands for several. */
  index: number;
  text: string;
  /** How many events in a row said exactly this (five cards drawn one after another): shown once, with the count. */
  times: number;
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

/**
 * Events the log passes over as if they weren't there, so the lines on either
 * side of one still count as one straight after the other.
 */
const PASSED_OVER: ReadonlySet<GameEvent["type"]> = new Set([
  "turnTaken",
  "actionsSpent",
  "readied",
  "roundTestBonus",
  "roomReleased",
  "revealResolved",
  "abilityLost",
]);

/** Where damage came from, as the "now" box words it. */
const DAMAGE_FROM: Record<string, string> = {
  enemy: " from an enemy",
  danger: " from a danger",
  fatigue: " from fatigue",
};

/**
 * One event's line; null for an event that only shapes the log (a round, a
 * phase, a turn) or isn't worth a line. `before` is the event logged just
 * before it: the engine logs why a card moves (it was played) ahead of the move.
 */
function lineFor(
  state: GameState,
  e: GameEvent,
  before: GameEvent | undefined,
): Omit<LogLine, "index" | "times"> | null {
  const who = (id: string) => rogueName(rogueById(state, id));
  const place = (cell: string) => shownSide(location(state, cell)).name;
  switch (e.type) {
    case "roundStarted":
    case "turnStarted":
      return null;
    case "testResolved": {
      const [a, b] = e.result.dice;
      const terms = termsText(resolvedTestTerms(state, e.test, e.result));
      // A room's own test is named after the room: say the name once.
      const room = e.test.cell ? place(e.test.cell) : null;
      const where = room && room !== e.test.label ? ` · ${room}` : "";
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
    case "cardMoved": {
      // A draw: which card is the drawing rogue's to know, so it isn't named.
      if (e.from.kind === "deck" && e.to.kind === "hand") {
        return { text: `${who(e.to.rogue)} drew a card` };
      }
      // A discard, unless the event before says why the card went there (it was played).
      if (e.to.kind === "discard") {
        if (before?.type === "played" && before.card === e.card) return null;
        const name = state.cards[e.card] ? cardDef(state, e.card).name : "a card";
        return { text: `${who(e.to.rogue)} discarded ${name}` };
      }
      break;
    }
  }
  const text = describeEvent(state, e);
  return text === null ? null : { text };
}

/**
 * What a run of events did, a line each, for the "now" box: what a resolved
 * test or a step the rules played led to. "A lock is removed. Front Office: 1
 * lock left.", "Lydia discarded Finesse". Worded as the log words them.
 * What the last rogue's end settled is left out: the game-over screen, which
 * comes next, lists every objective.
 */
export function effectLines(state: GameState, events: readonly GameEvent[]): string[] {
  const ended = state.rogues.every((r) => r.status !== "active");
  const lines = events.flatMap((e, i) => {
    if (e.type === "objectiveSettled" && ended) return [];
    if (e.type === "locks" && e.change < 0) {
      const removed = -e.change;
      const left = location(state, e.cell).locks;
      const where = shownSide(location(state, e.cell)).name;
      const what = removed === 1 ? "A lock is removed" : `${removed} locks are removed`;
      const rest = left === 0 ? "no locks left" : `${left} lock${left === 1 ? "" : "s"} left`;
      return [`${what}. ${where}: ${rest}.`];
    }
    const line = lineFor(state, e, events[i - 1]);
    // A test has its own place in the box: its sum and its outcome.
    return line && !line.test ? [line.text] : [];
  });
  // The same thing twice running (two guards called to one room) is one line, counted, as in the log.
  const counted: { text: string; times: number }[] = [];
  for (const text of lines) {
    const last = counted.at(-1);
    if (last?.text === text) last.times += 1;
    else counted.push({ text, times: 1 });
  }
  return counted.map(({ text, times }) => (times > 1 ? `${text} ×${times}` : text));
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
  /** The place of the event before, of those the log doesn't pass over. */
  let before = -1;
  state.log.forEach((e, index) => {
    if (PASSED_OVER.has(e.type)) return;
    const previous = before;
    before = index;
    if (e.type === "roundStarted") open(`round:${e.round}`, `Round ${e.round}`);
    else if (e.type === "phase") begin(PHASE_NAMES[e.phase] ?? e.phase, null, index);
    else if (e.type === "turnStarted") begin(null, e.rogue, index);
    const line = lineFor(state, e, state.log[previous]);
    if (!line) return;
    const { lines } = section ?? begin(null, null, index);
    const last = lines.at(-1);
    // The same thing said again straight after (cards drawn one after another) is one line, counted.
    if (last && !last.test && !line.test && last.text === line.text && last.index === previous) {
      last.index = index;
      last.times += 1;
    } else lines.push({ index, times: 1, ...line });
  });
  for (const r of rounds) {
    r.sections = r.sections.filter((s) => s.rogue !== null || s.lines.length > 0);
  }
  return rounds.filter((r) => r.key !== "setup" || r.sections.length > 0);
}
