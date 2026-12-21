/**
 * Recent's view: the newest few lines of the log, newest first, under the round
 * status. A pure view: it draws only its props, which `recentData` derives from
 * a scene. Holding it still while it's read is the caller's (`onHold`).
 */
import type { GameState } from "@rogues/engine";
import { describeEvent } from "../game/events.ts";
import type { Device } from "../ui/store.ts";
import type { Scene } from "./scene.ts";

const LINES = 5;

const LOG_HINT: Record<Device, string | null> = {
  keyboard: "L",
  mouse: "L",
  touch: null,
  gamepad: "Y",
};

export interface RecentLine {
  /** The event's place in the log. */
  index: number;
  text: string;
  /** It arrived while the page was open: highlighted briefly. */
  fresh: boolean;
}

export interface RecentData {
  lines: RecentLine[];
  /** The key or button that opens the full log. */
  hint: string | null;
}

/**
 * The newest lines among the first `shown` events of the log (all of it, unless
 * Recent is held still). Events from `freshFrom` on are news.
 */
export function recentData(
  { state, ui }: Scene,
  shown: number = state.log.length,
  freshFrom: number = state.log.length,
): RecentData {
  return {
    lines: recentLines(state, Math.min(shown, state.log.length), freshFrom),
    hint: LOG_HINT[ui.device],
  };
}

function recentLines(state: GameState, shown: number, freshFrom: number): RecentLine[] {
  const lines: RecentLine[] = [];
  for (let i = shown - 1; i >= 0 && lines.length < LINES; i--) {
    const e = state.log[i];
    const text = e ? describeEvent(state, e) : null;
    if (text) lines.push({ index: i, text, fresh: i >= freshFrom });
  }
  return lines;
}

/**
 * The list has a fixed size and shows only whole lines (the oldest that don't
 * fit aren't shown). While the pointer or focus is on it, it asks to be held
 * still (`onHold(true)`), so the line being read never moves.
 */
export function RecentView({
  recent,
  onOpenLog,
  onHold,
}: {
  recent: RecentData;
  onOpenLog?: () => void;
  onHold?: (held: boolean) => void;
}) {
  return (
    <section
      className="r-recent"
      aria-label="Recent"
      aria-live="polite"
      onPointerEnter={() => onHold?.(true)}
      onPointerLeave={() => onHold?.(false)}
      onFocus={() => onHold?.(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onHold?.(false);
      }}
    >
      <button type="button" className="r-recent-head" onClick={() => onOpenLog?.()}>
        Full log{recent.hint ? ` · ${recent.hint}` : ""}
      </button>
      {recent.lines.map((l) => (
        <div key={l.index} className="r-recent-line" data-fresh={l.fresh}>
          {l.text}
        </div>
      ))}
    </section>
  );
}
