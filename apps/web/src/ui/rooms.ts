/**
 * Where the page is: the title screen, or a campaign's room. The room's code is
 * the `room` parameter of the address, so a reload returns to the room and the
 * address is the invite. What a device remembers of its campaigns, to list
 * them, is in `net/device.ts`.
 */
import { isRoomCode, type RoomCode } from "@rogues/server/protocol";
import { forgetCampaign } from "../net/device.ts";
import { joinOnline, leaveOnline, makeCampaign, useOnline } from "../net/online.ts";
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

/** Nothing of where the page was is left on screen. */
function clearScreen(): void {
  useUi.setState({
    lifted: null,
    profile: null,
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

let making = false;

/** Makes a new campaign, and goes to its lobby. */
export async function newCampaign(): Promise<void> {
  if (making) return;
  making = true;
  useUi.getState().setTitleNotice("Starting a campaign…");
  try {
    const room = await makeCampaign();
    clearScreen();
    address(room);
  } catch (e) {
    useUi.getState().setTitleNotice(e instanceof Error ? e.message : String(e));
  } finally {
    making = false;
  }
}

/** Goes to a campaign's room. */
export function openCampaign(room: RoomCode): void {
  clearScreen();
  joinOnline(room);
  address(room);
}

/** Back to the title screen. The campaign stays in its room. */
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
  if (room) joinOnline(room);
  else leaveOnline();
}

window.addEventListener("popstate", openAddress);

useOnline.subscribe((now, before) => {
  // The address names no room, or the campaign was deleted: say so on the title screen, and drop the address.
  const { gone } = now;
  if (gone && gone !== before.gone) {
    clearScreen();
    address(null, true);
    forgetCampaign(gone.room);
    useUi
      .getState()
      .setTitleNotice(
        gone.why === "deleted"
          ? `The campaign ${gone.room} was deleted.`
          : `There is no campaign ${gone.room}.`,
      );
    return;
  }
  // A scenario began, or it's over and this player is back in the lobby: nothing of the one screen is left on the other.
  if (now.at !== before.at && now.at !== null && before.at !== null) clearScreen();
  // Someone who comes to a scenario under way without a rogue starts on Players and seats, to take theirs or watch.
  const there = now.at === "game" && now.me !== null;
  const wasThere = before.at === "game" && before.me !== null;
  if (there && !wasThere && !now.chosen) useUi.getState().setSystem("players");
});
