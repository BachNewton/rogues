/**
 * The game menu (Esc): sits over everything, including a pending prompt, which
 * waits underneath. Pure views: the frame, `SystemMenuView`, and each of its
 * screens. `Connected.tsx` draws them from the stores.
 */
import type { ReactNode } from "react";
import { AI_USE, ART } from "../credits.ts";
import { SETTINGS, type Settings, SPEED, speedLabel, VOLUME, volumeLabel } from "../ui/settings.ts";
import type { ReportKind, SystemView } from "../ui/store.ts";
import { Button, MenuItem, Panel } from "./kit.tsx";

/** Everything the menu can list, in its order; a game with no room lists only Settings and Credits (`systemItems`). */
export const SYSTEM_ITEMS = [
  { id: "players", label: "Players and seats" },
  { id: "settings", label: "Settings" },
  { id: "credits", label: "Credits" },
  { id: "leave", label: "Leave game" },
] as const;

export type SystemItem = (typeof SYSTEM_ITEMS)[number];
export type SystemItemId = SystemItem["id"];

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

/**
 * Sound: how loud the game is, and Mute, which keeps the volume for when it is
 * turned on again. Left and right change the volume while it's highlighted, and
 * confirm mutes.
 */
function Sound({
  volume,
  muted,
  focused,
  hint,
  onVolume,
  onMute,
}: Pick<Settings, "volume" | "muted"> & {
  focused: boolean;
  /** The key or button that mutes while it's highlighted. */
  hint: string | null;
  onVolume?: ((volume: number) => void) | undefined;
  onMute?: (() => void) | undefined;
}) {
  const label = volumeLabel({ volume, muted });
  return (
    <div className="r-setting" data-focused={focused}>
      <label className="r-setting-name" htmlFor="setting-volume">
        Sound
      </label>
      <span className="r-setting-value">
        {label}
        <Button hint={focused ? hint : null} onPress={onMute}>
          {muted ? "Unmute" : "Mute"}
        </Button>
      </span>
      <input
        id="setting-volume"
        className="r-slider"
        type="range"
        min={VOLUME.min}
        max={VOLUME.max}
        step={VOLUME.step}
        value={volume}
        aria-valuetext={label}
        onChange={(e) => onVolume?.(Number(e.target.value))}
        // The arrow keys reach it as intents, like every other control: not twice.
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) e.preventDefault();
        }}
      />
      <span className="r-setting-ends" aria-hidden="true">
        <span>Quieter</span>
        <span>Louder</span>
      </span>
      <span className="r-muted r-setting-note">
        How loud the game is for you. Nobody else's changes.
      </span>
    </div>
  );
}

/** The player's settings, one under another, in the order of `SETTINGS`. */
export function SettingsView({
  settings,
  focused,
  muteHint = null,
  onSpeed,
  onVolume,
  onMute,
}: {
  settings: Settings;
  /** The setting the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  muteHint?: string | null;
  onSpeed?: (speed: number) => void;
  onVolume?: (volume: number) => void;
  onMute?: () => void;
}) {
  const at = (id: (typeof SETTINGS)[number]) => focused === SETTINGS.indexOf(id);
  return (
    <div className="r-system-form r-settings">
      <GameSpeed speed={settings.gameSpeed} focused={at("gameSpeed")} onSpeed={onSpeed} />
      <Sound
        volume={settings.volume}
        muted={settings.muted}
        focused={at("sound")}
        hint={muteHint}
        onVolume={onVolume}
        onMute={onMute}
      />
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
