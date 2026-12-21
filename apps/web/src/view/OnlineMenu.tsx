/** The screens about a game's room: the list of games to join, and who plays which rogue in this one. */
import { getRogueDef, type RogueId } from "@rogues/engine";
import type { Player, RoomSummary } from "@rogues/server/protocol";
import { useCallback, useEffect, useState } from "react";
import { useGame } from "../game/store.ts";
import { listRooms } from "../net/api.ts";
import { announceName, holdSeats, setName, useOnline } from "../net/online.ts";
import { joinGame } from "../ui/rooms.ts";
import { Glyph } from "./Glyph.tsx";
import { RogueName, rogueBadge } from "./RogueBadge.tsx";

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

/** The games anyone can join: unfinished ones, those someone is in first, then those played recently. */
export function JoinList() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Refresh empties the list while it loads, so each press visibly does something.
  const refresh = useCallback(() => {
    setError(null);
    setRooms(null);
    listRooms().then(
      (list) => {
        setRooms(list);
        setUpdated(Date.now());
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);
  useEffect(refresh, [refresh]);
  const now = Date.now();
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
            onClick={() => joinGame(room.code)}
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
        <button type="button" className="r-button" onClick={refresh}>
          Refresh
        </button>
        {rooms && updated !== null && (
          <span className="r-muted">Updated {new Date(updated).toLocaleTimeString()}</span>
        )}
      </div>
    </div>
  );
}

/**
 * Who plays which rogue in this room. Each rogue is a toggle: pressing it takes
 * the seat, from whoever holds it, or lets it go. A player may hold several, or
 * none and watch. The room decides who holds what, so a seat two players take
 * at once goes to the first.
 */
export function Players() {
  const rogues = useGame((s) => s.state.rogues);
  const room = useOnline((s) => s.room);
  const connection = useOnline((s) => s.connection);
  const name = useOnline((s) => s.name);
  const seats = useOnline((s) => s.seats);
  const chosen = useOnline((s) => s.chosen);
  const players = useOnline((s) => s.players);
  const me = useOnline((s) => s.me);
  const [copied, setCopied] = useState(false);
  // The room hears a new name when the field is left, or the screen is.
  useEffect(() => announceName, []);
  const others = players.filter((p) => p.id !== me);
  const watching = others.filter((p) => p.seats.length === 0);
  const all = rogues.map((r) => r.id);
  const toggle = (id: RogueId) =>
    holdSeats(seats.includes(id) ? seats.filter((s) => s !== id) : [...seats, id]);
  return (
    <div className="r-system-split" data-native-keys>
      <div className="r-system-form">
        <span className="r-field r-seat-room">
          <span>
            Room <span className="r-online-code">{room}</span>
          </span>
          <button
            type="button"
            className="r-button"
            onClick={() => {
              void navigator.clipboard?.writeText(location.href).then(() => setCopied(true));
            }}
          >
            {copied ? "Link copied" : "Copy invite link"}
          </button>
        </span>
        <label className="r-system-label" htmlFor="player-name">
          Your name
        </label>
        <input
          id="player-name"
          className="r-input"
          value={name}
          maxLength={24}
          autoComplete="nickname"
          onChange={(e) => setName(e.target.value)}
          onBlur={announceName}
        />
      </div>
      {connection === "offline" ? (
        <span className="r-menu-empty r-report-warning">The game can't be reached.</span>
      ) : connection === "connecting" ? (
        <span className="r-menu-empty">Joining…</span>
      ) : (
        <>
          <div className="r-system-scroll r-online-list">
            {rogues.map((r) => {
              const mine = seats.includes(r.id);
              const holder = others.find((p) => p.seats.includes(r.id));
              return (
                <button
                  key={r.id}
                  type="button"
                  role="switch"
                  className="r-option r-seat"
                  aria-checked={mine}
                  aria-label={`${rogueName(r.defId)}: ${
                    mine
                      ? "you hold this seat"
                      : holder
                        ? `held by ${playerName(holder)}`
                        : "no player"
                  }`}
                  data-selected={mine}
                  onClick={() => toggle(r.id)}
                >
                  <span className="r-seat-who">
                    <span className="r-seat-check" data-on={mine}>
                      {mine && <Glyph name="success" />}
                    </span>
                    <RogueName who={rogueBadge(r)} />
                  </span>
                  <span className="r-option-side">
                    {mine ? "You" : holder ? playerName(holder) : "No player"}
                  </span>
                </button>
              );
            })}
            {watching.length > 0 && (
              <span className="r-menu-empty">{watching.map(seatedAs).join(", ")}</span>
            )}
          </div>
          <div className="r-system-foot r-field r-seat-foot">
            <button
              type="button"
              className="r-button"
              aria-pressed={chosen && seats.length === 0}
              onClick={() => holdSeats([])}
            >
              Spectate
            </button>
            <button
              type="button"
              className="r-button"
              aria-disabled={seats.length === all.length}
              onClick={() => holdSeats(all)}
            >
              Hold all
            </button>
          </div>
        </>
      )}
    </div>
  );
}
