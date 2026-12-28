/**
 * How a player acts: they pick up what they act with (a card, one of the basic
 * actions, their rogue's piece, the deck's top card) and put it where it goes.
 * Dragged, it goes where it is let go. Clicked, it is held up (`Taken`) with
 * every place it can go lit; a click on one of them, or a second click on the
 * thing itself when there is only one, does it. The keyboard's cursor holds it
 * up and picks a place the same way.
 *
 * Where a thing can go comes from the engine's options and what each of them
 * asks next (`optionAsks`): a card that asks which room is put on the room, and
 * so answers as it is played. Pure, but for `take`, `putDown` and `commit`.
 */
import {
  type ActionStop,
  actionStops,
  type CellId,
  type GameState,
  getCardDef,
  type Option,
  type RogueId,
  turnLeft,
  type Uid,
} from "@rogues/engine";
import type { OnScreen } from "../game/onScreen.ts";
import { drawOption, scrapOption } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import type { BasicAction } from "./basicActions.ts";
import { playOption, sheetOption } from "./menuModel.ts";
import { useUi } from "./store.ts";

/** What can be picked up. */
export type Source =
  | { kind: "card"; card: Uid }
  /** A rogue's own ability, among their cards in play (Falo's). */
  | { kind: "ability"; rogue: RogueId }
  /** One of a rogue's basic actions. */
  | { kind: "action"; rogue: RogueId; action: BasicAction }
  /** The acting rogue's piece, to move them. */
  | { kind: "rogue"; rogue: RogueId }
  /** The top card of a rogue's deck, face down, to draw it. */
  | { kind: "deck"; rogue: RogueId };

/** Where a thing can go. */
export type Place =
  | { at: "enemy"; enemy: Uid }
  | { at: "cell"; cell: CellId }
  /** Among the cards in play. */
  | { at: "table" }
  /** The discard pile: scrapping it. */
  | { at: "discard" }
  | { at: "hand" }
  /** The "now" box, which asks something: it answers that. */
  | { at: "now" }
  /** Anywhere on the map: it is played, and isn't aimed at anything there. */
  | { at: "map" };

/** One place it can go, and what putting it there chooses. */
export interface Target {
  /** Which it is, among the places of one thing. */
  key: string;
  place: Place;
  option: Option;
  /** The answer it gives to what `option` asks next, when the place is that answer. */
  answer: Option | null;
}

/** What the player has picked up. */
export interface Taken {
  source: Source;
  targets: Target[];
  /** Held on the pointer, or held up by a click or the keyboard. */
  how: "drag" | "click";
  /** The target the pointer or the keyboard is on, by its key. */
  over: string | null;
}

type ActingGame = Pick<OnScreen, "state" | "previews" | "asks">;

function onMap({ enemy, cell }: Pick<Option, "enemy" | "cell">): Place | null {
  if (enemy !== undefined) return { at: "enemy", enemy };
  return cell === undefined ? null : { at: "cell", cell };
}

/** Where what is aimed at nothing goes: what waits for an answer is in the "now" box, and a card answers it there. */
const played = (state: GameState): Place => ({
  at: state.pending?.kind === "action" ? "map" : "now",
});

/** Where a card's play goes: to each answer it asks for on the map, to what its roll is about, or just into play. */
function cardTargets({ state, previews, asks }: ActingGame, uid: Uid): Target[] {
  const option = playOption(state, uid);
  if (!option) return [];
  const one = (place: Place): Target[] => [{ key: option.id, place, option, answer: null }];
  const def = getCardDef(state.cards[uid]?.defId ?? "");
  if (option.kind === "play" && def.category === "player" && def.type !== "event")
    return one({ at: "table" });
  if (state.pending?.kind !== "action") return one(played(state));
  const aimed = asks(option).flatMap((answer): Target[] => {
    const place = onMap(answer);
    return place ? [{ key: `${option.id}>${answer.id}`, place, option, answer }] : [];
  });
  if (aimed.length > 0) return aimed;
  const preview = previews(option);
  const place = preview?.kind === "test" ? onMap(against(preview.test)) : null;
  return one(place ?? played(state));
}

/** What a roll is made against: its enemy, else its room. */
function against({ enemy, cell }: { enemy?: Uid | null; cell?: CellId | null }): {
  enemy?: Uid;
  cell?: CellId;
} {
  if (enemy !== undefined && enemy !== null) return { enemy };
  return cell ? { cell } : {};
}

/**
 * Every place a thing can go now; none when it can't be picked up. A thing is
 * its rogue's: another rogue's turn gives it nowhere to go. The band dims a
 * deck or an action by this too, so one that is dimmed can't act.
 */
export function targetsOf(game: ActingGame, source: Source): Target[] {
  const { state } = game;
  const prompt = state.pending;
  if (!prompt) return [];
  const target = (option: Option | null, place: Place | null): Target[] =>
    option && place ? [{ key: option.id, place, option, answer: null }] : [];
  switch (source.kind) {
    case "card":
      return [
        ...cardTargets(game, source.card),
        ...target(scrapOption(prompt, source.card), { at: "discard" }),
      ];
    case "ability":
      return target(sheetOption(state, source.rogue), played(state));
    case "deck":
      return target(drawOption(prompt, source.rogue), { at: "hand" });
    case "rogue":
      return prompt.options
        .filter((o) => o.kind === "move" && o.player === source.rogue)
        .flatMap((o) => target(o, onMap(o)));
    case "action": {
      const here = state.rogues.find((r) => r.id === source.rogue)?.location;
      return prompt.options
        .filter((o) => o.kind === source.action && o.player === source.rogue)
        .flatMap((o) => target(o, onMap(o) ?? (here ? { at: "cell", cell: here } : null)));
    }
  }
}

/** What in the game stops a thing being done, room by room, while it could be done but for that. */
export function stopsOf({ state }: Pick<ActingGame, "state">, source: Source): ActionStop[] {
  const rogue = state.pending?.kind === "action" ? state.pending.players[0] : undefined;
  if (rogue === undefined || (source.kind !== "rogue" && source.kind !== "action")) return [];
  if (source.rogue !== rogue) return [];
  const action = source.kind === "rogue" ? "move" : source.action;
  return actionStops(state, rogue).filter((s) => s.action === action);
}

/** Whether a thing can be picked up: it has somewhere to go, or it's a piece that something keeps where it is, which its rooms then show. */
export function canTake(game: ActingGame, source: Source): boolean {
  return (
    targetsOf(game, source).length > 0 ||
    (source.kind === "rogue" && stopsOf(game, source).length > 0)
  );
}

export function sameSource(a: Source | undefined, b: Source): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The one thing something can be done to, when there is only one: clicking it again does it. Never where a piece moves, which is a room's to say, nor scrapping. */
export function onlyTarget({ source, targets }: Taken): Target | null {
  if (source.kind === "rogue") return null;
  const real = targets.filter((t) => t.place.at !== "discard");
  return real.length === 1 ? (real[0] ?? null) : null;
}

/** The target the player is on: the one pointed at, or the only one there is. */
export function aimedTarget(taken: Taken | null): Target | null {
  if (!taken) return null;
  return taken.targets.find((t) => t.key === taken.over) ?? onlyTarget(taken);
}

/** How a place is marked while something is picked up: it goes there, or it's over it now. A dashed edge means nothing else while something is held. */
export type Aim = "can" | "over" | null;

export function aimAt(taken: Taken | null, is: (place: Place) => boolean): Aim {
  const at = taken?.targets.filter((t) => is(t.place)) ?? [];
  if (at.length === 0) return null;
  if (at.some((t) => t.key === taken?.over)) return "over";
  // Scrapping isn't what a card that has another place to go is for: the pile says what it gives, and is marked only once the card is over it.
  const scrapOnly = taken?.targets.every(({ place }) => place.at === "discard");
  return scrapOnly || at.some(({ place }) => place.at !== "discard") ? "can" : null;
}

/** Whether a rogue's turn can end with nothing lost: no actions left, or nothing left to do with them. */
export function turnDone(state: GameState, id: RogueId): boolean {
  const rogue = state.rogues.find((r) => r.id === id);
  if (!rogue) return false;
  return rogue.actionsLeft + rogue.eventActionsLeft === 0 || turnLeft(state, id).onlyEndTurn;
}

// ---- Doing it, in the live game

/** Picks a thing up; false when it can't be. */
export function take(source: Source, how: Taken["how"], by: "pointer" | "cursor"): boolean {
  const game = useGame.getState();
  if (!canTake(game, source)) return false;
  useUi.getState().setTaken({ source, targets: targetsOf(game, source), how, over: null }, by);
  return true;
}

/** Puts back what was picked up; it costs nothing. */
export function putDown(): void {
  useUi.getState().setTaken(null);
}

/** Does it: chooses the option, and gives the answer it asks for next when the target is that answer. */
export function commit({ option, answer }: Target): void {
  putDown();
  useUi.setState({ over: null });
  useGame.getState().choose(option);
  const next = useGame.getState().game.state.pending;
  const same = answer && next?.kind === "choice" && next.options.find((o) => o.id === answer.id);
  if (same) useGame.getState().choose(same);
}

/** Moves the keyboard's aim to the next target, or the one before. */
export function aimNext(delta: 1 | -1): void {
  const { taken, setTaken } = useUi.getState();
  if (!taken || taken.targets.length === 0) return;
  const at = taken.targets.findIndex((t) => t.key === taken.over);
  const n = taken.targets.length;
  const next = taken.targets[at < 0 ? (delta > 0 ? 0 : n - 1) : (at + delta + n) % n];
  setTaken({ ...taken, over: next?.key ?? null }, "cursor");
}
