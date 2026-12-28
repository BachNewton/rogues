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
  zoneOf,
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
  | { kind: "action"; action: BasicAction }
  /** The acting rogue's piece, to move them. */
  | { kind: "rogue"; rogue: RogueId }
  /** The deck's top card, face down, to draw it. */
  | { kind: "deck" };

/** Where a thing can go. */
export type Place =
  | { at: "enemy"; enemy: Uid }
  | { at: "cell"; cell: CellId }
  /** Among the cards in play. */
  | { at: "table" }
  /** The discard pile: scrapping it. */
  | { at: "discard" }
  | { at: "hand" }
  /** Anywhere on the map, or the "now" box: it is played, and isn't aimed at anything there. */
  | { at: "play" };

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

/** Where a card's play goes: to each answer it asks for on the map, to what its roll is about, or just into play. */
function cardTargets({ state, previews, asks }: ActingGame, uid: Uid): Target[] {
  const option = playOption(state, uid);
  if (!option) return [];
  const one = (place: Place): Target[] => [{ key: option.id, place, option, answer: null }];
  const def = getCardDef(state.cards[uid]?.defId ?? "");
  if (option.kind === "play" && def.category === "player" && def.type !== "event")
    return one({ at: "table" });
  // While something waits for an answer, a card answers that, wherever it is let go.
  if (state.pending?.kind !== "action") return one({ at: "play" });
  const aimed = asks(option).flatMap((answer): Target[] => {
    const place = onMap(answer);
    return place ? [{ key: `${option.id}>${answer.id}`, place, option, answer }] : [];
  });
  if (aimed.length > 0) return aimed;
  const preview = previews(option);
  const place = preview?.kind === "test" ? onMap(against(preview.test)) : null;
  return one(place ?? { at: "play" });
}

/** What a roll is made against: its enemy, else its room. */
function against({ enemy, cell }: { enemy?: Uid | null; cell?: CellId | null }): {
  enemy?: Uid;
  cell?: CellId;
} {
  if (enemy !== undefined && enemy !== null) return { enemy };
  return cell ? { cell } : {};
}

/** Every place a thing can go now; none when it can't be picked up. */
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
      return target(sheetOption(state, source.rogue), { at: "play" });
    case "deck":
      return target(drawOption(prompt, prompt.players[0]), { at: "hand" });
    case "rogue":
      return prompt.options
        .filter((o) => o.kind === "move" && o.player === source.rogue)
        .flatMap((o) => target(o, onMap(o)));
    case "action": {
      const here = state.rogues.find((r) => r.id === prompt.players[0])?.location;
      return prompt.options
        .filter((o) => o.kind === source.action)
        .flatMap((o) => target(o, onMap(o) ?? (here ? { at: "cell", cell: here } : null)));
    }
  }
}

/** What in the game stops a thing being done, room by room, while it could be done but for that. */
export function stopsOf({ state }: Pick<ActingGame, "state">, source: Source): ActionStop[] {
  const rogue = state.pending?.kind === "action" ? state.pending.players[0] : undefined;
  if (rogue === undefined || (source.kind !== "rogue" && source.kind !== "action")) return [];
  if (source.kind === "rogue" && source.rogue !== rogue) return [];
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

/** How a place is marked while something is picked up: it can go there, or it's over it now. */
export type Aim = "can" | "over" | null;

export function aimAt(taken: Taken | null, is: (place: Place) => boolean): Aim {
  const at = taken?.targets.filter((t) => is(t.place)) ?? [];
  if (at.length === 0) return null;
  return at.some((t) => t.key === taken?.over) ? "over" : "can";
}

/** What pressing a thing that is held up again would do, in words; null when that does nothing, or it's over a place to go. */
export function againWords(taken: Taken | null, source: Source): string | null {
  if (taken?.how !== "click" || taken.over !== null || !sameSource(taken.source, source))
    return null;
  const only = onlyTarget(taken);
  if (!only) return null;
  switch (source.kind) {
    case "action":
      return { attack: "attack", pickLock: "pick it", sneak: "sneak" }[source.action];
    case "deck":
      return "draw it";
    case "ability":
      return "use it";
    default:
      if (only.place.at === "table") return "put it in play";
      return only.option.kind === "ability" ? "use it" : "play it";
  }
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

/** Whether a card is still where it was picked up: one that has gone can't be held. */
export function stillThere({ state }: Pick<ActingGame, "state">, source: Source): boolean {
  if (source.kind !== "card") return true;
  const zone = zoneOf(state, source.card).kind;
  return zone === "hand" || zone === "inPlay";
}
