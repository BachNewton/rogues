/**
 * The game menu (Esc): sits over everything, including a pending prompt, which
 * waits underneath. Pure views: the frame, `SystemMenuView`, and each of its
 * screens. `Connected.tsx` draws them from the stores.
 */
import { Fragment, type ReactNode } from "react";
import { AI_USE, ART } from "../credits.ts";
import { offersSettings, SETTINGS, type Setting } from "../ui/settings.ts";
import type { ReportKind, SystemView } from "../ui/store.ts";
import { Button, MenuItem, Panel } from "./kit.tsx";

/** Everything the menu can list, in its order. */
const SYSTEM_ITEMS = [
  { id: "players", label: "Players and seats" },
  { id: "settings", label: "Settings" },
  { id: "credits", label: "Credits" },
  { id: "leave", label: "Leave game" },
] as const;

export type SystemItem = (typeof SYSTEM_ITEMS)[number];
export type SystemItemId = SystemItem["id"];

/** What the menu lists in a room; a game with no room lists fewer (`systemItems`). */
export function menuItems(): SystemItem[] {
  return SYSTEM_ITEMS.filter((item) => item.id !== "settings" || offersSettings());
}

/** What the header's bug button is called: on its details card and for screen readers. */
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
        <MenuItem
          key={item.id}
          focused={focused === i}
          onPress={() => onRun?.(item.id)}
          onPointerEnter={() => onHover?.(i)}
        >
          {item.label}
        </MenuItem>
      ))}
    </>
  );
}

/** The player's settings, one under another. */
export function SettingsView({
  settings = SETTINGS,
  focused,
}: {
  settings?: readonly Setting[];
  /** The setting the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
}) {
  return (
    <div className="r-system-form r-settings">
      {settings.map((setting, i) => (
        <Fragment key={setting.id}>{setting.row(focused === i)}</Fragment>
      ))}
    </div>
  );
}

/** The report's form; Save report is its footer's (`ReportFormActions`). */
export function ReportFormView({
  draft,
  onDraft,
}: {
  draft: { kind: ReportKind; text: string };
  onDraft?: (draft: Partial<{ kind: ReportKind; text: string }>) => void;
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
      <label htmlFor="report-text">What happened? What did you expect?</label>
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
    </div>
  );
}

/** Save report: the form's one action, once there is something to send. */
export function ReportFormActions({
  draft,
  onSave,
}: {
  draft: { text: string };
  onSave?: (() => void) | undefined;
}) {
  return (
    <Button kind="primary" disabled={draft.text.trim() === ""} onPress={onSave}>
      Save report
    </Button>
  );
}

export function CreditsView() {
  return (
    <div className="r-system-form r-credits">
      <h3 className="r-credits-title">Use of AI</h3>
      <p>{AI_USE}</p>
      {ART.length > 0 && (
        <>
          <h3 className="r-credits-title">Art and sound</h3>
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

export type SystemScreen = Exclude<SystemView, null>;

const TITLES: Record<SystemScreen, string> = {
  menu: "Menu",
  settings: "Settings",
  report: "Report a bug or give feedback",
  credits: "Credits",
  players: "Players and seats",
};

/** What every screen of the menu shares: which it is, and its header's controls. */
export interface SystemMenuFrame {
  screen: SystemScreen;
  /** The key or button that closes it. */
  hint: string | null;
  /** The keyboard or gamepad cursor is on the report button. */
  reportFocused?: boolean;
  onReport?: () => void;
  onReportHover?: () => void;
  onClose?: () => void;
}

/**
 * The menu's panel: its header (the title, the report button and Close), the
 * screen, and the screen's actions in its footer.
 */
export function SystemMenuView({
  screen,
  hint,
  reportFocused = false,
  onReport,
  onReportHover,
  onClose,
  actions,
  note,
  children,
}: SystemMenuFrame & { actions?: ReactNode; note?: ReactNode; children: ReactNode }) {
  return (
    <Panel
      className="r-system"
      role="dialog"
      label={screen === "menu" ? "Game menu" : TITLES[screen]}
      title={TITLES[screen]}
      tools={
        // A report can be filed from any of the menu's screens but its own.
        screen !== "report" && (
          <Button
            icon="bug"
            label={REPORT_LABEL}
            focused={reportFocused}
            onPress={onReport}
            onPointerEnter={() => onReportHover?.()}
          />
        )
      }
      leave={{ label: "Close", hint, onPress: onClose }}
      actions={actions}
      note={note}
    >
      {children}
    </Panel>
  );
}
