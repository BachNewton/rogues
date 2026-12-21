/**
 * Every input device turns its presses into these intents, so keyboard, gamepad
 * and the on-screen controls all drive the game the same way.
 */
import type { CellId, Uid } from "@rogues/engine";
import { stateOfCard } from "../game/cardStatus.ts";
import { canView, viewedRogue } from "../game/describe.ts";
import { generalOptions } from "../game/options.ts";
import { useGame } from "../game/store.ts";
import { focusCamera, panCamera, zoomCamera } from "../ui/camera.ts";
import { cardUnder, isModal, openOptions, panelEntries, sheetOption } from "../ui/menuModel.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { useUi } from "../ui/store.ts";
import { openSystemMenu, runSystemItem, systemItems } from "../ui/systemMenu.ts";
import { startTeam, teamChoices, toggleTeamRogue } from "../ui/team.ts";
import { activateCard, openCardMenu } from "../view/cardActions.ts";
import { cellCenter, cellInDirection } from "../view/geometry.ts";
import { rogueMenuActions, rogueMenuData } from "../view/RogueMenu.tsx";
import { viewerOf } from "../view/scene.ts";
import { runTitleItem, TITLE_ITEMS } from "../view/Title.tsx";

export type Direction = "up" | "down" | "left" | "right";

export type Intent =
  | { type: "move"; dir: Direction }
  | { type: "confirm" }
  | { type: "back" }
  /** Pans the map by a distance in screen pixels; a held key or stick sends one a frame. */
  | { type: "pan"; dx: number; dy: number }
  /** Zooms the map by a factor, about the middle of the screen. */
  | { type: "zoom"; factor: number }
  | { type: "hand"; delta: number }
  /** Brings the next or previous rogue the player holds on screen, in seat order. */
  | { type: "rogue"; delta: number }
  | { type: "endTurn" }
  | { type: "draw" }
  | { type: "debug" }
  | { type: "log" }
  /** Opens the menu of the card under the cursor: what it is, and what else it can do (such as scrapping it). */
  | { type: "cardMenu" }
  /** Opens the game menu, or closes it if it's open, whatever else is on screen. */
  | { type: "systemMenu" };

/**
 * The game menu sits over everything: while it's open, no intent reaches the game.
 * Back closes it from any screen: its screens are decisions, not a stack to step
 * back through.
 */
function dispatchSystem(intent: Intent): void {
  const ui = useUi.getState();
  if (intent.type === "back") {
    ui.setSystem(null);
    return;
  }
  if (ui.system !== "menu") return;
  const items = systemItems();
  if (intent.type === "move" && (intent.dir === "up" || intent.dir === "down")) {
    const step = intent.dir === "up" ? -1 : 1;
    ui.setSystemIndex((ui.systemIndex + step + items.length) % items.length);
    return;
  }
  if (intent.type === "confirm") {
    const item = items[ui.systemIndex];
    if (item) runSystemItem(item.id);
  }
}

/**
 * Choosing the team: left and right step through the rogues, down goes to
 * Start and up comes back to the rogue it left; confirm adds the rogue under
 * the cursor or takes them out, or presses Start.
 */
function dispatchTeam(intent: Intent): void {
  const ui = useUi.getState();
  const choices = teamChoices();
  const start = choices.length;
  const at = ui.titleIndex;
  if (intent.type === "move") {
    if (at === start) {
      if (intent.dir === "up") ui.setTitleIndex(ui.teamTile);
    } else if (intent.dir === "down") {
      ui.setTeamTile(at);
      ui.setTitleIndex(start);
    } else if (intent.dir === "left" || intent.dir === "right") {
      const step = intent.dir === "left" ? -1 : 1;
      ui.setTitleIndex((at + step + start) % start);
    }
    return;
  }
  if (intent.type === "confirm") {
    const rogue = choices[at];
    if (rogue) toggleTeamRogue(rogue);
    else startTeam();
  }
}

/** The title screen: no game is on screen, so no intent reaches one. Back and Esc leave the team or the list of games. */
function dispatchTitle(intent: Intent): void {
  const ui = useUi.getState();
  if (ui.title !== "menu" && (intent.type === "back" || intent.type === "systemMenu")) {
    ui.setTitle("menu");
    return;
  }
  if (ui.title === "team") {
    dispatchTeam(intent);
    return;
  }
  if (ui.title === "join") return;
  if (intent.type === "move" && (intent.dir === "up" || intent.dir === "down")) {
    const step = intent.dir === "up" ? -1 : 1;
    ui.setTitleIndex((ui.titleIndex + step + TITLE_ITEMS.length) % TITLE_ITEMS.length);
    return;
  }
  if (intent.type === "confirm") {
    const item = TITLE_ITEMS[ui.titleIndex];
    if (item) runTitleItem(item.id);
  }
}

export function dispatch(intent: Intent): void {
  const ui = useUi.getState();
  const { state, seats, source } = useGame.getState();

  if (source === "none") {
    dispatchTitle(intent);
    return;
  }
  if (intent.type === "systemMenu") {
    if (ui.system) ui.setSystem(null);
    else openSystemMenu();
    return;
  }
  if (ui.system) {
    dispatchSystem(intent);
    return;
  }
  if (intent.type === "debug") {
    ui.toggleDebug();
    return;
  }
  if (intent.type === "log") {
    ui.toggleLog();
    return;
  }
  if (ui.debugOpen) {
    if (intent.type === "back") ui.toggleDebug();
    return;
  }
  // The log stays open while the game is played: back closes it only once it
  // has nothing else to close or put away.
  const closeLog = () => {
    if (ui.logOpen) ui.toggleLog();
  };
  if (state.result) {
    if (intent.type === "back") closeLog();
    return;
  }

  if (intent.type === "pan") {
    panCamera(intent.dx, intent.dy);
    return;
  }
  if (intent.type === "zoom") {
    zoomCamera(intent.factor, { x: ui.viewport.width / 2, y: ui.viewport.height / 2 });
    return;
  }

  const viewed = viewedRogue(state, viewerOf({ seats, ui }));
  const hand = viewed?.hand ?? [];
  const table = viewed?.inPlay ?? [];
  const cursor = ui.cursor;
  const cardAt = cardUnder(cursor, viewed);
  const sheet = viewed ? sheetOption(state, viewed.id) : null;
  const ring = { hand: hand.length, table: table.length, sheet: sheet !== null };
  const onRing = cardAt !== null || (cursor.zone === "sheet" && sheet !== null);

  // A rogue's menu can be open whatever is waiting: back closes it, and the
  // arrows and Enter (d-pad and A) work its buttons, as in a room's menu.
  if (ui.menu?.kind === "rogue") {
    const rogue = ui.menu.rogue;
    if (intent.type === "back") {
      ui.closeMenu();
      return;
    }
    const scene = { state, lastResult: null, ui, seats, online: null, canBackOut: false };
    const menu = rogueMenuData(scene, rogue, viewed?.id ?? null);
    const actions = menu ? rogueMenuActions(menu) : [];
    if (intent.type === "move" && (intent.dir === "up" || intent.dir === "down")) {
      if (actions.length > 0) {
        const step = intent.dir === "up" ? -1 : 1;
        const from = ui.cursorVisible ? ui.menuIndex : intent.dir === "up" ? 0 : -1;
        ui.setMenuIndex((from + step + actions.length) % actions.length);
      }
      useUi.setState({ cursorVisible: true });
      return;
    }
    if (intent.type === "confirm" && ui.cursorVisible) {
      const action = actions[ui.menuIndex];
      if (action) runRogueAction(rogue, action);
      return;
    }
  }

  // [ and ] step through the rogues the player holds that can come on screen now.
  if (intent.type === "rogue") {
    if (!viewed) return;
    const ids = state.rogues
      .filter((r) => r.id === viewed.id || canView(state, seats, r.id))
      .map((r) => r.id);
    const next = ids[(ids.indexOf(viewed.id) + intent.delta + ids.length) % ids.length];
    if (next && next !== viewed.id) ui.setViewRogue(next);
    return;
  }

  // Q/E (LB/RB) step through the hand, then the table, then the sheet when it can be used, in one ring.
  if (intent.type === "hand") {
    stepRing(intent.delta, ring);
    return;
  }
  if (intent.type === "cardMenu") {
    if (cardAt !== null) openCardMenu(cardAt);
    return;
  }

  // A window, test or choice is answered in the Resolution panel, or by playing a lit card.
  if (isModal(state)) {
    const entries = panelEntries(state, viewed?.id ?? null, seats);
    if (intent.type === "move" && (intent.dir === "up" || intent.dir === "down")) {
      if (onRing) leaveCards(viewed?.location);
      if (entries.length > 0) {
        const step = intent.dir === "up" ? -1 : 1;
        ui.setMenuIndex((ui.menuIndex + step + entries.length) % entries.length);
      }
      useUi.setState({ cursorVisible: true });
      return;
    }
    if (intent.type === "move" && onRing) {
      stepRing(intent.dir === "left" ? -1 : 1, ring);
      return;
    }
    if (intent.type === "confirm") {
      if (cursor.zone === "sheet" && sheet) {
        useGame.getState().choose(sheet);
        return;
      }
      // A card under the cursor acts as a click on it does: a lit one is played, any
      // other refuses. While a test waits, though, Enter rolls whatever is focused,
      // unless it's a lit card or another rogue's hand chosen in the panel.
      const roll = state.pending?.options.find((o) => o.kind === "roll");
      if (cardAt !== null && (!roll || stateOfCard(state, cardAt)?.status === "ready")) {
        activateCard(cardAt, cardElement(cardAt));
        return;
      }
      const focused = entries[ui.menuIndex];
      if (focused?.kind === "view") ui.setViewRogue(focused.rogue);
      else if (roll) useGame.getState().choose(roll);
      else if (focused) useGame.getState().choose(focused.option);
      return;
    }
    // Back leaves the cards, and never passes: Pass is a button of its own. Off
    // the cards, it backs out of a test the player chose to start, when the
    // engine allows it (the panel's Back), before it closes the log.
    if (intent.type === "back") {
      if (onRing) leaveCards(viewed?.location);
      else if (useGame.getState().canBackOut) useGame.getState().backOut();
      else closeLog();
    }
    return;
  }

  // An open location or card menu takes the input first.
  const options = openOptions(state, ui.menu);
  if (ui.menu) {
    if (
      intent.type === "move" &&
      (intent.dir === "up" || intent.dir === "down") &&
      options.length > 0
    ) {
      const step = intent.dir === "up" ? -1 : 1;
      ui.setMenuIndex((ui.menuIndex + step + options.length) % options.length);
      useUi.setState({ cursorVisible: true });
      return;
    }
    if (intent.type === "confirm") {
      const option = options[ui.menuIndex];
      if (option) {
        ui.closeMenu();
        useGame.getState().choose(option);
      }
      return;
    }
    if (intent.type === "back") {
      ui.closeMenu();
      return;
    }
  }

  const general = generalOptions(state.pending);
  if (intent.type === "endTurn") {
    const option = general.find((o) => o.kind === "endTurn");
    if (option) useGame.getState().choose(option);
    return;
  }
  if (intent.type === "draw") {
    const option = general.find((o) => o.kind === "draw");
    if (option) useGame.getState().choose(option);
    return;
  }

  if (intent.type === "move") {
    if (cardAt !== null || cursor.zone === "sheet") {
      if (intent.dir === "up") {
        leaveCards(viewed?.location);
        return;
      }
      if (intent.dir === "down") return;
      stepRing(intent.dir === "left" ? -1 : 1, ring);
      return;
    }
    if (!ui.cursorVisible || cursor.zone !== "map") {
      ui.setCursor(cursor);
      return;
    }
    const cells = state.locations.map((l) => l.cell);
    const next = cellInDirection(cells, cursor.cell, intent.dir);
    if (next === cursor.cell && intent.dir === "down" && hand.length > 0) {
      ui.setCursor({ zone: "hand", index: 0 });
      return;
    }
    ui.setCursor({ zone: "map", cell: next });
    focusCamera(cellCenter(next));
    return;
  }
  // A finished test's result in the Resolution panel: confirm picks its Done, the
  // panel's default action, unless the cursor is on a card; back reaches Done too.
  const result = useGame.getState().lastResult;
  if (intent.type === "confirm") {
    if (cardAt !== null) {
      activateCard(cardAt, cardElement(cardAt));
      return;
    }
    if (result) {
      useGame.getState().dismissResult();
      return;
    }
    if (cursor.zone === "map") ui.openMenu({ kind: "cell", cell: cursor.cell });
    return;
  }
  if (intent.type === "back") {
    if (result) useGame.getState().dismissResult();
    else closeLog();
  }
}

function cardElement(uid: Uid): Element | null {
  return document.querySelector(`.r-card[data-uid="${uid}"]`);
}

/**
 * Moves the cursor along the ring of the rogue's things: the hand, then the
 * table, then the sheet when its ability can be used. From off the ring, it
 * enters at the start (or the end, going back).
 */
function stepRing(delta: number, ring: { hand: number; table: number; sheet: boolean }): void {
  const ui = useUi.getState();
  const count = ring.hand + ring.table + (ring.sheet ? 1 : 0);
  if (count === 0) return;
  const cursor = ui.cursor;
  const at =
    cursor.zone === "hand"
      ? cursor.index
      : cursor.zone === "table"
        ? ring.hand + cursor.index
        : cursor.zone === "sheet" && ring.sheet
          ? ring.hand + ring.table
          : -1;
  const next = at < 0 ? (delta > 0 ? 0 : count - 1) : (at + delta + count) % count;
  ui.setCursor(
    next < ring.hand
      ? { zone: "hand", index: next }
      : next < ring.hand + ring.table
        ? { zone: "table", index: next - ring.hand }
        : { zone: "sheet" },
  );
}

/** Takes the cursor off the cards, back to the map at the rogue's room. */
function leaveCards(cell: CellId | null | undefined): void {
  const state = useGame.getState().state;
  useUi.getState().setCursor({ zone: "map", cell: cell ?? state.locations[0]?.cell ?? "B1" });
}
