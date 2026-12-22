/**
 * What the three options for the strip are drawn from: the party, the Alarm,
 * and the round's phases as one list, each with where it stands and a few
 * words: what it did, what it is doing, or what to expect of it. What is still
 * to come, and why a phase does nothing, are the engine's words
 * (`roundOutlook`); what happened is read back from the log.
 */
import {
  type GameEvent,
  type GameState,
  getScenario,
  type RogueId,
  roundOutlook,
  roundProgress,
  type StepOutlook,
  type StepStatus,
  type ThreatStep,
} from "@rogues/engine";
import { openingNote, phaseEndNote, refreshNote, roundEvents } from "../../game/round.ts";
import type { GlyphName } from "../Glyph.tsx";
import { type PartyMember, partyData } from "../Party.tsx";
import type { Scene } from "../scene.ts";

export type PhaseId = "first" | "turns" | "phaseEnd" | ThreatStep;

export interface StripPhase {
  id: PhaseId;
  /** A word or two, for a place in a row. */
  name: string;
  /** What is happening, for the phase the round is at. */
  title: string;
  glyph: GlyphName;
  status: StepStatus;
  /** A few words: what it did, what it is doing, or what to expect. */
  note: string | null;
  /** The same in a sentence, where there is more to say. */
  text: string | null;
  /** It has nothing to do, or did nothing: `note` says why. */
  idle: boolean;
  /** How many things it is still to do; null where a number says nothing. */
  count: number | null;
}

export interface StripData {
  party: PartyMember[];
  /** Whose turn it is. */
  acting: PartyMember | null;
  alarm: { level: number; thresholds: number[]; next: number | null };
  phases: StripPhase[];
}

/** What one step of this round's threat phase logged. */
function threatEvents(state: GameState, step: ThreatStep): GameEvent[] {
  const events = roundEvents(state);
  const from = events.findIndex((e) => e.type === "threatStep" && e.step === step);
  if (from < 0) return [];
  const rest = events.slice(from + 1);
  const to = rest.findIndex((e) => e.type === "threatStep" || e.type === "phase");
  return to < 0 ? rest : rest.slice(0, to);
}

/** "2 moved", "2 moved, 1 to go", or the engine's reason that nothing did. */
function progressNote(did: string | null, outlook: StepOutlook, status: StepStatus, none: string) {
  if (status === "next") return outlook.short;
  if (did === null) return status === "now" ? outlook.short : none;
  return status === "now" && outlook.count > 0 ? `${did}, ${outlook.count} to go` : did;
}

/** The enemies that something in `events` happened to, each counted once. */
function enemiesIn(events: GameEvent[], type: "enemyMoved" | "enemyAttacked"): number {
  return new Set(events.flatMap((e) => (e.type === type ? [e.enemy] : []))).size;
}

export function stripData(scene: Scene, viewed: RogueId | null): StripData {
  const { state } = scene;
  const progress = roundProgress(state);
  const outlook = roundOutlook(state);
  const party = partyData(scene, viewed);
  const acting = party.find((m) => m.turn === "offered" || m.turn === "acting") ?? null;
  const next = party.find((m) => m.upNext) ?? null;
  const thresholds = getScenario(state.scenario).alarmThresholds.map((t) => t.level);
  const threat = new Map(progress.threatSteps.map((s) => [s.id, s.status]));
  const statusOf = (step: ThreatStep): StepStatus => threat.get(step) ?? "next";

  const inGame = party.filter((m) => m.status === "active");
  const taken = inGame.filter((m) => m.turn === "done").length;
  const ended = progress.phaseEnd === "done" ? phaseEndNote(state) : null;
  // The end of the player phase has a place only when something resolves in it.
  const phaseEndActs =
    progress.phaseEnd === "done" ? ended !== "Nothing to resolve" : outlook.phaseEnd.count > 0;
  const turns: StepStatus =
    progress.refresh === "now"
      ? "next"
      : progress.phaseEnd === "next" || (progress.phaseEnd === "now" && !phaseEndActs)
        ? "now"
        : "done";

  const opening = openingNote(state);
  const refresh = progress.refresh === "next" ? null : refreshNote(state);
  const phases: StripPhase[] = [
    progress.opening
      ? {
          id: "first",
          name: "Opening hands",
          title: "Opening hands",
          glyph: "swap",
          status: progress.refresh,
          note: opening,
          text: opening && `${opening}. Then the first turn.`,
          idle: false,
          count: null,
        }
      : {
          id: "first",
          name: "Refresh",
          title: "Refresh",
          glyph: "round",
          status: progress.refresh,
          note: refresh,
          text: refresh,
          idle: false,
          count: null,
        },
    {
      id: "turns",
      name: "Turns",
      title: acting ? `${acting.name}'s turn` : "Every turn is done",
      glyph: "player",
      status: turns,
      note:
        turns === "next"
          ? `${inGame.length} rogue${inGame.length === 1 ? "" : "s"}`
          : turns === "done"
            ? "All done"
            : `${taken} of ${inGame.length} done`,
      text: acting
        ? `${acting.actionsLeft} action${acting.actionsLeft === 1 ? "" : "s"} left. ${
            next ? `Then ${next.name}.` : "The last turn before the threat phase."
          }`
        : null,
      idle: false,
      count: turns === "next" ? inGame.length : null,
    },
  ];
  if (phaseEndActs) {
    phases.push({
      id: "phaseEnd",
      name: "Phase end",
      title: "Phase end",
      glyph: "encounter",
      status: progress.phaseEnd,
      note: ended ?? outlook.phaseEnd.short,
      text: outlook.phaseEnd.text,
      idle: false,
      count: null,
    });
  }

  const move = statusOf("move");
  const moved = enemiesIn(threatEvents(state, "move"), "enemyMoved");
  phases.push({
    id: "move",
    name: "Move",
    title: moved > 0 || outlook.move.count > 0 ? "Enemies move" : "No enemy moves",
    glyph: "move",
    status: move,
    note: progressNote(moved > 0 ? `${moved} moved` : null, outlook.move, move, "None moved"),
    text: outlook.move.text,
    idle: move === "done" ? moved === 0 : moved === 0 && outlook.move.count === 0,
    count: move === "next" ? outlook.move.count : null,
  });

  const attack = statusOf("attack");
  const blows = threatEvents(state, "attack");
  const attacked = enemiesIn(blows, "enemyAttacked");
  const lost = blows.reduce((sum, e) => sum + (e.type === "damage" ? e.amount : 0), 0);
  phases.push({
    id: "attack",
    name: "Attack",
    title: attacked > 0 || outlook.attack.count > 0 ? "Enemies attack" : "No enemy attacks",
    glyph: "attack",
    status: attack,
    note: progressNote(
      attacked > 0 ? `${attacked} attacked${lost > 0 ? `, −${lost} health` : ""}` : null,
      outlook.attack,
      attack,
      "None attacked",
    ),
    text: outlook.attack.text,
    idle: attack === "done" ? attacked === 0 : attacked === 0 && outlook.attack.count === 0,
    count: attack === "next" ? outlook.attack.count : null,
  });

  const alarm = statusOf("alarm");
  const rose = threatEvents(state, "alarm").findLast((e) => e.type === "alarm");
  phases.push({
    id: "alarm",
    name: "Alarm",
    title: "The Alarm rises",
    glyph: "alarm",
    status: alarm,
    note:
      alarm !== "next" && rose?.type === "alarm" ? `Rose to ${rose.level}` : outlook.alarm.short,
    text: alarm === "next" ? outlook.alarm.text : `It is at ${state.alarm} now.`,
    idle: false,
    count: null,
  });

  const encounters = statusOf("encounters");
  const drawn = new Set(
    threatEvents(state, "encounters").flatMap((e) =>
      e.type === "encounterDrawn" ? [e.rogue] : [],
    ),
  ).size;
  phases.push({
    id: "encounters",
    name: "Encounters",
    title: "Encounters",
    glyph: "encounter",
    status: encounters,
    note:
      encounters === "next" || drawn === 0
        ? outlook.encounters.short
        : `${drawn} of ${inGame.length} drawn`,
    text: outlook.encounters.text,
    idle: false,
    count: encounters === "next" ? outlook.encounters.count : null,
  });

  return {
    party,
    acting,
    alarm: {
      level: state.alarm,
      thresholds,
      next: thresholds.find((t) => t > state.alarm) ?? null,
    },
    phases,
  };
}
