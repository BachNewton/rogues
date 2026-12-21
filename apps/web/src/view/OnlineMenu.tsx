/** The game menu's online screens: Multiplayer, the list of games to join, and choosing a seat. */
import { getRogueDef, type RogueId } from "@rogues/engine";
import type { Player, RoomSummary } from "@rogues/server/protocol";
import { useCallback, useEffect, useState } from "react";
import { useGame } from "../game/store.ts";
import { listRooms } from "../net/api.ts";
import { joinOnline, leaveOnline, setName, setSeat, useOnline } from "../net/online.ts";
import { useUi } from "../ui/store.ts";
import { host } from "../ui/systemMenu.ts";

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

/** "Alex as Spider", "Sarah spectating", "Tom choosing a seat". */
function seatedAs(player: Player): string {
  if (!player.chosen) return `${playerName(player)} choosing a seat`;
  return player.seat
    ? `${playerName(player)} as ${rogueName(player.seat)}`
    : `${playerName(player)} spectating`;
}

/** "Spider & Lydia", "Spider, Lydia, Zara & Falo". */
function team(rogues: string[]): string {
  const names = rogues.map(rogueName);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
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

/** Hosting or joining from a local game; the room, who's in it and the seat while online. */
export function MultiplayerMenu() {
  const room = useOnline((s) => s.room);
  const players = useOnline((s) => s.players);
  const notice = useUi((s) => s.systemNotice);
  if (!room) {
    return (
      <>
        {notice && <span className="r-menu-empty">{notice}</span>}
        <button type="button" className="r-option" onClick={() => void host()}>
          <span>Host online game</span>
        </button>
        <button
          type="button"
          className="r-option"
          onClick={() => useUi.getState().setSystem("join")}
        >
          <span>Join online game</span>
        </button>
      </>
    );
  }
  return (
    <>
      <div className="r-system-form">
        <span>
          Room <span className="r-online-code">{room}</span>
        </span>
        {players.map((p) => (
          <span key={p.id} className="r-muted">
            {seatedAs(p)}
          </span>
        ))}
      </div>
      <button type="button" className="r-option" onClick={() => useUi.getState().setSystem("seat")}>
        <span>Choose seat</span>
      </button>
      <button
        type="button"
        className="r-option"
        onClick={() => {
          leaveOnline();
          useUi.getState().setSystem(null);
        }}
      >
        <span>Leave online game</span>
      </button>
    </>
  );
}

/** The games anyone can join: unfinished ones that someone is in or played recently. */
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
            onClick={() => {
              joinOnline(room.code);
              useUi.getState().setSystem("seat");
            }}
          >
            <span>
              <span className="r-online-code">{room.code}</span> {team(room.rogues)}
            </span>
            <span className="r-online-detail">
              Round {room.round} · {ago(room.lastPlayed, now)} ·{" "}
              {room.players.length > 0 ? room.players.map(seatedAs).join(", ") : "Nobody in it"}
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

/** Which rogue this player plays, picked with one click. Seats are never taken: anyone can share one. */
export function SeatPicker() {
  const rogues = useGame((s) => s.state.rogues);
  const connection = useOnline((s) => s.connection);
  const name = useOnline((s) => s.name);
  const seat = useOnline((s) => s.seat);
  const chosen = useOnline((s) => s.chosen);
  const players = useOnline((s) => s.players);
  const named = name.trim() !== "";
  const choices: { id: RogueId | null; label: string }[] = [
    ...rogues.map((r) => ({ id: r.id, label: rogueName(r.defId) })),
    { id: null, label: "Spectate" },
  ];
  const sitting = (id: RogueId | null) =>
    players
      .filter((p) => p.chosen && p.seat === id)
      .map(playerName)
      .join(", ");
  const take = (id: RogueId | null) => {
    setSeat(id);
    useUi.getState().setSystem(null);
  };
  return (
    <div className="r-system-split" data-native-keys>
      <div className="r-system-form">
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
        />
      </div>
      {connection === "offline" ? (
        <span className="r-menu-empty r-report-warning">The online game can't be reached.</span>
      ) : connection === "connecting" ? (
        <span className="r-menu-empty">Joining…</span>
      ) : (
        <div className="r-system-scroll r-online-list">
          {!named && <span className="r-menu-empty">Enter your name to take a seat.</span>}
          {choices.map((c) => (
            <button
              key={c.id ?? "spectate"}
              type="button"
              className="r-option"
              aria-pressed={chosen && seat === c.id}
              data-selected={chosen && seat === c.id}
              disabled={!named}
              onClick={() => take(c.id)}
            >
              <span>{c.label}</span>
              <span className="r-option-side">{sitting(c.id)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
