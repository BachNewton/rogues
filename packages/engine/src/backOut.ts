/**
 * Backing out of an action still being built up to. A rogue commits when they
 * take a definitive action: put a card into play, move, draw, or roll. Until
 * then every prompt that follows their own choice on their turn (which room,
 * which enemy, which stat, which cards, the test waiting for its roll) can be
 * backed out of, and the game returns exactly to the moment before the choice.
 * Built on replay: a game is its setup and its commands, so backing out is
 * dropping the commands from that choice on and replaying the rest. This
 * decides whether the pending prompt can be backed out of, how many commands
 * that drops, and what it gives back (`heldCosts`); the client drops them the
 * way it undoes.
 *
 * It can be when all that has happened since the choice is the rogue paying
 * for it, saying what it is about, and adding to its test. Anything else is an
 * effect, which is final: a die rolled, a card drawn, a room revealed, a move,
 * a lock removed. So is another rogue's answer: nobody takes back what someone
 * else has done.
 */
import { findAbility } from "./engine/play.ts";
import { getRogue } from "./engine/state.ts";
import type { CommandMark, Game } from "./game.ts";
import type { GameEvent, OptionKind, RogueId, Uid, Zone } from "./types.ts";

export interface BackOut {
  /** The rogue whose action it is: only they can back out of it. */
  rogue: RogueId;
  /** How many of the game's last commands backing out drops: the choice that started the action, and everything since. */
  commands: number;
}

/**
 * What an action still being built up to costs, all of which backing out gives
 * back. The state has it paid already; it is held, not spent, for as long as
 * the rogue can back out.
 */
export interface HeldCosts {
  rogue: RogueId;
  /** How many events the log had before the choice: what tells one action from the next. */
  since: number;
  /** Actions of their turn. */
  actions: number;
  /** Actions of their turn that only an event can spend (Whisper), apart from `actions`. */
  eventActions: number;
  gear: number;
  /** Items in play used for it, each once: the uses spent, and whether it was exhausted. */
  items: { card: Uid; uses: number; exhausts: boolean }[];
  /** Cards that go back to their hand: the event played, boosts, a card discarded for one. */
  cards: Uid[];
}

/** Piles no one sees into: a card leaving one comes out of hiding. */
function faceDown(zone: Zone): boolean {
  return zone.kind === "deck" || zone.kind === "threatDeck" || zone.kind === "setAside";
}

/** Whether an event brought out something random or hidden. */
export function reveals(event: GameEvent): boolean {
  switch (event.type) {
    case "rolled":
    case "shuffled":
    case "revealed":
    case "threatDrawn":
    case "cardCreated":
      return true;
    case "cardMoved":
      return faceDown(event.from);
    default:
      return false;
  }
}

/** Whether an event is a rogue paying for an action, or saying what it is, rather than something the action did. */
function buildsUp(event: GameEvent, rogue: RogueId): boolean {
  switch (event.type) {
    case "turnTaken":
    case "actionsSpent":
    case "played":
    case "ability":
    case "testStarted":
      return true;
    case "gear":
      return event.rogue === rogue && event.amount < 0;
    case "cardMoved": {
      // An event played, or a card discarded for a boost. Cool Head goes from the discard pile out of the game.
      const { from, to } = event;
      return (
        (from.kind === "hand" || from.kind === "discard") &&
        (to.kind === "discard" || to.kind === "removed") &&
        from.rogue === rogue
      );
    }
    default:
      return false;
  }
}

/** What a rogue chooses on their turn that can ask more before it takes effect. */
const STARTS: ReadonlySet<OptionKind> = new Set([
  "attack",
  "pickLock",
  "sneak",
  "play",
  "ability",
  "locationAction",
  "enemyAction",
  "dangerAction",
]);

/** The index of the command that chose the action the pending prompt is part of; -1 when it isn't part of one that can be backed out of. */
function choiceBehind(game: Game): number {
  const { state, marks } = game;
  const prompt = state.pending;
  const rogue = state.activeRogue;
  if (state.phase !== "turns" || rogue === null) return -1;
  if (prompt?.kind === "test") {
    if (prompt.trigger?.kind !== "beforeTest" || prompt.trigger.test.rogue !== rogue) return -1;
  } else if (prompt?.kind !== "choice" || prompt.players.some((id) => id !== rogue)) return -1;

  // Back over what the rogue has answered since: the action's own questions, and boosts to its test.
  let at = marks.length - 1;
  const theirs = (mark: CommandMark | undefined) => mark?.option?.player === rogue;
  while (theirs(marks[at]) && (marks[at]?.prompt === "choice" || marks[at]?.prompt === "test")) {
    at--;
  }
  const choice = marks[at];
  if (!choice?.option || !theirs(choice) || !STARTS.has(choice.option.kind)) return -1;
  if (state.rng !== choice.rng) return -1;
  return state.log.slice(choice.log).every((e) => buildsUp(e, rogue)) ? at : -1;
}

/** Whether the pending prompt can be backed out of, and how; null when it can't. */
export function backOut(game: Game): BackOut | null {
  const at = choiceBehind(game);
  const rogue = game.state.activeRogue;
  return at < 0 || rogue === null ? null : { rogue, commands: game.marks.length - at };
}

/** What backing out of the pending prompt would give back; null when it can't be backed out of. */
export function heldCosts(game: Game): HeldCosts | null {
  const { state, marks } = game;
  const choice = marks[choiceBehind(game)];
  const rogue = state.activeRogue;
  if (!choice || rogue === null) return null;
  const held: HeldCosts = {
    rogue,
    since: choice.log,
    actions: 0,
    eventActions: 0,
    gear: 0,
    items: [],
    cards: [],
  };
  for (const e of state.log.slice(choice.log)) {
    if (e.type === "actionsSpent") held[e.eventOnly ? "eventActions" : "actions"] += e.amount;
    else if (e.type === "gear") held.gear -= e.amount;
    else if (e.type === "cardMoved" && e.from.kind === "hand") held.cards.push(e.card);
    else if (e.type === "ability") {
      const ability = findAbility(state, e.card, e.ability);
      const item = getRogue(state, rogue).inPlay.find((c) => c.uid === e.card);
      // A card without uses spends none, whatever its ability says (Varick's Silver Sword).
      const uses = ability.spendUse && item?.usesLeft != null ? 1 : 0;
      const exhausts = ability.exhaust === true;
      // Each item is listed once, however many times it was used: one that doesn't exhaust could be used again.
      const before = held.items.find((i) => i.card === e.card);
      if (before) {
        before.uses += uses;
        before.exhausts ||= exhausts;
      } else held.items.push({ card: e.card, uses, exhausts });
    }
  }
  return held;
}
