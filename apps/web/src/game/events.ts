/** Plain-language lines for the engine's event log. Null for events not worth a line. */
import { type GameEvent, type GameState, getScenario } from "@rogues/engine";
import { cardDef, location, rogueById, rogueName, shownSide } from "./describe.ts";

export function describeEvent(state: GameState, e: GameEvent): string | null {
  const who = (id: string) => rogueName(rogueById(state, id));
  const card = (uid: number) => {
    try {
      return cardDef(state, uid).name;
    } catch {
      return "a card";
    }
  };
  const place = (cell: string) => shownSide(location(state, cell)).name;
  switch (e.type) {
    case "roundStarted":
      return `Round ${e.round}`;
    case "turnStarted":
      return `${who(e.rogue)}'s turn`;
    case "moved":
      return `${who(e.rogue)} moved to ${place(e.to)}`;
    case "revealed":
      return `Revealed ${place(e.cell)}`;
    case "locks":
      return e.change < 0
        ? `${-e.change} lock${e.change === -1 ? "" : "s"} removed at ${place(e.cell)}`
        : `${e.change} lock${e.change === 1 ? "" : "s"} added at ${place(e.cell)}`;
    case "hidden":
      return `${who(e.rogue)} is hidden${e.enemy !== undefined ? ` from ${card(e.enemy)}` : ""}`;
    case "testResolved": {
      const [a, b] = e.result.dice;
      return `${who(e.test.rogue)}: ${e.test.label}, rolled ${a}+${b} for ${e.result.total} vs ${e.test.target}: ${e.result.success ? "success" : "failure"}`;
    }
    case "played":
      return `${who(e.rogue)} played ${card(e.card)}`;
    case "ability":
      return `${who(e.rogue)} used ${card(e.card)}`;
    case "damage":
      return `${who(e.rogue)} took ${e.amount} damage`;
    case "damagePrevented":
      return `${who(e.rogue)} avoided the damage`;
    case "healed":
      return `${who(e.rogue)} healed ${e.amount}`;
    case "died":
      return `${who(e.rogue)} died`;
    case "escaped":
      return `${who(e.rogue)} escaped`;
    case "alarm":
      return `Alarm is now ${e.level}`;
    case "alarmThreshold": {
      const text = getScenario(state.scenario).alarmThresholds.find(
        (t) => t.level === e.level,
      )?.text;
      return `Alarm ${e.level} reached${text ? `: ${text}` : ""}`;
    }
    case "encounterDrawn":
      return `${who(e.rogue)} drew ${card(e.card)}`;
    case "encounterCancelled":
      return `${card(e.card)} was cancelled`;
    case "cardMoved":
      // The moves with nothing logged before them to say why. A card's own
      // moves (draws, discards) are shown by the cards, not said here.
      return e.to.kind === "enemies" ? `${card(e.card)} appeared at ${place(e.to.cell)}` : null;
    case "enemyMoved":
      return `${card(e.enemy)} moved to ${place(e.to)}`;
    case "enemyAttacked":
      return `${card(e.enemy)} attacked ${who(e.rogue)}`;
    case "enemyDefeated":
      return `${card(e.enemy)} was ${e.killed ? "killed" : "defeated"}`;
    case "enemyDiscarded":
      return `${card(e.enemy)} was sent away`;
    case "barloJoined":
      return `Barlo joined ${who(e.rogue)}`;
    case "xp":
      return `${e.reason}: +${e.amount} XP`;
    case "gameOver":
      return "The game is over";
    default:
      return null;
  }
}

/**
 * What a resolved test did, from the events logged after it, for the Resolution
 * panel: "A lock is removed. Front Office: 1 lock left."
 */
export function effectLines(state: GameState, events: GameEvent[]): string[] {
  return events.flatMap((e) => {
    if (e.type === "locks" && e.change < 0) {
      const removed = -e.change;
      const left = location(state, e.cell).locks;
      const place = shownSide(location(state, e.cell)).name;
      const what = removed === 1 ? "A lock is removed" : `${removed} locks are removed`;
      const rest = left === 0 ? "no locks left" : `${left} lock${left === 1 ? "" : "s"} left`;
      return [`${what}. ${place}: ${rest}.`];
    }
    const line = describeEvent(state, e);
    return line ? [line] : [];
  });
}
