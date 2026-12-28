/**
 * The end of a game: who got out, the objectives, and the XP earned. A pure
 * view (`GameOverView`), drawn from the game's result by `gameOverData`.
 */
import type { GameState } from "@rogues/engine";
import { listed } from "@rogues/engine";
import { rogueName } from "../game/describe.ts";
import { Button, Panel } from "./kit.tsx";
import { ObjectiveList, type ObjectivesData, objectivesData } from "./Objectives.tsx";

export interface GameOverData {
  escaped: boolean;
  /** "Spider and Lydia escaped." and "Zara died.", as they apply. */
  lines: string[];
  objectives: ObjectivesData;
}

export function gameOverData(state: GameState): GameOverData | null {
  const result = state.result;
  if (!result) return null;
  const names = (ids: string[]) => listed(ids.map((id) => rogueName(state, id)));
  return {
    escaped: result.escaped.length > 0,
    lines: [
      ...(result.escaped.length > 0 ? [`${names(result.escaped)} escaped.`] : []),
      ...(result.dead.length > 0 ? [`${names(result.dead)} died.`] : []),
    ],
    objectives: objectivesData(state),
  };
}

/**
 * The scenario is over: what came of it, and the one way on. It takes only the
 * player who presses it to the campaign's lobby, where the storybook has what
 * they did; everyone else reads on until they press it too.
 */
export function GameOverView({ over, onLobby }: { over: GameOverData; onLobby?: () => void }) {
  return (
    <Panel
      className="r-over-panel"
      role="dialog"
      label="The scenario is over"
      title={over.escaped ? "Escaped" : "Caught in the cells"}
      actions={
        <Button kind="primary" onPress={onLobby}>
          Back to the lobby
        </Button>
      }
    >
      <div className="r-over-body">
        {over.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <ObjectiveList objectives={over.objectives} />
        <p className="r-over-total">Total {over.objectives.xp} XP</p>
      </div>
    </Panel>
  );
}
