/**
 * What the player is weighing: the option a click, or a confirm, would choose
 * where their pointer or cursor is now. The "now" box shows what it would
 * roll before they commit (`view/proposal.ts`). The other players see only what
 * they are on, marked where it is (`net/attention.ts`). Pointing commits to
 * nothing.
 */
import type { GameState, Option, RogueId, Uid } from "@rogues/engine";
import { roomPointedAt, viewedRogue } from "../game/describe.ts";
import { drawOption } from "../game/options.ts";
import { aimedTarget } from "./acting.ts";
import {
  cardOption,
  cardUnder,
  isModal,
  markOption,
  panelEntries,
  sheetOption,
} from "./menuModel.ts";
import type { UiStore } from "./store.ts";

export type WeighingUi = Pick<
  UiStore,
  | "hover"
  | "over"
  | "pointing"
  | "taken"
  | "menuIndex"
  | "cursor"
  | "cursorVisible"
  | "viewRogue"
  | "shownRogue"
>;

/** The game as the screen shows it, and what this player holds in it. */
export interface WeighingGame {
  state: GameState;
  /** A step the rules played on their own is on screen: nothing is theirs to weigh. */
  step: unknown;
  /** What the last command came to, resting on screen. */
  rest: unknown;
  seats: readonly RogueId[];
}

/** The option the player is weighing; null when they're on nothing a click would choose. */
export function weighedOption(game: WeighingGame, ui: WeighingUi): Option | null {
  const { state, seats } = game;
  const prompt = state.pending;
  if (game.step !== null || !prompt || state.result) return null;
  // A pointer left where it was when something came to rest isn't asking about anything: that shows until it moves.
  if (game.rest && ui.pointing === null) return null;
  const viewed = viewedRogue(state, { held: seats, picked: ui.viewRogue, last: ui.shownRogue });
  const card = (uid: Uid) => (markOption(state, uid) ? null : cardOption(state, uid));
  const ability = () => (viewed ? sheetOption(state, viewed.id) : null);
  const deck = () => drawOption(prompt, viewed?.id);

  if (ui.taken) {
    // Scrapping rolls nothing, and says what it gives on the pile.
    const aimed = aimedTarget(ui.taken);
    if (aimed) return aimed.place.at === "discard" ? null : aimed.option;
    // Held up with several places to go: a card's option asks which, and says what each would roll.
    return ui.taken.source.kind === "card" ? card(ui.taken.source.card) : null;
  }

  const byPointer = (): Option | null => {
    if (ui.over !== null) {
      const on = prompt.options.find((o) => o.id === ui.over);
      if (on) return on;
    }
    const at = ui.hover;
    switch (at?.kind) {
      case "card":
        return card(at.card);
      case "ability":
        return ability();
      case "pile":
        return at.pile === "deck" ? deck() : null;
      case "enemy":
      case "location": {
        if (prompt.kind !== "choice") return null;
        // An enemy the choice doesn't pick lets a click through to its room.
        const enemy = at.kind === "enemy" && prompt.options.find((o) => o.enemy === at.enemy);
        const cell = roomPointedAt(state, at);
        return enemy || (prompt.options.find((o) => o.cell === cell) ?? null);
      }
      default:
        return null;
    }
  };

  const byCursor = (): Option | null => {
    if (!ui.cursorVisible) return null;
    const { cursor } = ui;
    const uid = cardUnder(cursor, viewed);
    if (uid !== null) return card(uid);
    if (cursor.zone === "sheet") return ability();
    if (cursor.zone === "pile") return cursor.pile === "deck" ? deck() : null;
    if (cursor.zone !== "map" || !isModal(state)) return null;
    const entry = panelEntries(state, viewed?.id ?? null, seats)[ui.menuIndex];
    return entry?.kind === "option" ? entry.option : null;
  };

  // Whichever they used last.
  return ui.pointing === "cursor" && ui.cursorVisible ? byCursor() : (byPointer() ?? byCursor());
}
