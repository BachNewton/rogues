/**
 * The log: everything that has happened, for a player who missed something or
 * wants the detail. A button under the Alarm opens it as a panel that slides
 * in from the right edge, over the map's right strip and nothing else, and it
 * can stay open while the game is played. Pure views: they draw only their
 * props, which `logData` derives from the game (`game/log.ts`).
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
}

export const EMPTY_LOG: LogData = { rounds: [] };

export function logData(state: GameState): LogData {
  return {
    rounds: logRounds(state).map((round) => ({
      key: round.key,
      title: round.title,
      sections: round.sections.map((s) => ({
        key: s.key,
        title: s.title,
        who: s.rogue ? rogueBadge(rogueById(state, s.rogue)) : null,
        lines: s.lines,
      })),
    })),
  };
}

/** The button that opens the log, and closes it again: at the top right, under the Alarm. */
export function LogButtonView({
  open,
  hint,
  onPress,
}: {
  open: boolean;
  hint: string | null;
  onPress?: () => void;
}) {
  return (
    <button
      type="button"
      className="r-button r-panel r-log-button"
      data-open={open}
      aria-expanded={open}
      onClick={() => onPress?.()}
    >
      Log
      {hint && <span className="r-key">{hint}</span>}
    </button>
  );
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
 * The panel. Its title never scrolls; the rounds do, oldest first, each round's
 * heading staying in view while its lines pass under it. Closed, it's slid
 * off the right edge and takes no input.
 */
export function LogView({
  log,
  open,
  freshFrom = Number.POSITIVE_INFINITY,
  scrollRef,
  onScroll,
  onSlid,
}: {
  log: LogData;
  open: boolean;
  /** Lines from this place in the engine's log on arrived while it was open: highlighted briefly. */
  freshFrom?: number;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
  /** It finished sliding in or out. */
  onSlid?: () => void;
}) {
  return (
    <aside
      className="r-log r-panel"
      data-open={open}
      aria-label="Log"
      inert={!open}
      onTransitionEnd={(e) => {
        if (e.target === e.currentTarget && e.propertyName === "transform") onSlid?.();
      }}
    >
      <h2 className="r-log-title">Log</h2>
      <div className="r-log-scroll" ref={scrollRef} onScroll={onScroll}>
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
    </aside>
  );
}
