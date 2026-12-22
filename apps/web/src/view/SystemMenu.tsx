/**
 * The game menu (Esc): sits over everything, including a pending prompt, which
 * waits underneath. Pure views: the frame, `SystemMenuView`, and each of its
 * screens. `Connected.tsx` draws them from the stores.
 */
import type { ReactNode } from "react";
import { AI_USE, ART } from "../credits.ts";
import { SETTINGS, SPEED, speedLabel } from "../ui/settings.ts";
import type { Device, ReportKind, SystemView } from "../ui/store.ts";
import { Glyph } from "./Glyph.tsx";

/** Everything the menu can list, in its order; a game with no room lists only Settings and Credits (`systemItems`). */
export const SYSTEM_ITEMS = [
  { id: "players", label: "Players and seats" },
  { id: "settings", label: "Settings" },
  { id: "credits", label: "Credits" },
  { id: "leave", label: "Leave game" },
] as const;

export type SystemItem = (typeof SYSTEM_ITEMS)[number];
export type SystemItemId = SystemItem["id"];

/** What the header's bug button is called: its tooltip and its name for screen readers. */
const REPORT_LABEL = "Report a bug or give feedback";

const KINDS: { id: ReportKind; label: string }[] = [
  { id: "bug", label: "Bug" },
  { id: "feedback", label: "Feedback" },
];

/** The menu's items: up and down step through them, and confirm picks one. */
export function MenuListView({
  items,
  focused,
  onRun,
  onHover,
}: {
  items: readonly SystemItem[];
  /** The item the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  onRun?: (id: SystemItemId) => void;
  onHover?: (index: number) => void;
}) {
  return (
    <>
      {items.map((item, i) => (
        <button
          key={item.id}
          type="button"
          className="r-option"
          data-focused={focused === i}
          onClick={() => onRun?.(item.id)}
          onPointerEnter={() => onHover?.(i)}
        >
          <span>{item.label}</span>
        </button>
      ))}
    </>
  );
}

/**
 * Game speed: the one slider for how fast the game goes, animation and pacing
 * together, with its value as the player reads it. Dragging changes it; so do
 * left and right while it's highlighted.
 */
function GameSpeed({
  speed,
  focused,
  onSpeed,
}: {
  speed: number;
  focused: boolean;
  onSpeed?: ((speed: number) => void) | undefined;
}) {
  return (
    <div className="r-setting" data-focused={focused}>
      <label className="r-setting-name" htmlFor="setting-game-speed">
        Game speed
      </label>
      <span className="r-setting-value">{speedLabel(speed)}</span>
      <input
        id="setting-game-speed"
        className="r-slider"
        type="range"
        min={SPEED.min}
        max={SPEED.max}
        step={SPEED.step}
        value={speed}
        aria-valuetext={speedLabel(speed)}
        onChange={(e) => onSpeed?.(Number(e.target.value))}
        // The arrow keys reach it as intents, like every other control: not twice.
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) e.preventDefault();
        }}
      />
      <span className="r-setting-ends" aria-hidden="true">
        <span>Slower</span>
        <span>Faster</span>
      </span>
      <span className="r-muted r-setting-note">
        How fast the game goes: its animation, and the steps that pass by themselves. A step that
        waits for you still waits.
      </span>
    </div>
  );
}

/** The player's settings, one under another. */
export function SettingsView({
  speed,
  focused,
  onSpeed,
}: {
  speed: number;
  /** The setting the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  onSpeed?: (speed: number) => void;
}) {
  return (
    <div className="r-system-form r-settings">
      {SETTINGS.map((id, i) => (
        <GameSpeed key={id} speed={speed} focused={focused === i} onSpeed={onSpeed} />
      ))}
    </div>
  );
}

export function ReportFormView({
  draft,
  saved,
  onDraft,
  onSave,
}: {
  draft: { kind: ReportKind; text: string };
  /** The file the report was just saved as. */
  saved: string | null;
  onDraft?: (draft: Partial<{ kind: ReportKind; text: string }>) => void;
  onSave?: () => void;
}) {
  return (
    // Keys typed here stay with the form; only Esc reaches the game, to close the menu.
    <div className="r-system-form" data-native-keys>
      <fieldset className="r-field r-system-kinds">
        <legend className="r-muted">What is it?</legend>
        {KINDS.map((k) => (
          <label key={k.id} className="r-field">
            <input
              type="radio"
              name="report-kind"
              checked={draft.kind === k.id}
              onChange={() => onDraft?.({ kind: k.id })}
            />
            {k.label}
          </label>
        ))}
      </fieldset>
      <label className="r-system-label" htmlFor="report-text">
        What happened? What did you expect?
      </label>
      <textarea
        id="report-text"
        className="r-textarea"
        rows={6}
        // biome-ignore lint/a11y/noAutofocus: the form opens to be typed in
        autoFocus
        value={draft.text}
        onChange={(e) => onDraft?.({ text: e.target.value })}
      />
      <span className="r-muted">
        Saving downloads a file with your note and this game, so it can be replayed exactly. Send
        the file to the engineer.
      </span>
      {saved && <span>Saved {saved}.</span>}
      <div className="r-field">
        <button
          type="button"
          className="r-button"
          onClick={() => onSave?.()}
          disabled={draft.text.trim() === ""}
        >
          Save report
        </button>
      </div>
    </div>
  );
}

export function CreditsView() {
  return (
    <div className="r-system-form r-credits">
      <h3 className="r-credits-title">Use of AI</h3>
      <p>{AI_USE}</p>
      {ART.length > 0 && (
        <>
          <h3 className="r-credits-title">Art</h3>
          <ul className="r-credits-list">
            {ART.map((t) => (
              <li key={t.name}>
                <a href={t.url} target="_blank" rel="noreferrer">
                  {t.name}
                </a>{" "}
                <span className="r-muted">
                  · {t.what} by {t.author} · {t.licence}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** The key or button that opens and closes the game menu. */
export const MENU_HINT: Record<Device, string | null> = {
  keyboard: "Esc",
  mouse: "Esc",
  touch: null,
  gamepad: "Select",
};

export type SystemScreen = Exclude<SystemView, null>;

const TITLES: Record<SystemScreen, string> = {
  menu: "Menu",
  settings: "Settings",
  report: "Report a bug or give feedback",
  credits: "Credits",
  players: "Players and seats",
};

/** The menu's panel: its header (the title, the report button and Close), then the screen. */
export function SystemMenuView({
  screen,
  hint,
  reportFocused = false,
  onReport,
  onReportHover,
  onClose,
  children,
}: {
  screen: SystemScreen;
  /** The key or button that closes it. */
  hint: string | null;
  /** The keyboard or gamepad cursor is on the report button. */
  reportFocused?: boolean;
  onReport?: () => void;
  onReportHover?: () => void;
  onClose?: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="r-system r-panel"
      role="dialog"
      aria-label={screen === "menu" ? "Game menu" : TITLES[screen]}
    >
      <div className="r-menu-head r-system-head">
        <span className="r-menu-title">{TITLES[screen]}</span>
        <span className="r-system-tools">
          {/* A report can be filed from any of the menu's screens but its own. */}
          {screen !== "report" && (
            <button
              type="button"
              className="r-button r-icon-button"
              data-focused={reportFocused}
              aria-label={REPORT_LABEL}
              title={REPORT_LABEL}
              onClick={() => onReport?.()}
              onPointerEnter={() => onReportHover?.()}
            >
              <Glyph name="bug" />
            </button>
          )}
          <button type="button" className="r-button" onClick={() => onClose?.()}>
            Close {hint && <span className="r-key">{hint}</span>}
          </button>
        </span>
      </div>
      {/* The header stays put; only what's under it scrolls. */}
      <div className="r-system-body">{children}</div>
    </div>
  );
}
