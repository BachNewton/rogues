/**
 * The title screen, a poster: the game's name and its two choices at the left,
 * the mark large at the right, and who made the game along the foot, the studio
 * in the left corner and the people in the right. With the team picker or the
 * list of games open, the brand is centred and small above it. A pure view;
 * `Title.tsx` draws it from the stores.
 */
import type { ReactNode } from "react";
import { PEOPLE } from "../credits.ts";
import type { TitleView as TitleScreen } from "../ui/store.ts";
import { Mark, Studio, Wordmark } from "./Brand.tsx";
import { MenuItem, Panel } from "./kit.tsx";

export const TITLE_ITEMS = [
  { id: "new", label: "New game" },
  { id: "join", label: "Join a game" },
] as const;

export type TitleItemId = (typeof TITLE_ITEMS)[number]["id"];

/**
 * The title screen, drawn from its props: the brand, then the two choices, the
 * team picker (`team`) or the list of games (`games`), and who made the game.
 */
export function TitleScreenView({
  view,
  focused,
  notice,
  team,
  games,
  onRun,
  onHover,
}: {
  view: TitleScreen;
  /** The choice the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  /** A line under the choices, such as "There is no game K7QM". */
  notice: string | null;
  /** The team picker, while it's open. */
  team?: ReactNode;
  /** The list of games in its panel (`JoinPanelView`), while it's open. */
  games?: ReactNode;
  onRun?: (id: TitleItemId) => void;
  onHover?: (index: number) => void;
}) {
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
              <MenuItem
                key={item.id}
                className="r-title-option"
                focused={focused === i}
                onPress={() => onRun?.(item.id)}
                onPointerEnter={() => onHover?.(i)}
                onFocus={() => onHover?.(i)}
              >
                {item.label}
              </MenuItem>
            ))}
            {notice && (
              <span className="r-menu-empty" role="status">
                {notice}
              </span>
            )}
          </div>
        ) : view === "team" ? (
          team
        ) : (
          games
        )}
      </div>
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
    </main>
  );
}

/** The list of games' panel: Back in its header, Refresh and when it was updated in its footer. */
export function JoinPanelView({
  note,
  actions,
  onBack,
  children,
}: {
  note?: ReactNode;
  actions?: ReactNode;
  onBack?: () => void;
  children: ReactNode;
}) {
  return (
    <Panel
      className="r-title-panel"
      label="Join a game"
      title="Join a game"
      leave={{ label: "Back", onPress: onBack }}
      note={note}
      actions={actions}
      // The list of games takes its keys natively (Tab, Enter); only Esc reaches the game, to go back.
      data={{ "data-native-keys": "" }}
    >
      {children}
    </Panel>
  );
}
