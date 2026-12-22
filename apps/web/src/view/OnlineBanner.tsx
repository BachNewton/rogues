/**
 * Only when something is known to be wrong with the game's room: the
 * connection failed, the room's game doesn't replay on this build, or players
 * are on different builds. While nothing has failed there is nothing to show:
 * the room is assumed to be there.
 */

import { Button, Panel } from "./kit.tsx";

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
    <Panel
      as="aside"
      className="r-online-banner"
      label="The game's room"
      actions={notice.offline ? <Button onPress={onReconnect}>Reconnect</Button> : undefined}
    >
      <div className="r-notice-lines">
        {notice.offline && <p className="r-report-warning">The game can't be reached.</p>}
        {notice.divergence && <p className="r-report-warning">{notice.divergence}</p>}
        {notice.otherBuild && (
          <p className="r-report-warning">
            Players are on different versions of the game. Reload the page to get the latest.
          </p>
        )}
      </div>
    </Panel>
  );
}
