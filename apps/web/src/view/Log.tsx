/**
 * The log: a small button at the top left, under the objectives' summary, that
 * opens the whole log in a panel down the left side of the map, and closes it
 * again (`Left.tsx` places both). It is for a player who missed something or
 * wants the detail: every round, with its phases and turns, oldest first. It
 * can stay open while the game is played. Pure views: they draw only their
 * props, which `logData` derives from the game (`game/log.ts`).
 */
import type { GameState } from "@rogues/engine";
import { rogueById } from "../game/describe.ts";
import { type LogLine, logRounds } from "../game/log.ts";
import type { Device } from "../ui/store.ts";
import { Glyph } from "./Glyph.tsx";
import { Button, Panel } from "./kit.tsx";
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

/** The button is always there and is the one control: it opens the panel and closes it again. */
export function LogButton({
  open,
  hint,
  onToggle,
}: {
  open: boolean;
  /** The key or button that opens and closes it. */
  hint: string | null;
  onToggle?: () => void;
}) {
  return (
    <Button
      className="r-left-button"
      icon="log"
      label={open ? "Close the log" : "Open the log"}
      hint={hint}
      expanded={open}
      onPress={onToggle}
    />
  );
}

/**
 * The panel: the rounds, oldest first, which scroll, each round's heading
 * staying in view while its lines pass under it.
 */
export function LogPanelView({
  log,
  freshFrom = Number.POSITIVE_INFINITY,
  scrollRef,
  onScroll,
}: {
  log: LogData;
  /** Lines from this place in the engine's log on are news: highlighted briefly as they arrive. */
  freshFrom?: number;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: () => void;
}) {
  return (
    <Panel
      as="section"
      className="r-log-panel"
      label="Log"
      bodyClassName="r-log-scroll"
      bodyRef={scrollRef}
      onBodyScroll={onScroll}
    >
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
    </Panel>
  );
}
