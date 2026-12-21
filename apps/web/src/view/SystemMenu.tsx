/** The game menu (Esc): sits over everything, including a pending prompt, which waits underneath. */
import { useState } from "react";
import { buildLabel } from "../build.ts";
import { AI_USE, ART, PEOPLE } from "../credits.ts";
import { buildReport, downloadReport } from "../report/report.ts";
import { type ReportKind, useUi } from "../ui/store.ts";
import { clientAtOpen, runSystemItem, SYSTEM_ITEMS } from "../ui/systemMenu.ts";
import { HINTS } from "./Hud.tsx";
import { JoinList, MultiplayerMenu, SeatPicker } from "./OnlineMenu.tsx";

const KINDS: { id: ReportKind; label: string }[] = [
  { id: "bug", label: "Bug" },
  { id: "feedback", label: "Feedback" },
];

function MenuList() {
  const index = useUi((s) => s.systemIndex);
  const cursorVisible = useUi((s) => s.cursorVisible);
  return (
    <>
      {SYSTEM_ITEMS.map((item, i) => (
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
      <dl className="r-credits-people">
        {PEOPLE.map((p) => (
          <div key={p.role}>
            <dt className="r-muted">{p.role}</dt>
            <dd>{p.name}</dd>
          </div>
        ))}
      </dl>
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

const TITLES = {
  menu: "Menu",
  report: "Report a bug or give feedback",
  credits: "Credits",
  multiplayer: "Multiplayer",
  join: "Join online game",
  seat: "Choose seat",
} as const;

export function SystemMenu() {
  const view = useUi((s) => s.system);
  const device = useUi((s) => s.device);
  if (!view) return null;
  const key = HINTS[device].menu;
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
          <button
            type="button"
            className="r-button"
            onClick={() => useUi.getState().setSystem(null)}
          >
            Close {key && <span className="r-key">{key}</span>}
          </button>
        </div>
        {/* The header stays put; only what's under it scrolls. */}
        <div className="r-system-body">
          {view === "report" ? (
            <ReportForm />
          ) : view === "credits" ? (
            <Credits />
          ) : view === "multiplayer" ? (
            <MultiplayerMenu />
          ) : view === "join" ? (
            <JoinList />
          ) : view === "seat" ? (
            <SeatPicker />
          ) : (
            <MenuList />
          )}
        </div>
        {view === "menu" && <div className="r-system-foot r-muted r-build">{buildLabel()}</div>}
      </div>
    </div>
  );
}
