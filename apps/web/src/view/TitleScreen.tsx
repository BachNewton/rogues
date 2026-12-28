/**
 * The title screen, a poster: the game's name and what it offers to do at the
 * left, the mark large at the right, the player's name in the top right corner,
 * and who made the game along the foot, the studio in the left corner and the
 * people in the right. The list of campaigns opens where the mark is, and nothing
 * else moves. A pure view; `Title.tsx` draws it from the stores.
 */
import type { ReactNode } from "react";
import { PEOPLE } from "../credits.ts";
import { TITLE_ITEMS, type TitleItemId, type TitleView } from "../ui/store.ts";
import { Mark, Studio, Wordmark } from "./Brand.tsx";
import { MenuItem } from "./kit.tsx";

const LABELS: Record<TitleItemId, string> = {
  new: "New campaign",
  join: "Join a campaign",
};

export function TitleScreenView({
  view,
  focused,
  notice,
  profile,
  list,
  dialog,
  onRun,
  onHover,
}: {
  view: TitleView;
  /** The choice the keyboard's cursor is on; null when hidden. */
  focused: number | null;
  /** A line under the choices, such as "There is no campaign K7QM". */
  notice: string | null;
  /** The player's name, and their profile when it's open. */
  profile: ReactNode;
  /** The list of campaigns, when it's open, in the mark's place. */
  list?: ReactNode;
  /** A question over it all. */
  dialog?: ReactNode;
  onRun?: (id: TitleItemId) => void;
  onHover?: (index: number) => void;
}) {
  return (
    <main className="r-title" data-view={view}>
      <div className="r-title-corner">{profile}</div>
      <div className="r-title-column">
        <h1 className="r-title-name">
          <Wordmark className="r-title-wordmark" />
        </h1>
        <span className="r-title-rule" aria-hidden="true" />
        <p className="r-title-line">A Cooperative Heist Card Game</p>
        <div className="r-title-menu">
          {TITLE_ITEMS.map((id, i) => (
            <MenuItem
              key={id}
              className="r-title-option"
              focused={focused === i}
              selected={view === id}
              onPress={() => onRun?.(id)}
              onPointerEnter={() => onHover?.(i)}
              onFocus={() => onHover?.(i)}
            >
              {LABELS[id]}
            </MenuItem>
          ))}
          {notice && (
            <span className="r-menu-empty" role="status">
              {notice}
            </span>
          )}
        </div>
      </div>
      {list ? <div className="r-title-list">{list}</div> : <Mark className="r-title-mark" />}
      {/* Who made the game: the studio, the designer and the engineer. */}
      <footer className="r-title-credits">
        <Studio className="r-title-studio" />
        <span className="r-title-people">
          {PEOPLE.map((person) => (
            <span key={person.role} className="r-title-credit">
              <span className="r-title-role">{person.role}</span>
              <span className="r-title-who">{person.name}</span>
            </span>
          ))}
        </span>
      </footer>
      {dialog}
    </main>
  );
}
