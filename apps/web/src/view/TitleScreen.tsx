/**
 * The title screen, a poster: the game's name and what it offers to do at the
 * left, the mark large at the right, the player's name in the top right corner,
 * and who made the game along the foot, the studio in the left corner and the
 * people in the right. The list of campaigns, the settings and the credits open
 * where the mark is, and nothing else moves. A pure view; `Title.tsx` draws it
 * from the stores.
 */
import type { ReactNode } from "react";
import { PEOPLE } from "../credits.ts";
import { type TitleItemId, type TitleView, titleItems } from "../ui/store.ts";
import { Mark, Studio, Wordmark } from "./Brand.tsx";
import { MenuItem, Panel } from "./kit.tsx";

const LABELS: Record<TitleItemId, string> = {
  new: "New campaign",
  join: "Join a campaign",
  settings: "Settings",
  credits: "Credits",
};

/** The ways into a campaign; the rest of the choices are quieter, on a line under them. */
const MAIN: readonly TitleItemId[] = ["new", "join"];

export function TitleScreenView({
  view,
  focused,
  notice,
  profile,
  open,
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
  /** What is open in the mark's place: the list of campaigns, the settings or the credits. */
  open?: ReactNode;
  /** A question over it all. */
  dialog?: ReactNode;
  onRun?: (id: TitleItemId) => void;
  onHover?: (index: number) => void;
}) {
  const items = titleItems();
  const item = (id: TitleItemId, className: string) => {
    const i = items.indexOf(id);
    return (
      <MenuItem
        key={id}
        className={className}
        focused={focused === i}
        selected={view === id}
        onPress={() => onRun?.(id)}
        onPointerEnter={() => onHover?.(i)}
        onFocus={() => onHover?.(i)}
      >
        {LABELS[id]}
      </MenuItem>
    );
  };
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
          {MAIN.map((id) => item(id, "r-title-option"))}
          <div className="r-title-quiet">
            {items.filter((id) => !MAIN.includes(id)).map((id) => item(id, "r-title-quiet-option"))}
          </div>
          {notice && (
            <span className="r-menu-empty" role="status">
              {notice}
            </span>
          )}
        </div>
      </div>
      {open ? <div className="r-title-open">{open}</div> : <Mark className="r-title-mark" />}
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

/** The settings or the credits, in the mark's place: the game menu's own screens, in a panel of the title screen's. */
export function TitlePanelView({
  view,
  hint,
  onClose,
  children,
}: {
  view: "settings" | "credits";
  /** The key that closes it. */
  hint: string | null;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <Panel
      as="section"
      className="r-title-panel"
      label={LABELS[view]}
      title={LABELS[view]}
      leave={{ label: "Close", hint, onPress: onClose }}
      // The credits' links and scrolling take their keys natively, as the list of campaigns does.
      {...(view === "credits" ? { data: { "data-native-keys": "" } } : {})}
    >
      {children}
    </Panel>
  );
}
