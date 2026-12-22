/**
 * Every input device turns its presses into these intents, so keyboard, gamepad
 * and the on-screen controls all drive the game the same way.
 */
import type { CellId } from "@rogues/engine";
import { stateOfCard } from "../game/cardStatus.ts";
import { canView, viewedRogue } from "../game/describe.ts";
import { mayBackOut } from "../game/held.ts";
import { generalOptions } from "../game/options.ts";
import { PLAYBACK_GUARD_MS } from "../game/steps.ts";
import { sincePlayback, useGame } from "../game/store.ts";
import { holdSeats, useOnline } from "../net/online.ts";
import { focusCamera, panCamera, zoomCamera } from "../ui/camera.ts";
import { freeArea } from "../ui/freeArea.ts";
import {
  bandRing,
  cardUnder,
  isModal,
  openOptions,
  panelEntries,
  pileAnswersHeld,
  sameCursor,
  sheetOption,
} from "../ui/menuModel.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { leaveGame } from "../ui/rooms.ts";
import { useSettings } from "../ui/settings.ts";
import { type Cursor, useUi } from "../ui/store.ts";
import {
  openReport,
  openSystemMenu,
  REPORT_INDEX,
  runSystemItem,
  SETTINGS,
  systemItems,
} from "../ui/systemMenu.ts";
import { startTeam, teamChoices, teamColumns, toggleTeamRogue } from "../ui/team.ts";
import { activateCard, answerOption } from "../view/cardActions.ts";
import { areaCentre, cellCenter, cellInDirection } from "../view/geometry.ts";
import { unclaimed } from "../view/OnlineMenu.tsx";
import { rogueMenuActions, rogueMenuData } from "../view/RogueMenu.tsx";
import { viewerOf } from "../view/scene.ts";
import { runTitleItem, TITLE_ITEMS } from "../view/Title.tsx";

export type Direction = "up" | "down" | "left" | "right";

export type Intent =
  | { type: "move"; dir: Direction }
  /** `held`: the key or button is being held down, which only runs through the steps on screen. */
  | { type: "confirm"; held?: boolean }
  | { type: "back" }
  /** Pans the map by a distance in screen pixels; a held key or stick sends one a frame. */
  | { type: "pan"; dx: number; dy: number }
  /** Zooms the map by a factor, about the middle of the screen. */
  | { type: "zoom"; factor: number }
  /** Steps the cursor along the band: the piles, the cards in play and in hand, the Look tab. */
  | { type: "hand"; delta: number }
  /** Brings the next or previous rogue the player holds on screen, in seat order. */
  | { type: "rogue"; delta: number }
  | { type: "endTurn" }
  /** Holds the turn: it passes to the next rogue, and comes back later in the round. */
  | { type: "holdTurn" }
  | { type: "draw" }
  | { type: "debug" }
  /** Opens or closes the log. */
  | { type: "log" }
  /** Opens or closes the objectives. */
  | { type: "objectives" }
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
  // Settings: up and down step through the settings, left and right change the one highlighted.
  if (ui.system === "settings") {
    if (intent.type !== "move") return;
    if (intent.dir === "up" || intent.dir === "down") {
      const step = intent.dir === "up" ? -1 : 1;
      ui.setSystemIndex((ui.systemIndex + step + SETTINGS.length) % SETTINGS.length);
    } else if (SETTINGS[ui.systemIndex] === "gameSpeed") {
      useSettings.getState().stepGameSpeed(intent.dir === "left" ? -1 : 1);
    }
    useUi.setState({ cursorVisible: true });
    return;
  }
  // The seats of a game nobody has taken one in yet: confirm takes them all. A held key was meant for Start.
  if (ui.system === "players") {
    const online = useOnline.getState();
    if (intent.type !== "confirm" || intent.held) return;
    if (online.connection === "online" && unclaimed(online))
      holdSeats(useGame.getState().state.rogues.map((r) => r.id));
    return;
  }
  if (ui.system !== "menu") return;
  // The menu's cursor steps through the header's report button, then the items, and round again.
  const items = systemItems();
  const places = items.length + 1;
  if (intent.type === "move" && (intent.dir === "up" || intent.dir === "down")) {
    const step = intent.dir === "up" ? -1 : 1;
    const at = ui.systemIndex - REPORT_INDEX;
    ui.setSystemIndex(((at + step + places) % places) + REPORT_INDEX);
    return;
  }
  if (intent.type === "confirm") {
    if (ui.systemIndex === REPORT_INDEX) {
      openReport();
      return;
    }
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
    const across = teamColumns();
    if (at === start) {
      if (intent.dir === "up") ui.setTitleIndex(ui.teamTile);
    } else if (intent.dir === "up") {
      if (at >= across) ui.setTitleIndex(at - across);
    } else if (intent.dir === "down") {
      // A row down, or to the last tile where the row under is shorter; from the last row, to Start.
      const lastRow = Math.floor(at / across) === Math.floor((start - 1) / across);
      if (lastRow) ui.setTeamTile(at);
      ui.setTitleIndex(lastRow ? start : Math.min(at + across, start - 1));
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

/** The title screen: no game is on screen, so no intent reaches one. Back and Esc leave the team, the list of games, or the question whether to delete one. */
function dispatchTitle(intent: Intent): void {
  const ui = useUi.getState();
  if (ui.deleting && (intent.type === "back" || intent.type === "systemMenu")) {
    ui.setDeleting(null);
    return;
  }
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
  // An out-of-date game shows only its notice, whose one action goes back to the title screen.
  if (useOnline.getState().outdated) {
    if (intent.type === "confirm" || intent.type === "back" || intent.type === "systemMenu")
      leaveGame();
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
  if (intent.type === "log" || intent.type === "objectives") {
    ui.toggleLeftPanel(intent.type);
    return;
  }
  if (ui.debugOpen) {
    if (intent.type === "back") ui.toggleDebug();
    return;
  }
  // A pile's list is over the map: back closes it, and up and down scroll it. While it
  // answers an action being built up to, back is the "now" box's Back, as on any prompt.
  if (ui.pileOpen) {
    if (intent.type === "back") {
      if (pileAnswersHeld(useGame.getState(), ui.pileOpen)) useGame.getState().backOut();
      else ui.togglePile(null);
      return;
    }
    if (intent.type === "move" && (intent.dir === "up" || intent.dir === "down")) {
      scrollPileList(intent.dir === "up" ? -1 : 1);
      return;
    }
  }
  // A step the rules played on their own is on screen: confirm moves on from it
  // once it has been seen (`acknowledge`). Nothing else is confirmed by a held
  // key, nor by a press that comes just as the steps run out, which was meant
  // for the last of them.
  if (intent.type === "confirm") {
    const game = useGame.getState();
    if (game.step) {
      game.acknowledge(intent.held ?? false);
      return;
    }
    if (intent.held || sincePlayback() < PLAYBACK_GUARD_MS) return;
  }
  // The log or the objectives stay open while the game is played: back closes
  // them only once it has nothing else to close or put away.
  const closeLeft = () => {
    if (ui.leftPanel) ui.toggleLeftPanel(ui.leftPanel);
  };
  if (state.result) {
    if (intent.type === "back") closeLeft();
    return;
  }

  if (intent.type === "pan") {
    panCamera(intent.dx, intent.dy);
    return;
  }
  if (intent.type === "zoom") {
    zoomCamera(intent.factor, areaCentre(freeArea(ui.viewport)));
    return;
  }

  const viewed = viewedRogue(state, viewerOf({ seats, ui }));
  const cursor = ui.cursor;
  const cardAt = cardUnder(cursor, viewed);
  const sheet = viewed ? sheetOption(state, viewed.id) : null;
  const ring = bandRing(state, viewed, viewed !== null && seats.includes(viewed.id));
  const onRing = ring.some((at) => sameCursor(at, cursor));

  // A rogue's menu can be open whatever is waiting: back closes it, and the
  // arrows and Enter (d-pad and A) work its buttons, as in a room's menu.
  if (ui.menu?.kind === "rogue") {
    const rogue = ui.menu.rogue;
    if (intent.type === "back") {
      ui.closeMenu();
      return;
    }
    const scene = {
      state,
      step: null,
      lastResult: null,
      ui,
      seats,
      online: null,
      held: null,
      previews: () => null,
    };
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

  // Q/E (LB/RB) step along the band, left to right and round again.
  if (intent.type === "hand") {
    stepRing(intent.delta, ring);
    return;
  }

  // A window, test or choice is answered in the "now" box, or by playing a lit card.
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
      // A pile's list can be opened whatever is waiting: it only shows things.
      if (onRing && confirmPile(cursor)) return;
      // A card under the cursor acts as a click on it does: a lit one is played, any
      // other refuses. While a test waits, though, Enter rolls whatever is focused,
      // unless it's a lit card or another rogue's hand chosen in the "now" box.
      const roll = state.pending?.options.find((o) => o.kind === "roll");
      if (cardAt !== null && (!roll || stateOfCard(state, cardAt)?.status === "ready")) {
        activateCard(cardAt);
        return;
      }
      const focused = entries[ui.menuIndex];
      if (focused?.kind === "view") ui.setViewRogue(focused.rogue);
      else if (roll) useGame.getState().choose(roll);
      else if (focused) answerOption(focused.option);
      return;
    }
    // Back leaves the cards, and never passes: Pass is a button of its own. Off
    // the cards, it backs out of the action being built up to, when the engine
    // allows it (the box's Back), before it closes the log or the objectives.
    if (intent.type === "back") {
      if (onRing) leaveCards(viewed?.location);
      else if (mayBackOut(useGame.getState().held, seats)) useGame.getState().backOut();
      else closeLeft();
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
  if (intent.type === "holdTurn") {
    const option = general.find((o) => o.kind === "hold");
    if (option) useGame.getState().choose(option);
    return;
  }
  if (intent.type === "draw") {
    const option = general.find((o) => o.kind === "draw");
    if (option) useGame.getState().choose(option);
    return;
  }

  if (intent.type === "move") {
    if (onRing) {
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
    // Down from the map's lowest room steps onto the band.
    if (next === cursor.cell && intent.dir === "down") {
      stepRing(1, ring);
      return;
    }
    ui.setCursor({ zone: "map", cell: next });
    focusCamera(cellCenter(next));
    return;
  }
  // A finished test's result in the "now" box: confirm picks its Done, the box's
  // default action, unless the cursor is on something in the band; back reaches Done too.
  const result = useGame.getState().lastResult;
  if (intent.type === "confirm") {
    if (cardAt !== null) {
      activateCard(cardAt);
      return;
    }
    if (cursor.zone === "sheet" && sheet) {
      useGame.getState().choose(sheet);
      return;
    }
    if (onRing && confirmPile(cursor)) return;
    // The deck draws, when the engine offers it; otherwise pressing it does nothing.
    if (onRing && cursor.zone === "pile") {
      const draw = general.find((o) => o.kind === "draw");
      if (draw) useGame.getState().choose(draw);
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
    else closeLeft();
  }
}

/** Confirm on the discard pile or the deck's Look tab: opens that pile's list, or closes it. False for anything else. */
function confirmPile(cursor: Cursor): boolean {
  const ui = useUi.getState();
  if (cursor.zone === "look") ui.togglePile("deck");
  else if (cursor.zone === "pile" && cursor.pile === "discard") ui.togglePile("discard");
  else return false;
  return true;
}

/** Scrolls the open pile's list by most of what's in view. */
function scrollPileList(direction: number): void {
  const list = document.querySelector?.(".r-viewer-scroll");
  list?.scrollBy({ top: direction * list.clientHeight * 0.8, behavior: "smooth" });
}

/**
 * Moves the cursor along the band (`bandRing`), round and round. From off the
 * band it steps onto the hand: its first card, or its last going back; onto
 * the deck when the hand is empty.
 */
function stepRing(delta: number, ring: Cursor[]): void {
  const ui = useUi.getState();
  const at = ring.findIndex((c) => sameCursor(c, ui.cursor));
  if (at >= 0) {
    const next = ring[(at + delta + ring.length) % ring.length];
    if (next) ui.setCursor(next);
    return;
  }
  const hand = ring.filter((c) => c.zone === "hand");
  const enter =
    (delta > 0 ? hand[0] : hand.at(-1)) ?? ring.find((c) => c.zone === "pile" && c.pile === "deck");
  if (enter) ui.setCursor(enter);
}

/** Takes the cursor off the band, back to the map at the rogue's room. */
function leaveCards(cell: CellId | null | undefined): void {
  const state = useGame.getState().state;
  useUi.getState().setCursor({ zone: "map", cell: cell ?? state.locations[0]?.cell ?? "B1" });
}
