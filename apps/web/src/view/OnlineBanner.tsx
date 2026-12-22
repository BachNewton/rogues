/**
 * The notice about the game's room, only when something is known to be wrong:
 * the connection failed, the room's game doesn't replay on this build, or
 * players are on different builds. While nothing has failed there is nothing to
 * show: the room is assumed to be there. An out-of-date game shows this notice
 * alone, in place of the game.
 */

import { Button, Panel } from "./kit.tsx";

export interface RoomNoticeData {
  /** The room, when its game was started on another version of the engine: nothing else is wrong with it. */
  outdated?: string;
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
  onLeave,
}: {
  notice: RoomNoticeData;
  onReconnect?: () => void;
  onLeave?: () => void;
}) {
  return (
    <Panel
      as="aside"
      className="r-online-banner"
      label="The game's room"
      actions={
        notice.outdated !== undefined ? (
          <Button kind="primary" onPress={onLeave}>
            Title screen
          </Button>
        ) : notice.offline ? (
          <Button onPress={onReconnect}>Reconnect</Button>
        ) : undefined
      }
    >
      <div className="r-notice-lines">
        {notice.outdated !== undefined && (
          <p>
            The game {notice.outdated} was started on an older version, so it can't be played any
            more.
          </p>
        )}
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
