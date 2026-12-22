/**
 * The title screen: what the page opens on when its address names no room.
 * New game chooses the rogues, then makes a room; Join a game lists the rooms
 * there are. The view is `TitleScreen.tsx`; this draws it from the stores.
 */
import { useUi } from "../ui/store.ts";
import { openTeam } from "../ui/team.ts";
import { JoinList, TeamPicker } from "./Connected.tsx";
import { TITLE_ITEMS, type TitleItemId, TitleScreenView } from "./TitleScreen.tsx";

export { TITLE_ITEMS };

export function runTitleItem(id: TitleItemId): void {
  if (id === "new") openTeam();
  else useUi.getState().setTitle("join");
}

export function Title() {
  const view = useUi((s) => s.title);
  const index = useUi((s) => s.titleIndex);
  const notice = useUi((s) => s.titleNotice);
  const cursorVisible = useUi((s) => s.cursorVisible);
  return (
    <TitleScreenView
      view={view}
      focused={cursorVisible ? index : null}
      notice={notice}
      team={view === "team" && <TeamPicker />}
      games={view === "join" && <JoinList />}
      onRun={runTitleItem}
      onHover={(i) => useUi.getState().setTitleIndex(i)}
      onBack={() => useUi.getState().setTitle("menu")}
    />
  );
}
