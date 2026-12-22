/**
 * The end of a game: who got out, the objectives, and the XP earned. A pure
 * view (`GameOverView`), drawn from the game's result by `gameOverData`.
 */
import type { GameState } from "@rogues/engine";
import { rogueById, rogueName } from "../game/describe.ts";

export interface GameOverData {
  escaped: boolean;
  /** "Spider and Lydia escaped." and "Zara died.", as they apply. */
  lines: string[];
  objectives: { id: string; label: string; achieved: boolean; xp: number }[];
  xp: number;
}

export function gameOverData(state: GameState): GameOverData | null {
  const result = state.result;
  if (!result) return null;
  const names = (ids: string[]) => ids.map((id) => rogueName(rogueById(state, id))).join(" and ");
  return {
    escaped: result.escaped.length > 0,
    lines: [
      ...(result.escaped.length > 0 ? [`${names(result.escaped)} escaped.`] : []),
      ...(result.dead.length > 0 ? [`${names(result.dead)} died.`] : []),
    ],
    objectives: result.objectives,
    xp: result.xp,
  };
}

export function GameOverView({
  over,
  onNewGame,
  onUndo,
}: {
  over: GameOverData;
  onNewGame?: () => void;
  onUndo?: () => void;
}) {
  return (
    <div className="r-over-panel r-panel" role="dialog" aria-label="Game over">
      <span className="r-menu-title">{over.escaped ? "Escaped" : "Caught in the cells"}</span>
      {over.lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
      <div>
        {over.objectives.map((o) => (
          <div key={o.id} className="r-field" style={{ justifyContent: "space-between" }}>
            <span>
              {o.achieved ? "✓" : "✗"} {o.label}
            </span>
            <span className="r-muted">{o.achieved ? `+${o.xp} XP` : "—"}</span>
          </div>
        ))}
      </div>
      <span className="r-menu-title">Total {over.xp} XP</span>
      <div className="r-field">
        <button type="button" className="r-button" onClick={() => onNewGame?.()}>
          New game
        </button>
        <button type="button" className="r-button" onClick={() => onUndo?.()}>
          Undo last move
        </button>
      </div>
    </div>
  );
}
