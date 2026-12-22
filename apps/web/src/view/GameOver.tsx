/**
 * The end of a game: who got out, the objectives, and the XP earned. A pure
 * view (`GameOverView`), drawn from the game's result by `gameOverData`.
 */
import type { GameState } from "@rogues/engine";
import { rogueById, rogueName } from "../game/describe.ts";
import { Glyph } from "./Glyph.tsx";
import { Button, Panel } from "./kit.tsx";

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

/**
 * The game is over: what came of it, and the one way on. The game stays in its
 * room; Title screen takes this player back to the title screen.
 */
export function GameOverView({ over, onLeave }: { over: GameOverData; onLeave?: () => void }) {
  return (
    <Panel
      className="r-over-panel"
      role="dialog"
      label="Game over"
      title={over.escaped ? "Escaped" : "Caught in the cells"}
      actions={
        <Button kind="primary" onPress={onLeave}>
          Title screen
        </Button>
      }
    >
      <div className="r-over-body">
        {over.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <ul className="r-over-objectives">
          {over.objectives.map((o) => (
            <li key={o.id} data-achieved={o.achieved}>
              <Glyph name={o.achieved ? "success" : "failure"} />
              <span className="r-over-label">{o.label}</span>
              <span className="r-over-xp">{o.achieved ? `+${o.xp} XP` : "—"}</span>
            </li>
          ))}
        </ul>
        <p className="r-over-total">Total {over.xp} XP</p>
      </div>
    </Panel>
  );
}
