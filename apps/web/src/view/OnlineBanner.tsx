/**
 * Only when something is known to be wrong with the game's room: the
 * connection failed, the room's game doesn't replay on this build, or players
 * are on different builds. While nothing has failed there is nothing to show:
 * the room is assumed to be there.
 */

export interface RoomNoticeData {
  /** The connection closed, or a message couldn't be sent. */
  offline: boolean;
  /** Why the room's game doesn't replay on this build. */
  divergence: string | null;
  /** Players are on different builds. */
  otherBuild: boolean;
}

export function RoomNoticeView({
  notice,
  onReconnect,
}: {
  notice: RoomNoticeData;
  onReconnect?: () => void;
}) {
  return (
    <aside className="r-online-banner r-panel" aria-label="The game's room">
      {notice.offline && (
        <span className="r-online-line">
          <span className="r-report-warning">The game can't be reached.</span>
          <button type="button" className="r-button" onClick={() => onReconnect?.()}>
            Reconnect
          </button>
        </span>
      )}
      {notice.divergence && <span className="r-report-warning">{notice.divergence}</span>}
      {notice.otherBuild && (
        <span className="r-report-warning">
          Players are on different versions of the game. Reload the page to get the latest.
        </span>
      )}
    </aside>
  );
}
