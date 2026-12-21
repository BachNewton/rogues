/**
 * Only when something is known to be wrong with the game's room: the
 * connection failed, the room's game doesn't replay on this build, or players
 * are on different builds. While nothing has failed there is nothing to show:
 * the room is assumed to be there.
 */
import { BUILD } from "../build.ts";
import { reconnect, useOnline } from "../net/online.ts";

export function OnlineBanner() {
  const room = useOnline((s) => s.room);
  const offline = useOnline((s) => s.connection === "offline");
  const players = useOnline((s) => s.players);
  const divergence = useOnline((s) => s.divergence);
  const otherBuild = players.some((p) => p.build !== "" && p.build !== BUILD.commit);
  if (!room || !(offline || divergence || otherBuild)) return null;
  return (
    <aside className="r-online-banner r-panel" aria-label="The game's room">
      {offline && (
        <span className="r-online-line">
          <span className="r-report-warning">The game can't be reached.</span>
          <button type="button" className="r-button" onClick={reconnect}>
            Reconnect
          </button>
        </span>
      )}
      {divergence && <span className="r-report-warning">{divergence}</span>}
      {otherBuild && (
        <span className="r-report-warning">
          Players are on different versions of the game. Reload the page to get the latest.
        </span>
      )}
    </aside>
  );
}
