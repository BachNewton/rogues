/**
 * The title screen, drawn from its props: the brand, then its two choices, the
 * team picker or the list of games, and who made the game at the foot. A pure
 * view; `Title.tsx` draws it from the stores.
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

/**
 * How the screen is composed and where the studio is credited:
 * - "a": centred, the studio's lockup in the middle of the credits at the foot;
 * - "b": centred, the lockup set into the top of the gold frame as a nameplate,
 *   the people into the bottom of it;
 * - "c": the brand and the choices at the left with the mark large at the
 *   right, the lockup in the bottom left corner and the people in the right.
 */
export type TitleDesign = "a" | "b" | "c";
const DESIGN: TitleDesign = "c";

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
  design = DESIGN,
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
  design?: TitleDesign;
}) {
  const [designer, engineer] = PEOPLE.map((person) => (
    <span key={person.role} className="r-title-credit">
      <span className="r-title-role">{person.role}</span>
      <span className="r-title-who">{person.name}</span>
    </span>
  ));
  const studio = <Studio className="r-title-studio" />;
  return (
    <main className="r-title" data-view={view} data-design={design}>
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
        {design === "a" ? (
          <>
            {designer}
            {studio}
            {engineer}
          </>
        ) : (
          <>
            {studio}
            <span className="r-title-people">
              {designer}
              {engineer}
            </span>
          </>
        )}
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
