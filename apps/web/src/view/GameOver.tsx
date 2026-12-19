/** The end of a game: who got out, the objectives, and the XP earned. */
import { rogueById, rogueName } from "../game/describe.ts";
import { useGame } from "../game/store.ts";

export function GameOver() {
  const state = useGame((s) => s.state);
  const result = state.result;
  if (!result) return null;
  const names = (ids: string[]) => ids.map((id) => rogueName(rogueById(state, id))).join(" and ");
  return (
    <div className="r-over">
      <div className="r-over-panel r-panel" role="dialog" aria-label="Game over">
        <span className="r-menu-title">
          {result.escaped.length > 0 ? "Escaped" : "Caught in the cells"}
        </span>
        {result.escaped.length > 0 && <span>{names(result.escaped)} escaped.</span>}
        {result.dead.length > 0 && <span>{names(result.dead)} died.</span>}
        <div>
          {result.objectives.map((o) => (
            <div key={o.id} className="r-field" style={{ justifyContent: "space-between" }}>
              <span>
                {o.achieved ? "✓" : "✗"} {o.label}
              </span>
              <span className="r-muted">{o.achieved ? `+${o.xp} XP` : "—"}</span>
            </div>
          ))}
        </div>
        <span className="r-menu-title">Total {result.xp} XP</span>
        <div className="r-field">
          <button type="button" className="r-button" onClick={() => useGame.getState().newGame()}>
            New game
          </button>
          <button type="button" className="r-button" onClick={() => useGame.getState().undo()}>
            Undo last move
          </button>
        </div>
      </div>
    </div>
  );
}
