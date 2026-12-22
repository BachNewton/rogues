/**
 * Backing out of a test: before the roll, the rogue who chose to start a test
 * on their turn can take that choice back, and the game returns exactly to the
 * moment before it. Built on replay: a game is its setup and its commands, so
 * backing out is dropping the commands from that choice on and replaying the
 * rest. This decides whether the pending test can be backed out of, and how
 * many commands that drops; the client drops them the way it undoes.
 *
 * A test can be backed out of when the testing rogue started it by their own
 * choice on their turn (a basic action, a card's or an item's ability, a
 * location's action), and nothing random or hidden has come out since: no die
 * rolled, no deck shuffled, no card drawn from a face-down pile, no location
 * revealed. Backing out never lets a player see something and take it back.
 */
import type { CommandMark, Game } from "./game.ts";
import type { GameEvent, RogueId, SkillTest, Zone } from "./types.ts";

export interface BackOut {
  /** The rogue whose test it is: only they can back out of it. */
  rogue: RogueId;
  /** How many of the game's last commands backing out drops: the choice that started the test, and everything since. */
  commands: number;
}

/** Piles no one sees into: a card leaving one comes out of hiding. */
function faceDown(zone: Zone): boolean {
  return zone.kind === "deck" || zone.kind === "encounterDeck" || zone.kind === "setAside";
}

/** Whether an event brought out something random or hidden. */
export function reveals(event: GameEvent): boolean {
  switch (event.type) {
    case "rolled":
    case "shuffled":
    case "revealed":
    case "encounterDrawn":
    case "cardCreated":
      return true;
    case "cardMoved":
      return faceDown(event.from);
    default:
      return false;
  }
}

/**
 * Whether a command was the testing rogue choosing to start this test, on the
 * turn prompt or in a window (Silent Boots after a move): the basic action
 * itself, or the card, item or location action the test belongs to.
 */
function startedBy(mark: CommandMark, test: SkillTest): boolean {
  const { option, prompt } = mark;
  if (!option || option.player !== test.rogue) return false;
  if (prompt !== "action" && prompt !== "window") return false;
  const source = test.source;
  if (source === null) {
    return option.kind === "attack" || option.kind === "pickLock" || option.kind === "hide";
  }
  switch (source.kind) {
    case "card":
      return (option.kind === "play" || option.kind === "ability") && option.card === source.card;
    case "location":
      return option.kind === "locationAction" && option.cell === source.cell;
    case "rogue":
      return false;
  }
}

/** Whether the pending test can be backed out of, and how; null when it can't. */
export function backOut(game: Game): BackOut | null {
  const { state, marks } = game;
  const prompt = state.pending;
  if (state.phase !== "turns" || prompt?.kind !== "test") return null;
  if (prompt.trigger?.kind !== "beforeTest") return null;
  const test = prompt.trigger.test;
  if (test.rogue !== state.activeRogue || test.dice !== null) return null;

  // The command during which the test started.
  const started = state.log.findLastIndex((e) => e.type === "testStarted" && e.test.id === test.id);
  let at = marks.findLastIndex((m) => m.log <= started);
  // Step back over the rogue's answers to what the effect asked before its test (which enemy, which stat).
  while (
    at > 0 &&
    marks[at]?.option?.kind === "choice" &&
    marks[at]?.option?.player === test.rogue
  ) {
    at--;
  }
  const choice = marks[at];
  if (started < 0 || !choice || !startedBy(choice, test)) return null;

  const since = marks.slice(at);
  if (since.some((m) => m.option === null)) return null; // a debug change
  if (state.rng !== choice.rng || state.log.slice(choice.log).some(reveals)) return null;
  return { rogue: test.rogue, commands: since.length };
}
