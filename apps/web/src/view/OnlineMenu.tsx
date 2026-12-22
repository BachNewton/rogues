/** The screens about a game's room: the list of games to join, and who plays which rogue in this one. Pure views. */
import { getRogueDef, type RogueId, type RogueState } from "@rogues/engine";
import type { Player, RoomSummary } from "@rogues/server/protocol";
import { Glyph } from "./Glyph.tsx";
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
  /** The time "5 min ago" counts back from. */
  now: number;
}

/** The games anyone can join, and Refresh. A pure view. */
export function JoinListView({
  list,
  onJoin,
  onRefresh,
}: {
  list: JoinListData;
  onJoin?: (code: string) => void;
  onRefresh?: () => void;
}) {
  const { rooms, updated, error, now } = list;
  return (
    <div className="r-system-split" data-native-keys>
      <div className="r-system-scroll r-online-list">
        {error && <span className="r-menu-empty r-report-warning">{error}</span>}
        {rooms === null && !error && <span className="r-menu-empty">Loading games…</span>}
        {rooms?.length === 0 && <span className="r-menu-empty">No games to join right now.</span>}
        {rooms?.map((room) => (
          <button
            key={room.code}
            type="button"
            className="r-option r-online-room"
            onClick={() => onJoin?.(room.code)}
          >
            <span>
              <span className="r-online-code">{room.code}</span> {team(room.rogues)}
            </span>
            <span className="r-online-detail">
              Round {room.round} · {ago(room.lastPlayed, now)} · {whoIsIn(room)}
            </span>
          </button>
        ))}
      </div>
      <div className="r-system-foot r-field">
        <button type="button" className="r-button" onClick={() => onRefresh?.()}>
          Refresh
        </button>
        {rooms && updated !== null && (
          <span className="r-muted">Updated {new Date(updated).toLocaleTimeString()}</span>
        )}
      </div>
    </div>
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
  onSpectate,
  onHoldAll,
}: {
  players: PlayersData;
  /** The invite link was just copied. */
  copied: boolean;
  onCopy?: () => void;
  onName?: (name: string) => void;
  onNameDone?: () => void;
  onToggle?: (rogue: RogueId) => void;
  onSpectate?: () => void;
  onHoldAll?: () => void;
}) {
  return (
    <div className="r-system-split" data-native-keys>
      <div className="r-system-form">
        <span className="r-field r-seat-room">
          <span>
            Room <span className="r-online-code">{players.room}</span>
          </span>
          <button type="button" className="r-button" onClick={() => onCopy?.()}>
            {copied ? "Link copied" : "Copy invite link"}
          </button>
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
        <>
          <div className="r-system-scroll r-online-list">
            {players.seats.map((r) => (
              <button
                key={r.id}
                type="button"
                role="switch"
                className="r-option r-seat"
                aria-checked={r.mine}
                aria-label={`${r.name}: ${r.who}`}
                data-selected={r.mine}
                onClick={() => onToggle?.(r.id)}
              >
                <span className="r-seat-who">
                  <span className="r-seat-check" data-on={r.mine}>
                    {r.mine && <Glyph name="success" />}
                  </span>
                  <RogueName who={r.badge} />
                </span>
                <span className="r-option-side">{r.who}</span>
              </button>
            ))}
            {players.watching && <span className="r-menu-empty">{players.watching}</span>}
          </div>
          <div className="r-system-foot r-field r-seat-foot">
            <button
              type="button"
              className="r-button"
              aria-pressed={players.spectating}
              onClick={() => onSpectate?.()}
            >
              Spectate
            </button>
            <button
              type="button"
              className="r-button"
              aria-disabled={players.holdsAll}
              onClick={() => onHoldAll?.()}
            >
              Hold all
            </button>
          </div>
        </>
      )}
    </div>
  );
}
