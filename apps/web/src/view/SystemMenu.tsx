/** The game menu (Esc): sits over everything, including a pending prompt, which waits underneath. */
import { useState } from "react";
import { AI_USE, ART } from "../credits.ts";
import { buildReport, downloadReport } from "../report/report.ts";
import { SPEED, speedLabel, useSettings } from "../ui/settings.ts";
import { type Device, type ReportKind, useUi } from "../ui/store.ts";
import {
  clientAtOpen,
  openReport,
  REPORT_INDEX,
  REPORT_LABEL,
  runSystemItem,
  SETTINGS,
  systemItems,
} from "../ui/systemMenu.ts";
import { Glyph } from "./Glyph.tsx";
import { Players } from "./OnlineMenu.tsx";

const KINDS: { id: ReportKind; label: string }[] = [
  { id: "bug", label: "Bug" },
  { id: "feedback", label: "Feedback" },
];

function MenuList() {
  const index = useUi((s) => s.systemIndex);
  const cursorVisible = useUi((s) => s.cursorVisible);
  return (
    <>
      {systemItems().map((item, i) => (
        <button
          key={item.id}
          type="button"
          className="r-option"
          data-focused={cursorVisible && index === i}
          onClick={() => runSystemItem(item.id)}
          onPointerEnter={() => useUi.getState().setSystemIndex(i)}
        >
          <span>{item.label}</span>
        </button>
      ))}
    </>
  );
}

/**
 * Game speed: a slider, its value as the player reads it, and a sample
 * that moves at the speed chosen, so it can be judged without leaving the menu.
 * Dragging changes it; so do left and right while it's highlighted.
 */
function GameSpeed({ focused }: { focused: boolean }) {
  const speed = useSettings((s) => s.gameSpeed);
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
        onChange={(e) => useSettings.getState().setGameSpeed(Number(e.target.value))}
        // The arrow keys reach it as intents, like every other control: not twice.
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) e.preventDefault();
        }}
      />
      <span className="r-setting-ends" aria-hidden="true">
        <span>Slower</span>
        <span>Faster</span>
      </span>
      <span className="r-setting-sample" aria-hidden="true">
        <span className="r-setting-sample-card" />
      </span>
      <span className="r-muted r-setting-note">
        How fast the game goes: its animation, and the steps that pass by themselves. A step that
        waits for you still waits.
      </span>
    </div>
  );
}

/** The player's settings, one under another. */
function Settings() {
  const index = useUi((s) => s.systemIndex);
  const cursorVisible = useUi((s) => s.cursorVisible);
  return (
    <div className="r-system-form r-settings">
      {SETTINGS.map((id, i) => (
        <GameSpeed key={id} focused={cursorVisible && index === i} />
      ))}
    </div>
  );
}

function ReportForm() {
  const draft = useUi((s) => s.reportDraft);
  const [saved, setSaved] = useState<string | null>(null);
  const save = () => {
    const name = downloadReport(buildReport(draft.kind, draft.text.trim(), clientAtOpen()));
    useUi.getState().setReportDraft({ text: "" });
    setSaved(name);
  };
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
              onChange={() => useUi.getState().setReportDraft({ kind: k.id })}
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
        onChange={(e) => {
          setSaved(null);
          useUi.getState().setReportDraft({ text: e.target.value });
        }}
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
          onClick={save}
          disabled={draft.text.trim() === ""}
        >
          Save report
        </button>
      </div>
    </div>
  );
}

function Credits() {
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
const MENU_HINT: Record<Device, string | null> = {
  keyboard: "Esc",
  mouse: "Esc",
  touch: null,
  gamepad: "Select",
};

const TITLES = {
  menu: "Menu",
  settings: "Settings",
  report: "Report a bug or give feedback",
  credits: "Credits",
  players: "Players and seats",
} as const;

export function SystemMenu() {
  const view = useUi((s) => s.system);
  const device = useUi((s) => s.device);
  const onReport = useUi((s) => s.cursorVisible && s.systemIndex === REPORT_INDEX);
  if (!view) return null;
  const key = MENU_HINT[device];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop; Esc closes the menu through the global keyboard handler
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the menu through the global keyboard handler
    <div
      className="r-system-layer"
      onClick={(e) => {
        if (e.target === e.currentTarget) useUi.getState().setSystem(null);
      }}
    >
      <div
        className="r-system r-panel"
        role="dialog"
        aria-label={view === "menu" ? "Game menu" : TITLES[view]}
      >
        <div className="r-menu-head r-system-head">
          <span className="r-menu-title">{TITLES[view]}</span>
          <span className="r-system-tools">
            {/* A report can be filed from any of the menu's screens but its own. */}
            {view !== "report" && (
              <button
                type="button"
                className="r-button r-icon-button"
                data-focused={view === "menu" && onReport}
                aria-label={REPORT_LABEL}
                title={REPORT_LABEL}
                onClick={openReport}
                onPointerEnter={() => {
                  if (view === "menu") useUi.getState().setSystemIndex(REPORT_INDEX);
                }}
              >
                <Glyph name="bug" />
              </button>
            )}
            <button
              type="button"
              className="r-button"
              onClick={() => useUi.getState().setSystem(null)}
            >
              Close {key && <span className="r-key">{key}</span>}
            </button>
          </span>
        </div>
        {/* The header stays put; only what's under it scrolls. */}
        <div className="r-system-body">
          {view === "settings" ? (
            <Settings />
          ) : view === "report" ? (
            <ReportForm />
          ) : view === "credits" ? (
            <Credits />
          ) : view === "players" ? (
            <Players />
          ) : (
            <MenuList />
          )}
        </div>
      </div>
    </div>
  );
}
