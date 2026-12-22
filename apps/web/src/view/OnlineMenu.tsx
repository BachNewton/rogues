/** The screens about a game's room: the list of games to join and deleting them, and who plays which rogue in this one. Pure views. */
import { getRogueDef, type RogueId, type RogueState } from "@rogues/engine";
import type { Player, RoomSummary } from "@rogues/server/protocol";
import type { Deleting } from "../ui/store.ts";
import { Button, MenuItem, Panel } from "./kit.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";

function rogueName(defId: string): string {
  try {
    return getRogueDef(defId).name;
  } catch {
    return defId;
  }
}

/** A player as others see them: their name, or "Someone" until they give one. */
function playerName(player: Player): string {
  return player.name.trim() || "Someone";
}

/** "Alex", "Alex & Sarah", "Alex, Sarah & Tom". */
function listed(names: readonly string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
}

/** "Spider & Lydia", "Spider, Lydia, Zara & Falo". */
function team(rogues: readonly string[]): string {
  return listed(rogues.map(rogueName));
}

/** "Alex as Spider & Lydia", "Sarah spectating", "Tom choosing a seat". */
function seatedAs(player: Player): string {
  if (!player.chosen) return `${playerName(player)} choosing a seat`;
  return player.seats.length > 0
    ? `${playerName(player)} as ${team(player.seats)}`
    : `${playerName(player)} spectating`;
}

/** Who is in a room, then the rogues nobody there plays, while it can be joined: "Alex as Spider · Lydia open". */
function whoIsIn(room: RoomSummary, outdated: boolean): string {
  if (room.players.length === 0) return "Nobody in it";
  if (outdated) return room.players.map(seatedAs).join(", ");
  const open = room.rogues.filter((r) => !room.players.some((p) => p.seats.includes(r)));
  const players = room.players.map(seatedAs).join(", ");
  return open.length > 0 ? `${players} · ${team(open)} open` : players;
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function ago(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** The list of games as it stands: loading (null), or the games, with when it was updated; or why it failed. */
export interface JoinListData {
  rooms: RoomSummary[] | null;
  updated: number | null;
  error: string | null;
  /** This build's stamp: a game with another can't be played here. */
  stamp: string;
  /** The time "5 min ago" counts back from. */
  now: number;
}

/** The games in the list that were started on another version of the engine, so can't be played here. */
export function outdatedRooms({ rooms, stamp }: JoinListData): RoomSummary[] {
  return rooms?.filter((room) => room.stamp !== stamp) ?? [];
}

/**
 * The games there are: pressing one goes to it, and each can be deleted. An
 * out-of-date one is dimmed, says so, and can only be deleted. A pure view; its
 * footer is `JoinListActions` and `joinListNote`.
 */
export function JoinListView({
  list,
  onJoin,
  onDelete,
}: {
  list: JoinListData;
  onJoin?: (code: string) => void;
  onDelete?: (room: RoomSummary) => void;
}) {
  const { rooms, error, now } = list;
  const outdated = new Set(outdatedRooms(list));
  return (
    <div className="r-online-list" data-native-keys>
      {error && <span className="r-menu-empty r-report-warning">{error}</span>}
      {rooms === null && !error && <span className="r-menu-empty">Loading games…</span>}
      {rooms?.length === 0 && <span className="r-menu-empty">No games to join right now.</span>}
      {rooms?.map((room) => (
        <div key={room.code} className="r-online-row">
          <MenuItem
            className="r-online-room"
            disabled={outdated.has(room)}
            onPress={() => onJoin?.(room.code)}
          >
            <span>
              <span className="r-online-code">{room.code}</span> {team(room.rogues)}
            </span>
            <span className="r-online-detail">
              Round {room.round} · {ago(room.lastPlayed, now)} · {whoIsIn(room, outdated.has(room))}
            </span>
            {outdated.has(room) && (
              <span className="r-online-outdated">Started on an older version of the game</span>
            )}
          </MenuItem>
          <Button label={`Delete ${room.code}`} onPress={() => onDelete?.(room)}>
            Delete
          </Button>
        </div>
      ))}
    </div>
  );
}

/** When the list was last loaded, at its footer's left; null while it loads. */
export function joinListNote({ rooms, updated }: JoinListData): string | null {
  return rooms && updated !== null ? `Updated ${new Date(updated).toLocaleTimeString()}` : null;
}

/**
 * Delete outdated games, while the list has any; and Refresh, which empties the
 * list while it reloads, so a press always visibly does something.
 */
export function JoinListActions({
  list,
  onDeleteOutdated,
  onRefresh,
}: {
  list: JoinListData;
  onDeleteOutdated?: ((rooms: RoomSummary[]) => void) | undefined;
  onRefresh?: (() => void) | undefined;
}) {
  const outdated = outdatedRooms(list);
  return (
    <>
      {outdated.length > 0 && (
        <Button onPress={() => onDeleteOutdated?.(outdated)}>Delete outdated games</Button>
      )}
      <Button onPress={onRefresh}>Refresh</Button>
    </>
  );
}

/**
 * Who is in these games: "Alex & Sarah are in it now, …". Each name once,
 * however many tabs or games they are in; the players without a name are
 * counted together.
 */
function whoLeaves(rooms: readonly RoomSummary[]): string {
  const players = rooms.flatMap((room) => room.players);
  const it = rooms.length === 1 ? "it" : "them";
  if (players.length === 0) return `Nobody is in ${it}.`;
  const names = [...new Set(players.map((p) => p.name.trim()).filter((name) => name !== ""))];
  const unnamed = players.filter((p) => p.name.trim() === "").length;
  if (unnamed > 0) {
    const others = unnamed === 1 ? "one other player" : `${unnamed} other players`;
    names.push(names.length > 0 ? others : unnamed === 1 ? "Someone" : `${unnamed} players`);
  }
  const one = names.length === 1 && unnamed < 2;
  return `${listed(names)} ${one ? "is" : "are"} in ${it} now, and will be sent to the title screen.`;
}

/**
 * Asks before deleting, in the list's place: one game, or every out-of-date
 * one. It says who is in them, because deleting can't be undone. A pure view.
 */
export function DeleteGamesView({
  deleting,
  onDelete,
  onBack,
}: {
  deleting: Deleting;
  onDelete?: (codes: string[]) => void;
  onBack?: () => void;
}) {
  const rooms = deleting.kind === "game" ? [deleting.room] : deleting.rooms;
  const title =
    deleting.kind === "game"
      ? `Delete the game ${deleting.room.code}?`
      : `Delete ${rooms.length} outdated game${rooms.length === 1 ? "" : "s"}?`;
  return (
    <Panel
      className="r-title-panel"
      label={title}
      title={title}
      leave={{ label: "Back", onPress: onBack }}
      actions={
        <Button kind="primary" onPress={() => onDelete?.(rooms.map((room) => room.code))}>
          Delete
        </Button>
      }
      // As the list's: its keys are native, and only Esc reaches the game, to go back to the list.
      data={{ "data-native-keys": "" }}
    >
      <div className="r-notice-lines">
        {deleting.kind === "game" && (
          <p>
            {team(deleting.room.rogues)}, round {deleting.room.round}.
          </p>
        )}
        <p>{whoLeaves(rooms)}</p>
        <p>This can't be undone.</p>
      </div>
    </Panel>
  );
}

/** Who plays which rogue in this room, as the Players and seats screen shows it. */
export interface PlayersData {
  room: string | null;
  connection: "online" | "connecting" | "offline";
  /** The player's own name, as typed. */
  name: string;
  /** A toggle per rogue: whether this player holds it, and everyone who does ("You, Sarah", "No player"). */
  seats: { id: RogueId; badge: RogueBadge; name: string; mine: boolean; who: string }[];
  /** Everyone else watching or still choosing: "Sarah spectating, Tom choosing a seat"; null for nobody. */
  watching: string | null;
  /** The player has chosen to hold no rogue. */
  spectating: boolean;
  /** The player holds every rogue already. */
  holdsAll: boolean;
}

export function playersData(
  rogues: readonly RogueState[],
  online: {
    room: string | null;
    connection: PlayersData["connection"];
    name: string;
    seats: readonly string[];
    chosen: boolean;
    players: readonly Player[];
    me: string | null;
  },
): PlayersData {
  const others = online.players.filter((p) => p.id !== online.me);
  const watching = others.filter((p) => p.seats.length === 0);
  return {
    room: online.room,
    connection: online.connection,
    name: online.name,
    seats: rogues.map((r) => {
      const mine = online.seats.includes(r.id);
      const holders = [
        ...(mine ? ["You"] : []),
        ...others.filter((p) => p.seats.includes(r.id)).map(playerName),
      ];
      return {
        id: r.id,
        badge: rogueBadge(r),
        name: rogueName(r.defId),
        mine,
        who: holders.length > 0 ? holders.join(", ") : "No player",
      };
    }),
    watching: watching.length > 0 ? watching.map(seatedAs).join(", ") : null,
    spectating: online.chosen && online.seats.length === 0,
    holdsAll: online.seats.length === rogues.length,
  };
}

/**
 * Who plays which rogue in this room. Each rogue is a toggle: pressing it takes
 * the seat or lets it go. A player may hold several, or none and watch. Seats
 * are shared, so taking one takes it from nobody: each rogue lists everyone who
 * holds them, and a player who wants to leave a rogue to someone else lets go
 * of it here. A pure view.
 */
export function PlayersView({
  players,
  copied,
  onCopy,
  onName,
  onNameDone,
  onToggle,
}: {
  players: PlayersData;
  /** The invite link was just copied. */
  copied: boolean;
  onCopy?: () => void;
  onName?: (name: string) => void;
  onNameDone?: () => void;
  onToggle?: (rogue: RogueId) => void;
}) {
  return (
    <div data-native-keys>
      <div className="r-system-form">
        <span className="r-seat-room">
          <span>
            Room <span className="r-online-code">{players.room}</span>
          </span>
          <Button onPress={onCopy}>{copied ? "Link copied" : "Copy invite link"}</Button>
        </span>
        <label className="r-system-label" htmlFor="player-name">
          Your name
        </label>
        <input
          id="player-name"
          className="r-input"
          value={players.name}
          maxLength={24}
          autoComplete="nickname"
          onChange={(e) => onName?.(e.target.value)}
          onBlur={() => onNameDone?.()}
        />
      </div>
      {players.connection === "offline" ? (
        <span className="r-menu-empty r-report-warning">The game can't be reached.</span>
      ) : players.connection === "connecting" ? (
        <span className="r-menu-empty">Joining…</span>
      ) : (
        <div className="r-online-list">
          {players.seats.map((r) => (
            <MenuItem
              key={r.id}
              checked={r.mine}
              selected={r.mine}
              label={`${r.name}: ${r.who}`}
              detail={r.who}
              onPress={() => onToggle?.(r.id)}
            >
              <RogueName who={r.badge} />
            </MenuItem>
          ))}
          {players.watching && <span className="r-menu-empty">{players.watching}</span>}
        </div>
      )}
    </div>
  );
}

/** Spectate and Hold all, once the room is reached; neither is a default. */
export function PlayersActions({
  players,
  onSpectate,
  onHoldAll,
}: {
  players: PlayersData;
  onSpectate?: (() => void) | undefined;
  onHoldAll?: (() => void) | undefined;
}) {
  if (players.connection !== "online") return null;
  return (
    <>
      <Button pressed={players.spectating} onPress={onSpectate}>
        Spectate
      </Button>
      <Button disabled={players.holdsAll} onPress={onHoldAll}>
        Hold all
      </Button>
    </>
  );
}
