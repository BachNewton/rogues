/**
 * Every input device turns its presses into these intents, so keyboard, gamepad
 * and the on-screen controls all drive the game the same way.
 */
import type { CellId } from "@rogues/engine";
import { stateOfCard } from "../game/cardStatus.ts";
import { canView, viewedRogue } from "../game/describe.ts";
import { mayBackOut } from "../game/held.ts";
import { cellOptions } from "../game/options.ts";
import { PLAYBACK_GUARD_MS } from "../game/steps.ts";
import { sincePlayback, useGame } from "../game/store.ts";
import { endOutdated, finishScenario, useOnline } from "../net/online.ts";
import { aimedTarget, aimNext, commit, putDown, take } from "../ui/acting.ts";
import type { BasicAction } from "../ui/basicActions.ts";
import { focusCamera, panCamera, zoomCamera } from "../ui/camera.ts";
import { freeArea } from "../ui/freeArea.ts";
import { chooseScenario, startChosen, toGame, turnPage } from "../ui/lobby.ts";
import {
  bandRing,
  cardUnder,
  isModal,
  panelEntries,
  pileAnswersHeld,
  sameCursor,
  sheetOption,
} from "../ui/menuModel.ts";
import { runRogueAction } from "../ui/rogueActions.ts";
import { leaveGame } from "../ui/rooms.ts";
import { SETTINGS } from "../ui/settings.ts";
import { type Cursor, titleItems, useUi } from "../ui/store.ts";
import {
  openReport,
  openSystemMenu,
  REPORT_INDEX,
  runSystemItem,
  systemItems,
} from "../ui/systemMenu.ts";
import { runTitleItem, stepTitle } from "../ui/title.ts";
import { answerOption, press, pressEndTurn, pressHold } from "../view/cardActions.ts";
import { areaCentre, cellCenter, cellInDirection } from "../view/geometry.ts";
import { rogueMenuActions, rogueMenuData } from "../view/RogueMenu.tsx";
import { viewerOf } from "../view/scene.ts";
import { useSettledObjectives } from "../view/settledObjectives.ts";

export type Direction = "up" | "down" | "left" | "right";

export type Intent =
  | { type: "move"; dir: Direction }
  /** `held`: the key is being held down, which confirms nothing: a decision takes a press of its own. */
  | { type: "confirm"; held?: boolean }
  | { type: "back" }
  /** Pans the map by a distance in screen pixels; a held key or stick sends one a frame. */
  | { type: "pan"; dx: number; dy: number }
  /** Zooms the map by a factor, about the middle of the screen. */
  | { type: "zoom"; factor: number }
  /** Steps the cursor along the band: the piles, the cards in play, the basic actions, the hand, the Look tab. */
  | { type: "hand"; delta: number }
  /** Brings the next or previous rogue the player holds on screen, in seat order. */
  | { type: "rogue"; delta: number }
  /** Picks up one of the basic actions, to put it on what it is done to; picked up already, it does the one thing it can. */
  | { type: "act"; action: BasicAction }
  /** Ends the turn; with actions left to take, it has to be pressed twice. */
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

/** Settings, in the game menu or on the title screen: up and down step through them, left and right change the one highlighted, and confirm does what else it has. */
function dispatchSettings(intent: Intent): void {
  if (intent.type === "confirm" && !intent.held) {
    SETTINGS[useUi.getState().systemIndex]?.confirm?.();
    return;
  }
  if (intent.type !== "move") return;
  const ui = useUi.getState();
  if (intent.dir === "up" || intent.dir === "down") {
    const step = intent.dir === "up" ? -1 : 1;
    ui.setSystemIndex((ui.systemIndex + step + SETTINGS.length) % SETTINGS.length);
  } else {
    SETTINGS[ui.systemIndex]?.step(intent.dir === "left" ? -1 : 1);
  }
  useUi.setState({ cursorVisible: true });
}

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
  if (ui.system === "settings") {
    dispatchSettings(intent);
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

/** The title screen: no game is on screen, so no intent reaches one. Back and Esc close whatever is open over the choices: the question whether to delete a campaign, the profile, or what is open beside them. While the settings are, the keys are theirs. */
function dispatchTitle(intent: Intent): void {
  const ui = useUi.getState();
  if (intent.type === "back" || intent.type === "systemMenu") {
    if (ui.deleting) ui.setDeleting(null);
    else if (ui.profile) ui.setProfile(null);
    else ui.setTitle("menu");
    return;
  }
  if (ui.deleting || ui.profile) return;
  if (ui.title === "settings") {
    dispatchSettings(intent);
    return;
  }
  if (intent.type === "move") {
    stepTitle(intent.dir);
    return;
  }
  if (intent.type === "confirm" && !intent.held) {
    const item = titleItems()[ui.titleIndex];
    if (item) runTitleItem(item);
  }
}

/**
 * The lobby: left and right turn the storybook's pages while it's open, and
 * confirm chooses its scenario; once it's closed, confirm starts. Back and Esc
 * close the profile, or put down the rogue that's picked up.
 */
function dispatchLobby(intent: Intent): void {
  const ui = useUi.getState();
  if (intent.type === "back" || intent.type === "systemMenu") {
    if (ui.profile) ui.setProfile(null);
    else ui.setLifted(null);
    return;
  }
  if (ui.profile) return;
  const { open } = useOnline.getState().book;
  if (intent.type === "move" && open) {
    if (intent.dir === "left") turnPage(-1);
    else if (intent.dir === "right") turnPage(1);
  } else if (intent.type === "confirm" && !intent.held) {
    if (open) chooseScenario();
    else startChosen();
  }
}

/**
 * A scenario's Players and seats: confirm goes to the game. Back and Esc close
 * the profile or put down the rogue that's picked up, as in the lobby, and with
 * neither go to the game too. A held key was meant for Start.
 */
function dispatchSeats(intent: Intent): void {
  const ui = useUi.getState();
  if (intent.type === "back" || intent.type === "systemMenu") {
    if (ui.profile) ui.setProfile(null);
    else if (ui.lifted) ui.setLifted(null);
    else toGame();
  } else if (intent.type === "confirm" && !intent.held && !ui.profile) toGame();
}

export function dispatch(intent: Intent): void {
  const ui = useUi.getState();
  const { state, seats, source } = useGame.getState();

  if (source === "none") {
    dispatchTitle(intent);
    return;
  }
  // A scenario begun on an older version shows only its notice: confirm is its main action, and back leaves.
  const { room, at, outdated } = useOnline.getState();
  if (outdated) {
    if (intent.type === "confirm" && outdated.playing === 0) endOutdated();
    else if (["confirm", "back", "systemMenu"].includes(intent.type)) leaveGame();
    return;
  }
  if (at === "lobby") {
    dispatchLobby(intent);
    return;
  }
  // The room hasn't said yet where it is: there is nothing on screen to act on.
  if (room && at === null) return;
  // What is picked up, or End turn asking to be pressed again, is what Esc and back put away first.
  if (!ui.system && (ui.taken || ui.ending)) {
    if (intent.type === "back" || intent.type === "systemMenu") {
      useUi.setState({ taken: null, ending: false });
      return;
    }
    if (
      ui.ending &&
      !(intent.type === "endTurn" || intent.type === "pan" || intent.type === "zoom")
    )
      ui.setEnding(false);
  }
  if (ui.system === "players") {
    dispatchSeats(intent);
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
  // A step the rules played on their own is on screen: confirm moves on from one
  // that waits, once it has been seen (`acknowledge`), and does nothing on one
  // that passes. A held key confirms nothing, nor does a press that comes just as
  // the steps run out, which was meant for the last of them.
  if (intent.type === "confirm") {
    if (intent.held) return;
    const game = useGame.getState();
    if (game.step) {
      game.acknowledge();
      return;
    }
    if (sincePlayback() < PLAYBACK_GUARD_MS) return;
  }
  // The log or the objectives stay open while the game is played: back closes
  // them only once it has nothing else to close or put away.
  const closeLeft = () => {
    if (ui.leftPanel) ui.toggleLeftPanel(ui.leftPanel);
  };
  if (state.result) {
    if (intent.type === "back") closeLeft();
    // Back to the lobby is the game-over dialog's, which comes after the settled objectives' cards.
    else if (intent.type === "confirm" && !useSettledObjectives.getState().playing)
      finishScenario();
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

  // Something is held up: the arrows step through where it can go, and confirm puts it there.
  if (ui.taken) {
    if (intent.type === "move") {
      aimToward(intent.dir);
      return;
    }
    if (intent.type === "confirm") {
      const target = aimedTarget(ui.taken);
      if (target) commit(target);
      return;
    }
    if (intent.type === "hand" || intent.type === "rogue") putDown();
  }
  // The band's keys press the controls of the rogue on screen: dimmed on another's turn, they do nothing.
  const viewed = viewedRogue(state, viewerOf({ seats, ui }));
  if (intent.type === "act") {
    if (viewed && state.pending?.kind === "action")
      press({ kind: "action", rogue: viewed.id, action: intent.action }, "cursor");
    return;
  }

  const cursor = ui.cursor;
  const cardAt = cardUnder(cursor, viewed);
  const sheet = viewed ? sheetOption(state, viewed.id) : null;
  const ring = bandRing(state, viewed, viewed !== null && seats.includes(viewed.id));
  const onRing = ring.some((at) => sameCursor(at, cursor));

  // A rogue's menu can be open whatever is waiting: back closes it, and the
  // arrows and Enter (d-pad and A) work its buttons.
  if (ui.menu?.kind === "rogue") {
    const rogue = ui.menu.rogue;
    if (intent.type === "back") {
      ui.closeMenu();
      return;
    }
    const menu = rogueMenuData({ state, seats, ui }, rogue, viewed?.id ?? null);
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
        press({ kind: "ability", rogue: sheet.player }, "cursor");
        return;
      }
      // A pile's list can be opened whatever is waiting: it only shows things.
      if (onRing && confirmPile(cursor)) return;
      // A card under the cursor acts as a click on it does: a lit one is played, any
      // other refuses. While a test waits, though, Enter rolls whatever is focused,
      // unless it's a lit card or another rogue's hand chosen in the "now" box.
      const roll = state.pending?.options.find((o) => o.kind === "roll");
      if (cardAt !== null && (!roll || stateOfCard(state, cardAt)?.status === "ready")) {
        press({ kind: "card", card: cardAt }, "cursor");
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

  if (intent.type === "endTurn") {
    pressEndTurn();
    return;
  }
  if (intent.type === "holdTurn") {
    pressHold();
    return;
  }
  if (intent.type === "draw") {
    if (viewed) press({ kind: "deck", rogue: viewed.id }, "cursor");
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
  if (intent.type === "confirm") {
    if (cardAt !== null) {
      press({ kind: "card", card: cardAt }, "cursor");
      return;
    }
    if (viewed && cursor.zone === "action") {
      press({ kind: "action", rogue: viewed.id, action: cursor.action }, "cursor");
      return;
    }
    if (onRing && confirmPile(cursor)) return;
    // The deck's top card is picked up, when the engine offers a draw; otherwise pressing it does nothing.
    if (viewed && onRing && cursor.zone === "pile")
      press({ kind: "deck", rogue: viewed.id }, "cursor");
    if (cursor.zone === "map") confirmRoom(cursor.cell);
    return;
  }
  if (intent.type === "back") closeLeft();
}

/**
 * Confirm on a room: takes the room's own action, on the acting rogue's room
 * when it has one; on any other, picks the rogue's piece up with that room
 * pointed at, if they can go there.
 */
function confirmRoom(cell: CellId): void {
  const { state, choose } = useGame.getState();
  const own = cellOptions(state, state.pending, cell).find((o) => o.kind === "locationAction");
  if (own) {
    choose(own);
    return;
  }
  const rogue = state.pending?.players[0];
  if (!rogue || !take({ kind: "rogue", rogue }, "click", "cursor")) return;
  const { taken, setTaken } = useUi.getState();
  const there = taken?.targets.find((t) => t.place.at === "cell" && t.place.cell === cell);
  if (taken && there) setTaken({ ...taken, over: there.key }, "cursor");
}

/**
 * Aims what is held up at the next place it can go: the room that way, from
 * the one aimed at or the rogue's own; where there is none that way, or it goes
 * on something else, the next place in order.
 */
function aimToward(dir: Direction): void {
  const { taken, setTaken } = useUi.getState();
  const { state } = useGame.getState();
  if (!taken) return;
  const own = state.rogues.find((r) => r.id === state.pending?.players[0])?.location;
  const at = taken.targets.find((t) => t.key === taken.over)?.place;
  const from = at?.at === "cell" ? at.cell : own;
  const cells = taken.targets.flatMap((t) => (t.place.at === "cell" ? [t.place.cell] : []));
  const to = from && cells.length > 0 ? cellInDirection([...cells, from], from, dir) : null;
  const next =
    to !== from && taken.targets.find((t) => t.place.at === "cell" && t.place.cell === to);
  if (next) setTaken({ ...taken, over: next.key }, "cursor");
  else aimNext(dir === "left" || dir === "up" ? -1 : 1);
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
