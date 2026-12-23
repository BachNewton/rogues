/**
 * What the player is weighing: the option a click, or a confirm, would choose
 * where their pointer or cursor is now. The "now" box shows what it would
 * roll before they commit (`view/proposal.ts`), and the other players see the
 * same (`net/attention.ts`). Pointing commits to nothing.
 */
import type { GameState, Option, RogueId, Uid } from "@rogues/engine";
import { roomPointedAt, viewedRogue } from "../game/describe.ts";
import type { LastResult } from "../game/lastResult.ts";
import { drawOption } from "../game/options.ts";
import {
  cardUnder,
  clickedOption,
  isModal,
  markOption,
  openOptions,
  panelEntries,
  sheetOption,
} from "./menuModel.ts";
import type { UiStore } from "./store.ts";

export type WeighingUi = Pick<
  UiStore,
  | "hover"
  | "over"
  | "pointing"
  | "dragging"
  | "menu"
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
  lastResult: LastResult | null;
  seats: readonly RogueId[];
}

/** The option the player is weighing; null when they're on nothing a click would choose. */
export function weighedOption(game: WeighingGame, ui: WeighingUi): Option | null {
  const { state, seats } = game;
  const prompt = state.pending;
  if (game.step !== null || !prompt || state.result) return null;
  // A pointer left resting where it was when a roll came in isn't asking about anything: the result shows until it moves.
  if (game.lastResult && ui.pointing === null) return null;
  const viewed = viewedRogue(state, { held: seats, picked: ui.viewRogue, last: ui.shownRogue });
  const card = (uid: Uid) => (markOption(state, uid) ? null : clickedOption(state, uid));
  const ability = () => (viewed ? sheetOption(state, viewed.id) : null);
  const deck = () => drawOption(prompt, viewed?.id);

  if (ui.dragging) {
    const { uid, over } = ui.dragging;
    if (uid === null) return deck();
    // Over the discard pile, letting go scraps it.
    return over === "discard" ? null : card(uid);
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
    if (!isModal(state) && ui.menu)
      return ui.menu.kind === "rogue" ? null : (openOptions(state, ui.menu)[ui.menuIndex] ?? null);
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
