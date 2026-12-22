/**
 * Where the page is: the title screen, or a game's room. The room's code is
 * the `room` parameter of the address, so a reload returns to the room and the
 * address is the invite. Nothing else remembers which game a browser was in.
 */
import type { RogueId } from "@rogues/engine";
import { isRoomCode, type RoomCode } from "@rogues/server/protocol";
import { hostOnline, joinOnline, leaveOnline, useOnline } from "../net/online.ts";
import { useUi } from "./store.ts";

const PARAM = "room";

function roomInAddress(): RoomCode | null {
  const code = new URLSearchParams(location.search).get(PARAM)?.toUpperCase();
  return code && isRoomCode(code) ? code : null;
}

/** Puts the room in the address, or takes it out; `replace` when the old address shouldn't be gone back to. */
function address(room: RoomCode | null, replace = false): void {
  const url = new URL(location.href);
  if (room) url.searchParams.set(PARAM, room);
  else url.searchParams.delete(PARAM);
  if (url.href === location.href) return;
  if (replace) history.replaceState(null, "", url);
  else history.pushState(null, "", url);
}

/** Nothing of the last game's is left on screen. */
function clearScreen(): void {
  useUi.setState({
    menu: null,
    menuIndex: 0,
    viewRogue: null,
    shownRogue: null,
    handOver: null,
    system: null,
    systemNotice: null,
    title: "menu",
    titleIndex: 0,
    titleNotice: null,
    deleting: null,
    loadedReport: null,
  });
}

/** In the room: a player who hasn't chosen there starts on the seats, to take theirs or watch. */
function entered(): void {
  if (!useOnline.getState().chosen) useUi.getState().setSystem("players");
}

let making = false;

/** Makes a room for a new game with these rogues, in seat order, and goes to it, holding every one. */
export async function newGame(rogues: readonly RogueId[]): Promise<void> {
  if (making) return;
  making = true;
  useUi.getState().setTitleNotice("Making a game…");
  try {
    const room = await hostOnline(rogues);
    clearScreen();
    address(room);
    entered();
  } catch (e) {
    useUi.getState().setTitleNotice(e instanceof Error ? e.message : String(e));
  } finally {
    making = false;
  }
}

/** Goes to a game's room. */
export function joinGame(room: RoomCode): void {
  clearScreen();
  joinOnline(room);
  address(room);
  entered();
}

/** Back to the title screen. The game stays in its room. */
export function leaveGame(): void {
  leaveOnline();
  clearScreen();
  address(null);
}

/** Goes where the address says: at page load, and when the browser goes back or forward. */
export function openAddress(): void {
  const room = roomInAddress();
  if (room === useOnline.getState().room) return;
  clearScreen();
  if (room) {
    joinOnline(room);
    entered();
  } else {
    leaveOnline();
  }
}

window.addEventListener("popstate", openAddress);

// The address names no room, or the game was deleted: say so on the title screen, and drop the address.
useOnline.subscribe(({ gone }, before) => {
  if (!gone || gone === before.gone) return;
  clearScreen();
  address(null, true);
  useUi
    .getState()
    .setTitleNotice(
      gone.why === "deleted"
        ? `The game ${gone.room} was deleted.`
        : `There is no game ${gone.room}.`,
    );
});
