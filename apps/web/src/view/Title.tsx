/**
 * The title screen: what the page opens on when its address names no room.
 * New campaign makes one and goes to its lobby; Join lists those someone is in now
 * and those this device has played. A player says who they are before either.
 * Settings and Credits are the game menu's. The view is `TitleScreen.tsx`; this
 * draws it from the stores.
 */
import { useUi } from "../ui/store.ts";
import { runTitleItem } from "../ui/title.ts";
import { Campaigns, DeletingCampaign, ProfileCorner, TitlePanel } from "./Connected.tsx";
import { TitleScreenView } from "./TitleScreen.tsx";

export function Title() {
  const view = useUi((s) => s.title);
  const index = useUi((s) => s.titleIndex);
  const notice = useUi((s) => s.titleNotice);
  const cursorVisible = useUi((s) => s.cursorVisible);
  return (
    <TitleScreenView
      view={view}
      // While the settings are open the cursor is on them.
      focused={cursorVisible && view !== "settings" ? index : null}
      notice={notice}
      profile={<ProfileCorner />}
      open={view === "join" ? <Campaigns /> : view !== "menu" && <TitlePanel view={view} />}
      dialog={<DeletingCampaign />}
      onRun={runTitleItem}
      onHover={(i) => useUi.getState().setTitleIndex(i)}
    />
  );
}
