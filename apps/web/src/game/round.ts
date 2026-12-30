/**
 * The round's phases in a few words each, for the round strip and their
 * details cards. What one did, or has done so far, is read back from the
 * events the engine logged this round; what to expect of one still to come,
 * and why one does nothing, are the engine's words (`roundOutlook`). It tells
 * what happened and what will; it decides nothing.
 */
import {
  enemyForecast,
  type GameEvent,
  type GameState,
  type RoundPhase,
  roundOutlook,
  roundProgress,
  type StepOutlook,
  type StepStatus,
  type ThreatStep,
  turnState,
  type Uid,
} from "@rogues/engine";
import { counted, PHASE_NAMES } from "./describe.ts";
import { logRounds } from "./log.ts";

/** This round's events, from the one that started it. */
function roundEvents(state: GameState): GameEvent[] {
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
  return `${counted(replaced, "card")} replaced`;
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

/** What the end of the player phase did, as the log tells it: its one line, or how many things it resolved. Null when it did nothing. */
export function phaseEndNote(state: GameState): string | null {
  const title = PHASE_NAMES.endOfPlayerPhase;
  const lines =
    logRounds(state)
      .at(-1)
      ?.sections.filter((s) => s.title === title)
      .flatMap((s) => s.lines) ?? [];
  const [only] = lines;
  if (!only) return null;
  return lines.length === 1 ? only.text : `${lines.length} things resolved`;
}

/** What one step of this round's threat phase has logged. */
function threatEvents(state: GameState, step: ThreatStep): GameEvent[] {
  const events = roundEvents(state);
  const from = events.findIndex((e) => e.type === "threatStep" && e.step === step);
  if (from < 0) return [];
  const rest = events.slice(from + 1);
  const to = rest.findIndex((e) => e.type === "threatStep" || e.type === "phase");
  return to < 0 ? rest : rest.slice(0, to);
}

/** The enemies something in `events` happened to. */
function enemiesIn(events: GameEvent[], type: "enemyMoved" | "enemyAttacked"): Uid[] {
  return [...new Set(events.flatMap((e) => (e.type === type ? [e.enemy] : [])))];
}

/** Whether an enemy still has a rogue to attack this round. */
function attacksYet(state: GameState, uid: Uid): boolean {
  return state.enemies.some((e) => e.uid === uid) && enemyForecast(state, uid).attacks.length > 0;
}

/** Enemies moving or attacking: what is to come, "2 moved, 1 to go", "2 moved", or why none do. */
function enemiesNote(
  did: string | null,
  none: string,
  outlook: StepOutlook,
  status: StepStatus,
): string {
  if (status === "next") return outlook.short;
  if (did === null) return status === "now" ? outlook.short : none;
  return status === "now" && outlook.count > 0 ? `${did}, ${outlook.count} to go` : did;
}

/** What a step counts: how many are to come, "1/3" while it is under way, how many there were. Null for none. */
function counting(did: number, left: number, status: StepStatus): string | null {
  const all = status === "next" ? left : status === "done" ? did : did + Math.max(0, left);
  if (all <= 0) return null;
  return status === "now" ? `${did}/${all}` : String(all);
}

export interface PhaseData {
  id: RoundPhase;
  name: string;
  status: StepStatus;
  /** How much of it there is, and how much of that is done: "3", "1/3". Null when there's nothing to count. */
  count: string | null;
  /** A few words: what it did, what it is doing, or what to expect of it. */
  note: string | null;
  /** The same for its details card, in a sentence where there is more to say. */
  text: string | null;
}

/** The phase the strip shows as happening; null once the game is over. */
export function phaseNow(state: GameState): RoundPhase | null {
  return roundPhases(state).find((p) => p.status === "now")?.id ?? null;
}

/**
 * The round's phases, in the order they come. The end of the player phase is
 * one only in a round where a card on the map has to do with it: in most
 * rounds nothing does.
 */
export function roundPhases(state: GameState): PhaseData[] {
  const progress = roundProgress(state);
  const outlook = roundOutlook(state);
  const phases: PhaseData[] = [];
  const add = (
    id: RoundPhase,
    name: string,
    status: StepStatus,
    note: string | null,
    count: string | null = null,
  ) => {
    const ahead = id in outlook ? outlook[id as keyof typeof outlook].text : null;
    phases.push({
      id,
      name,
      status,
      count,
      note,
      text: status === "next" ? (ahead ?? note) : note,
    });
  };

  if (progress.opening) {
    add("openingHands", "Opening hands", progress.refresh, openingNote(state));
  } else {
    add("refresh", "Refresh", progress.refresh, refreshNote(state));
  }

  const ended = phaseEndNote(state);
  const endActs =
    progress.phaseEnd === "next"
      ? state.locations.some((l) => l.attachments.length > 0)
      : ended !== null;
  const rogues = state.rogues.filter((r) => r.status === "active");
  const taken = rogues.filter((r) => turnState(state, r.id) === "done").length;
  // With no step of its own on screen, the end of the player phase is the end of the turns.
  const turns: StepStatus =
    progress.refresh === "now"
      ? "next"
      : progress.phaseEnd === "next" || (progress.phaseEnd === "now" && !endActs)
        ? "now"
        : "done";
  add(
    "turns",
    "Turns",
    turns,
    turns === "next"
      ? counted(rogues.length, "rogue")
      : turns === "done"
        ? "All done"
        : `${taken} of ${rogues.length} done`,
    turns === "now" ? `${taken}/${rogues.length}` : null,
  );
  if (endActs) {
    add("phaseEnd", "Phase end", progress.phaseEnd, ended ?? outlook.phaseEnd.short);
  }

  for (const { id, label, status } of progress.threatSteps) {
    const events = threatEvents(state, id);
    switch (id) {
      case "move": {
        const moved = enemiesIn(events, "enemyMoved").length;
        const did = moved > 0 ? `${moved} moved` : null;
        const note = enemiesNote(did, "None moved", outlook.move, status);
        add(id, label, status, note, counting(moved, outlook.move.count, status));
        break;
      }
      case "attack": {
        // One with another rogue still to attack is among those to go.
        const attacked = enemiesIn(events, "enemyAttacked").filter(
          (uid) => !attacksYet(state, uid),
        ).length;
        const did = attacked > 0 ? `${attacked} attacked` : null;
        const note = enemiesNote(did, "None attacked", outlook.attack, status);
        add(id, label, status, note, counting(attacked, outlook.attack.count, status));
        break;
      }
      case "alarm": {
        const rose = events.findLast((e) => e.type === "alarm");
        const note = rose?.type === "alarm" ? `Rose to ${rose.level}` : outlook.alarm.short;
        add(id, label, status, note);
        break;
      }
      case "threats": {
        // One drawn in place of a card that was cancelled is the same draw.
        const cards = events.filter(
          (e) => e.type === "threatDrawn" || e.type === "threatCancelled",
        );
        const drawn = cards.filter(
          (e, i) => e.type === "threatDrawn" && cards[i - 1]?.type !== "threatCancelled",
        ).length;
        const note = drawn > 0 ? `${drawn} drawn` : outlook.threats.short;
        const left = outlook.threats.count - drawn;
        add(id, label, status, note, counting(drawn, left, status));
        break;
      }
    }
  }
  return phases;
}
