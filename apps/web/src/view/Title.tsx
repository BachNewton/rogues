/**
 * The title screen: what the page opens on when its address names no room.
 * New game chooses the rogues, then makes a room; Join a game lists the rooms
 * there are.
 */
import { PEOPLE } from "../credits.ts";
import { useUi } from "../ui/store.ts";
import { openTeam } from "../ui/team.ts";
import { Mark, Wordmark } from "./Brand.tsx";
import { JoinList } from "./OnlineMenu.tsx";
import { TeamPicker } from "./TeamPicker.tsx";

export const TITLE_ITEMS = [
  { id: "new", label: "New game" },
  { id: "join", label: "Join a game" },
] as const;

export type TitleItemId = (typeof TITLE_ITEMS)[number]["id"];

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
    <main className="r-title" data-view={view}>
      <div className="r-title-centre">
        <div className="r-title-brand">
          <Mark className="r-title-mark" />
          <h1 className="r-title-name">
            <Wordmark className="r-title-wordmark" />
          </h1>
          <span className="r-title-rule" aria-hidden="true" />
          <p className="r-title-line">A Cooperative Heist Card Game</p>
        </div>
        {view === "menu" ? (
          <div className="r-title-menu">
            {TITLE_ITEMS.map((item, i) => (
              <button
                key={item.id}
                type="button"
                className="r-option r-title-option"
                data-focused={cursorVisible && index === i}
                onClick={() => runTitleItem(item.id)}
                onPointerEnter={() => useUi.getState().setTitleIndex(i)}
                onFocus={() => useUi.getState().setTitleIndex(i)}
              >
                <span>{item.label}</span>
              </button>
            ))}
            {notice && (
              <span className="r-menu-empty" role="status">
                {notice}
              </span>
            )}
          </div>
        ) : view === "team" ? (
          <TeamPicker />
        ) : (
          // The list of games takes its keys natively (Tab, Enter); only Esc reaches the game, to go back.
          <div className="r-title-panel r-panel" data-native-keys="">
            <div className="r-menu-head r-system-head">
              <span className="r-menu-title">Join a game</span>
              <button
                type="button"
                className="r-button"
                onClick={() => useUi.getState().setTitle("menu")}
              >
                Back
              </button>
            </div>
            <div className="r-system-body">
              <JoinList />
            </div>
          </div>
        )}
      </div>
      {/* Who made the game, as a colophon at the foot of the screen. */}
      <footer className="r-title-credits">
        {PEOPLE.map((person) => (
          <span key={person.role} className="r-title-credit">
            <span className="r-title-role">{person.role}</span>
            <span className="r-title-who">{person.name}</span>
          </span>
        ))}
      </footer>
    </main>
  );
}
