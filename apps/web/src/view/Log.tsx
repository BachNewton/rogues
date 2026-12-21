/**
 * What came before, under the "now" box in the same column: the newest lines
 * of the log, newest first. Its heading opens it, in place, into the whole
 * log, for a player who missed something or wants the detail: every round,
 * with its phases and turns, oldest first; and closes it again. It can stay
 * open while the game is played. A pure view: it draws only its props, which
 * `logData` derives from the game (`game/log.ts`).
 */
import type { GameState } from "@rogues/engine";
import { rogueById } from "../game/describe.ts";
import { type LogLine, logRounds } from "../game/log.ts";
import type { Device } from "../ui/store.ts";
import { Glyph } from "./Glyph.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";

/** The key or button that opens and closes the log. */
export const LOG_HINT: Record<Device, string | null> = {
  keyboard: "L",
  mouse: "L",
  touch: null,
  gamepad: "Y",
};

export interface LogSectionData {
  key: string;
  /** A phase's name; null for a rogue's turn, and for what came before the first round. */
  title: string | null;
  /** Whose turn it is, for a turn. */
  who: RogueBadge | null;
  lines: LogLine[];
}

export interface LogData {
  rounds: { key: string; title: string; sections: LogSectionData[] }[];
  /** The newest lines, newest first: what shows while the log is closed. */
  recent: LogLine[];
}

/** How many of the newest lines are offered while the log is closed; the column shows as many as fit whole. */
const RECENT = 12;

export function logData(state: GameState): LogData {
  const rounds = logRounds(state);
  return {
    rounds: rounds.map((round) => ({
      key: round.key,
      title: round.title,
      sections: round.sections.map((s) => ({
        key: s.key,
        title: s.title,
        who: s.rogue ? rogueBadge(rogueById(state, s.rogue)) : null,
        lines: s.lines,
      })),
    })),
    recent: rounds
      .flatMap((r) => r.sections.flatMap((s) => s.lines))
      .slice(-RECENT)
      .reverse(),
  };
}

function Line({ line, fresh }: { line: LogLine; fresh: boolean }) {
  return (
    <li className="r-log-line" data-fresh={fresh} data-kind={line.test ? "test" : undefined}>
      <span>
        {line.text}
        {line.times > 1 && <span className="r-log-times"> ×{line.times}</span>}
      </span>
      {line.test && (
        <span className="r-log-test">
          <span>{line.test.sum}</span>
          <span className="r-log-outcome" data-success={line.test.success}>
            <Glyph name={line.test.success ? "success" : "failure"} />
            {line.test.success ? "Success" : "Failure"}
          </span>
        </span>
      )}
    </li>
  );
}

/**
 * Closed, the newest lines, newest first, as many as fit whole. Open, the
 * whole log in the same place: its heading never scrolls; the rounds do,
 * oldest first, each round's heading staying in view while its lines pass
 * under it.
 */
export function LogView({
  log,
  open,
  hint,
  freshFrom = Number.POSITIVE_INFINITY,
  scrollRef,
  onScroll,
  onToggle,
}: {
  log: LogData;
  open: boolean;
  /** The key or button that opens and closes it. */
  hint: string | null;
  /** Lines from this place in the engine's log on are news: highlighted briefly as they arrive. */
  freshFrom?: number;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  onToggle?: () => void;
}) {
  return (
    <section className="r-log" data-open={open} aria-label="Log">
      <button
        type="button"
        className="r-log-head"
        aria-expanded={open}
        title={open ? "Show only the newest lines" : "Open the whole log"}
        onClick={() => onToggle?.()}
      >
        <span className="r-log-title">{open ? "Log" : "Before"}</span>
        {hint && <span className="r-key">{hint}</span>}
      </button>
      {open ? (
        <div className="r-log-scroll r-panel" ref={scrollRef} onScroll={onScroll}>
          {log.rounds.map((round) => (
            <section key={round.key} className="r-log-round">
              <h3 className="r-log-round-title">{round.title}</h3>
              {round.sections.map((s) => (
                <div key={s.key} className="r-log-section">
                  {s.who ? (
                    <h4 className="r-log-section-title">
                      <RogueName who={s.who} />
                      's turn
                    </h4>
                  ) : (
                    s.title && <h4 className="r-log-section-title">{s.title}</h4>
                  )}
                  <ul className="r-log-lines">
                    {s.lines.map((line) => (
                      <Line key={line.index} line={line} fresh={line.index >= freshFrom} />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <ol className="r-log-recent">
          {log.recent.map((line) => (
            <Line key={line.index} line={line} fresh={line.index >= freshFrom} />
          ))}
        </ol>
      )}
    </section>
  );
}
