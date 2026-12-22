/**
 * The title screen, drawn from its props: the brand, then its two choices, the
 * team picker or the list of games, and who made the game at the foot. A pure
 * view; `Title.tsx` draws it from the stores.
 */
import type { ReactNode } from "react";
import { PEOPLE } from "../credits.ts";
import type { TitleView as TitleScreen } from "../ui/store.ts";
import { Mark, Wordmark } from "./Brand.tsx";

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
  onBack,
}: {
  view: TitleScreen;
  /** The choice the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  /** A line under the choices, such as "There is no game K7QM". */
  notice: string | null;
  /** The team picker, while it's open. */
  team?: ReactNode;
  /** The list of games, while it's open. */
  games?: ReactNode;
  onRun?: (id: TitleItemId) => void;
  onHover?: (index: number) => void;
  onBack?: () => void;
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
              <button
                key={item.id}
                type="button"
                className="r-option r-title-option"
                data-focused={focused === i}
                onClick={() => onRun?.(item.id)}
                onPointerEnter={() => onHover?.(i)}
                onFocus={() => onHover?.(i)}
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
          team
        ) : (
          // The list of games takes its keys natively (Tab, Enter); only Esc reaches the game, to go back.
          <div className="r-title-panel r-panel" data-native-keys="">
            <div className="r-menu-head r-system-head">
              <span className="r-menu-title">Join a game</span>
              <button type="button" className="r-button" onClick={() => onBack?.()}>
                Back
              </button>
            </div>
            <div className="r-system-body">{games}</div>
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
