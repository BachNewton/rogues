/** What the title screen offers, and doing it: a player with no name yet is asked for one first. */
import { useOnline } from "../net/online.ts";
import { newCampaign } from "./rooms.ts";
import { TITLE_ITEMS, type TitleItemId, useUi } from "./store.ts";

export function runTitleItem(id: TitleItemId): void {
  const ui = useUi.getState();
  ui.setTitleIndex(TITLE_ITEMS.indexOf(id));
  if (useOnline.getState().name.trim() === "") {
    ui.setProfile({ next: id });
    return;
  }
  if (id === "new") void newCampaign();
  else ui.setTitle(id);
}

/** Closes the profile, and goes on to what it was in the way of once the player has a name. */
export function closeProfile(): void {
  const { profile, setProfile } = useUi.getState();
  if (!profile) return;
  setProfile(null);
  if (profile.next && useOnline.getState().name.trim() !== "") runTitleItem(profile.next);
}
