/** What the title screen offers, and doing it: a player with no name yet is asked for one before either way into a campaign. */
import { useOnline } from "../net/online.ts";
import { newCampaign } from "./rooms.ts";
import { type TitleItemId, titleItems, useUi } from "./store.ts";

/** The choices as they stand on screen: the two ways into a campaign, one under the other, and the quieter rest side by side under them. */
function rows(): TitleItemId[][] {
  const [start = "new", join = "join", ...quiet] = titleItems();
  return [[start], [join], quiet];
}

/** Moves the cursor among the choices: up and down a row at a time, left and right along one, and round again. */
export function stepTitle(dir: "up" | "down" | "left" | "right"): void {
  const ui = useUi.getState();
  const items = titleItems();
  const from = items[ui.titleIndex] ?? "new";
  const all = rows();
  const y = all.findIndex((row) => row.includes(from));
  const row = all[y] ?? [];
  const step = dir === "up" || dir === "left" ? -1 : 1;
  const to =
    dir === "up" || dir === "down"
      ? all[(y + step + all.length) % all.length]?.[0]
      : row[(row.indexOf(from) + step + row.length) % row.length];
  if (to) ui.setTitleIndex(items.indexOf(to));
}

export function runTitleItem(id: TitleItemId): void {
  const ui = useUi.getState();
  ui.setTitleIndex(titleItems().indexOf(id));
  if (id === "settings" || id === "credits") {
    ui.setTitle(id);
    return;
  }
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
