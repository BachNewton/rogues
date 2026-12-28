/**
 * The title screen's list of campaigns to join: those someone is in now, and
 * those this device has played. Each row says who plays in it and when it was
 * last played, then the scenario and how far into it they are, with which
 * rogues. Pure views.
 */
import { getRogueDef, listed, type RogueId } from "@rogues/engine";
import type { RoomCode, RoomSummary } from "@rogues/server/protocol";
import { scenarioName } from "../ui/storybook.ts";
import { Button, MenuItem, Panel } from "./kit.tsx";
import { nameOf, playedBy } from "./People.ts";
import { RogueToken } from "./RogueBadge.tsx";

/** The day something was last played, as people say it: "Today", "Yesterday", "Saturday", "14 Dec". */
export function lastPlayed(then: number, now: number): string {
  const midnight = (at: number) => new Date(at).setHours(0, 0, 0, 0);
  // Rounded: a day the clocks change is an hour longer or shorter.
  const days = Math.round((midnight(now) - midnight(then)) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const date = new Date(then);
  if (days < 7) return date.toLocaleDateString("en-GB", { weekday: "long" });
  const year = date.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year });
}

/** Who a campaign of this player's is played by: whoever has played in it or is in it now, and they themselves. */
function whose(room: RoomSummary, me: { who: string; name: string }): string {
  return playedBy([me, ...room.people, ...room.players], me);
}

/** How far into its scenario a campaign is. */
export function howFar(room: RoomSummary, stamp: string): string {
  const playing = room.players.length > 0;
  if (room.round === null) {
    if (playing) return "In the lobby";
    return room.finished ? "Finished" : "Not started";
  }
  if (room.stamp === stamp) return `Round ${room.round}`;
  // Begun on another version of the rules, which this one can't go on with.
  return playing ? "On another version" : "Has to start over";
}

/** The list as it stands: loading (null) or the campaigns, or why it failed. */
export interface CampaignListData {
  rooms: RoomSummary[] | null;
  /** The campaigns this device has played. */
  mine: readonly RoomCode[];
  error: string | null;
  /** This build's stamp: a scenario with another can't be played here. */
  stamp: string;
  now: number;
  /** This player, to say "you" for them. */
  me: { who: string; name: string };
}

function Row({
  room,
  list,
  heldAt,
  onOpen,
  onDelete,
}: {
  room: RoomSummary;
  list: CampaignListData;
  heldAt?: number | undefined;
  onOpen?: ((code: string) => void) | undefined;
  onDelete?: ((room: RoomSummary) => void) | undefined;
}) {
  const mine = list.mine.includes(room.code);
  const playing = room.players.length > 0;
  // Those in it play on another version, so there is no joining them. A player of it can still see how it stands.
  const shut = !mine && room.stamp !== null && room.stamp !== list.stamp;
  // In the lobby there is no scenario yet, only the last one.
  const scenario = playing && room.round === null ? null : room.scenario;
  return (
    <MenuItem
      className="r-campaign"
      disabled={shut}
      onPress={() => onOpen?.(room.code)}
      {...(mine ? { onLongPress: () => onDelete?.(room), heldAt } : {})}
    >
      <span className="r-campaign-who">
        {mine ? whose(room, list.me) : listed(room.players.map(nameOf))}
      </span>
      <span className="r-campaign-when">
        {playing ? "Playing now" : lastPlayed(room.lastPlayed, list.now)}
      </span>
      <span className="r-campaign-far">
        {scenario && `${scenarioName(scenario)} · `}
        <b>{howFar(room, list.stamp)}</b>
      </span>
      <Tokens rogues={room.rogues} />
    </MenuItem>
  );
}

function Tokens({ rogues }: { rogues: readonly RogueId[] }) {
  const names = rogues.map((id) => getRogueDef(id).name);
  if (names.length === 0) return <span />;
  return (
    <span className="r-campaign-rogues" role="img" aria-label={listed(names)}>
      {rogues.map((id) => (
        <RogueToken key={id} who={getToken(id)} size="thumb" />
      ))}
    </span>
  );
}

function getToken(id: RogueId): { defId: string; name: string } {
  const def = getRogueDef(id);
  return { defId: def.id, name: def.name };
}

export function CampaignListView({
  list,
  heldAt,
  onOpen,
  onDelete,
  onRefresh,
}: {
  list: CampaignListData;
  /** Shows the first campaign part-way through a long press, from 0 to 1: for an example. */
  heldAt?: number | undefined;
  onOpen?: (code: string) => void;
  onDelete?: (room: RoomSummary) => void;
  onRefresh?: () => void;
}) {
  const { rooms, error } = list;
  return (
    <section className="r-campaigns" aria-label="Campaigns to join" data-native-keys="">
      <div className="r-campaigns-rows">
        {error && <span className="r-menu-empty r-report-warning">{error}</span>}
        {rooms === null && !error && <span className="r-menu-empty">Loading…</span>}
        {rooms?.length === 0 && <span className="r-menu-empty">Nobody is playing right now.</span>}
        {rooms?.map((room, i) => (
          <Row
            key={room.code}
            room={room}
            list={list}
            heldAt={i === 0 ? heldAt : undefined}
            onOpen={onOpen}
            onDelete={onDelete}
          />
        ))}
      </div>
      <Button onPress={onRefresh}>Refresh</Button>
    </section>
  );
}

/** Asks before deleting a campaign, over the list: it can't be undone, so it says whose it is. A pure view. */
export function DeleteCampaignView({
  room,
  me,
  onDelete,
  onClose,
}: {
  room: RoomSummary;
  me: { who: string; name: string };
  onDelete?: () => void;
  onClose?: () => void;
}) {
  const title = "Delete this campaign?";
  return (
    <Panel
      role="dialog"
      className="r-online-delete"
      label={title}
      title={title}
      leave={{ label: "Close", onPress: onClose }}
      actions={
        <Button kind="primary" onPress={onDelete}>
          Delete
        </Button>
      }
      // Its keys are native, as the list's are; only Esc reaches the game, to close it.
      data={{ "data-native-keys": "" }}
    >
      <div className="r-notice-lines">
        <p>
          {whose(room, me)}
          {room.players.length > 0 && `. Playing now: ${listed(room.players.map(nameOf))}`}
        </p>
        <p>It's deleted for everyone in it, and this can't be undone.</p>
      </div>
    </Panel>
  );
}
