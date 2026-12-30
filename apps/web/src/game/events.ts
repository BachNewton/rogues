/** Plain-language lines for the engine's event log. Null for events not worth a line. */
import { type GameEvent, type GameState, getCardDef, getScenario } from "@rogues/engine";
import { cardDef, counted, placeName, rogueName } from "./describe.ts";

export function describeEvent(state: GameState, e: GameEvent): string | null {
  const who = (id: string) => rogueName(state, id);
  const card = (uid: number) => {
    try {
      return cardDef(state, uid).name;
    } catch {
      return "a card";
    }
  };
  const place = (cell: string) => placeName(state, cell);
  switch (e.type) {
    case "roundStarted":
      return `Round ${e.round}`;
    case "turnStarted":
      return `${who(e.rogue)}'s turn`;
    case "turnHeld":
      return `${who(e.rogue)} held their turn`;
    case "handReplaced":
      return e.count === 0
        ? `${who(e.rogue)} kept their hand`
        : `${who(e.rogue)} replaced ${counted(e.count, "card")}`;
    case "moved":
      return `${who(e.rogue)} moved to ${place(e.to)}`;
    case "revealed":
      return `Revealed ${place(e.cell)}`;
    case "locks":
      return e.change < 0
        ? `${-e.change} lock${e.change === -1 ? "" : "s"} removed at ${place(e.cell)}`
        : `${counted(e.change, "lock")} added at ${place(e.cell)}`;
    case "hidden":
      return `${who(e.rogue)} is hidden`;
    case "freeMove":
      return e.waiting ? `${who(e.rogue)}'s next move this turn costs no action` : null;
    case "roomHeld": {
      const kept = [...e.hold.rogues.map(who), ...(e.hold.enemies ? ["enemies"] : [])];
      return `${card(e.hold.card)} keeps ${kept.join(" and ")} in ${place(e.hold.cell)}`;
    }
    case "testResolved": {
      const [a, b] = e.result.dice;
      return `${who(e.test.rogue)}: ${e.test.label}, rolled ${a}+${b} for ${e.result.total} vs ${e.test.target}: ${e.result.success ? "success" : "failure"}`;
    }
    case "played":
      return `${who(e.rogue)} played ${card(e.card)}`;
    case "owed":
      return `${card(e.card)} has more to do as ${who(e.rogue)}'s turn ends`;
    case "owedDue":
      return `${who(e.rogue)}'s turn ends, and ${card(e.card)} comes due`;
    case "ability":
      return `${who(e.rogue)} used ${card(e.card)}`;
    case "dangerActed":
      return `${card(e.card)} took effect on ${who(e.rogue)}`;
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
    case "threatDrawn":
      return `${who(e.rogue)} drew ${card(e.card)}`;
    case "threatCancelled":
      return `${card(e.card)} was cancelled`;
    case "cardMoved":
      // The moves with nothing logged before them to say why: an enemy
      // appearing, and a threat card that stays out (an injury on a rogue,
      // a card attached to a room). A card's own moves (draws, discards) are
      // shown by the cards, not said here.
      if (e.to.kind === "enemies") return `${card(e.card)} appeared at ${place(e.to.cell)}`;
      if (e.to.kind === "attached") return `${card(e.card)} is on ${place(e.to.cell)}`;
      if (e.to.kind === "inPlay" && e.from.kind === "resolving") {
        return `${card(e.card)} is on ${who(e.to.rogue)}`;
      }
      return null;
    case "enemyMoved":
      return `${card(e.enemy)} moved to ${place(e.to)}`;
    case "enemyAttacked":
      return `${card(e.enemy)} attacked ${who(e.rogue)}`;
    case "enemyDefeated":
      return `${card(e.enemy)} was ${e.killed ? "killed" : "defeated"}`;
    case "subverting":
      return `${card(e.enemy)} is ${e.done} of ${e.of} subverted`;
    case "enemySubverted":
      return `${card(e.enemy)} was subverted`;
    case "enemyDiscarded":
      return `${card(e.enemy)} left`;
    case "gainedHunter":
      return `Every ${getCardDef(e.defId).name} is now a Hunter`;
    case "barloJoined":
      return `Barlo joined ${who(e.rogue)}`;
    case "xp":
      return `${e.reason}: +${e.amount} XP`;
    case "objectiveSettled": {
      const objective = getScenario(state.scenario).objectives.find((o) => o.id === e.objective);
      return `Objective ${e.standing === "done" ? "achieved" : "lost"}: ${objective?.name}`;
    }
    case "gameOver":
      return "The game is over";
    default:
      return null;
  }
}
