/**
 * The notice about the game's room, only when something is known to be wrong:
 * the connection failed, the room's game doesn't replay on this build, or
 * players are on different builds. While nothing has failed there is nothing to
 * show: the room is assumed to be there. A scenario begun on an older version
 * shows this notice alone, in its place.
 */

import { Button, Panel } from "./kit.tsx";

export interface RoomNoticeData {
  /** The scenario was begun on an older version of the engine, and this many are still playing it: nothing else is wrong. */
  outdated?: { playing: number };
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
  onRestart,
}: {
  notice: RoomNoticeData;
  onReconnect?: () => void;
  onLeave?: () => void;
  /** Ends the scenario, and goes to the campaign's lobby. */
  onRestart?: () => void;
}) {
  return (
    <Panel
      as="aside"
      className="r-online-banner"
      label="The game's room"
      actions={
        notice.outdated !== undefined ? (
          <>
            <Button kind={notice.outdated.playing > 0 ? "primary" : "plain"} onPress={onLeave}>
              Title screen
            </Button>
            {notice.outdated.playing === 0 && (
              <Button kind="primary" onPress={onRestart}>
                To the lobby
              </Button>
            )}
          </>
        ) : notice.offline ? (
          <Button onPress={onReconnect}>Reconnect</Button>
        ) : undefined
      }
    >
      <div className="r-notice-lines">
        {notice.outdated !== undefined && (
          <p>
            {notice.outdated.playing > 0
              ? "They're still playing a scenario they started on an older version of the game. You can join once they've finished it."
              : "This scenario was started on an older version of the game, so it has to start over. The rest of the campaign is as you left it."}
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
