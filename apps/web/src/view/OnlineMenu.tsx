/** The screens about a game's room: the list of games to join, and who plays which rogue in this one. Pure views. */
import { getRogueDef, type RogueId, type RogueState } from "@rogues/engine";
import type { Player, RoomSummary } from "@rogues/server/protocol";
import type { Device } from "../ui/store.ts";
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

/** "Spider & Lydia", "Spider, Lydia, Zara & Falo". */
function team(rogues: readonly string[]): string {
  const names = rogues.map(rogueName);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
}

/** "Alex as Spider & Lydia", "Sarah spectating", "Tom choosing a seat". */
function seatedAs(player: Player): string {
  if (!player.chosen) return `${playerName(player)} choosing a seat`;
  return player.seats.length > 0
    ? `${playerName(player)} as ${team(player.seats)}`
    : `${playerName(player)} spectating`;
}

/** Who is in a room, then the rogues nobody there plays: "Alex as Spider · Lydia open". */
function whoIsIn(room: RoomSummary): string {
  if (room.players.length === 0) return "Nobody in it";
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
  /** This build's stamp: a game with another is out of date, and can't be played here. */
  stamp: string;
  /** The time "5 min ago" counts back from. */
  now: number;
}

/**
 * The games there are: a press goes to one, and a long press asks to delete it.
 * An out-of-date one is faded, with a badge that says so, and can't be gone to.
 * A pure view; its footer is `JoinListActions` and `joinListNote`.
 */
export function JoinListView({
  list,
  heldAt,
  onJoin,
  onDelete,
}: {
  list: JoinListData;
  /** Shows the first game part-way through a long press, from 0 to 1: for an example. */
  heldAt?: number | undefined;
  onJoin?: (code: string) => void;
  onDelete?: (room: RoomSummary) => void;
}) {
  const { rooms, error, stamp, now } = list;
  return (
    <div className="r-online-list" data-native-keys>
      {error && <span className="r-menu-empty r-report-warning">{error}</span>}
      {rooms === null && !error && <span className="r-menu-empty">Loading games…</span>}
      {rooms?.length === 0 && <span className="r-menu-empty">No games to join right now.</span>}
      {rooms?.map((room, i) => (
        <MenuItem
          key={room.code}
          className="r-online-room"
          disabled={room.stamp !== stamp}
          detail={room.stamp !== stamp && <span className="r-online-outdated">Outdated</span>}
          onPress={() => onJoin?.(room.code)}
          onLongPress={() => onDelete?.(room)}
          heldAt={i === 0 ? heldAt : undefined}
        >
          <span>
            <span className="r-online-code">{room.code}</span> {team(room.rogues)}
          </span>
          <span className="r-online-detail">
            Round {room.round} · {ago(room.lastPlayed, now)} · {whoIsIn(room)}
          </span>
        </MenuItem>
      ))}
    </div>
  );
}

/** When the list was last loaded, at its footer's left; null while it loads. */
export function joinListNote({ rooms, updated }: JoinListData): string | null {
  return rooms && updated !== null ? `Updated ${new Date(updated).toLocaleTimeString()}` : null;
}

/** Refresh: empties the list while it reloads, so a press always visibly does something. */
export function JoinListActions({ onRefresh }: { onRefresh?: (() => void) | undefined }) {
  return <Button onPress={onRefresh}>Refresh</Button>;
}

/** Asks before deleting a game, over the list: it can't be undone, so it says who is in it. A pure view. */
export function DeleteGameView({
  room,
  onDelete,
  onClose,
}: {
  room: RoomSummary;
  onDelete?: () => void;
  onClose?: () => void;
}) {
  const title = `Delete ${room.code}?`;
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
        <p>{whoIsIn(room)}</p>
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
  /** Holding all is the default: the game is new to everyone in it (`unclaimed`). */
  unclaimed: boolean;
}

/**
 * Whether this player has yet to choose in a game where nobody holds a rogue:
 * most likely they are playing it alone, or first of those who will, so taking
 * every rogue is what comes next.
 */
export function unclaimed({
  chosen,
  players,
}: {
  chosen: boolean;
  players: readonly Player[];
}): boolean {
  return !chosen && players.every((p) => p.seats.length === 0);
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
    unclaimed: unclaimed(online),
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

/** The key or button that takes every rogue, while that is the default. */
export const HOLD_ALL_HINT: Record<Device, string | null> = {
  keyboard: "Enter",
  mouse: "Enter",
  touch: null,
  gamepad: "A",
};

/** Spectate and Hold all, once the room is reached. Hold all is the default while nobody holds a rogue. */
export function PlayersActions({
  players,
  hint,
  onSpectate,
  onHoldAll,
}: {
  players: PlayersData;
  hint: string | null;
  onSpectate?: (() => void) | undefined;
  onHoldAll?: (() => void) | undefined;
}) {
  if (players.connection !== "online") return null;
  return (
    <>
      <Button pressed={players.spectating} onPress={onSpectate}>
        Spectate
      </Button>
      <Button
        kind={players.unclaimed ? "primary" : "plain"}
        hint={players.unclaimed ? hint : null}
        disabled={players.holdsAll}
        onPress={onHoldAll}
      >
        Hold all
      </Button>
    </>
  );
}
