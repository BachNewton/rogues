/**
 * The title screen: what the page opens on when its address names no room.
 * New game makes a room; Join a game lists the rooms there are.
 */
import { Fragment } from "react";
import { PEOPLE } from "../credits.ts";
import { newGame } from "../ui/rooms.ts";
import { useUi } from "../ui/store.ts";
import { Mark, Wordmark } from "./Brand.tsx";
import { JoinList } from "./OnlineMenu.tsx";

export const TITLE_ITEMS = [
  { id: "new", label: "New game" },
  { id: "join", label: "Join a game" },
] as const;

export type TitleItemId = (typeof TITLE_ITEMS)[number]["id"];

export function runTitleItem(id: TitleItemId): void {
  if (id === "new") void newGame();
  else useUi.getState().setTitle("join");
}

export function Title() {
  const view = useUi((s) => s.title);
  const index = useUi((s) => s.titleIndex);
  const notice = useUi((s) => s.titleNotice);
  const cursorVisible = useUi((s) => s.cursorVisible);
  return (
    <main className="r-title">
      {/* The list of games takes its keys natively (Tab, Enter); only Esc reaches the game, to go back. */}
      <div className="r-title-panel r-panel" data-native-keys={view === "join" ? "" : undefined}>
        <div className="r-title-brand">
          <Mark className="r-title-mark" />
          <div className="r-title-words">
            <h1 className="r-title-name">
              <Wordmark className="r-title-wordmark" />
            </h1>
            {view === "menu" && (
              <p className="r-title-line r-muted">A cooperative heist card game</p>
            )}
          </div>
        </div>
        {view === "menu" ? (
          <>
            {TITLE_ITEMS.map((item, i) => (
              <button
                key={item.id}
                type="button"
                className="r-option"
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
          </>
        ) : (
          <>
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
          </>
        )}
      </div>
      {/* Who made the game, under the panel, each credit set off by the game's pip. */}
      <footer className="r-title-credits">
        {PEOPLE.map((person, i) => (
          <Fragment key={person.role}>
            {i > 0 && <Mark className="r-title-pip" />}
            <span className="r-title-credit">
              <span className="r-title-role r-muted">{person.role}</span>
              <span className="r-title-who">{person.name}</span>
            </span>
          </Fragment>
        ))}
      </footer>
    </main>
  );
}
