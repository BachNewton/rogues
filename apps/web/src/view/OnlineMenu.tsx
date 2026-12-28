/** Who plays which rogue in the scenario being played: the Players and seats screen. Pure views. */
import { getRogueDef, type RogueId, type RogueState } from "@rogues/engine";
import type { Player } from "@rogues/server/protocol";
import { Button, MenuItem } from "./kit.tsx";
import { nameOf } from "./People.ts";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";

function rogueName(defId: string): string {
  try {
    return getRogueDef(defId).name;
  } catch {
    return defId;
  }
}

/** "Spider & Lydia", "Spider, Lydia, Zara & Falo". */
function team(rogues: readonly string[]): string {
  const names = rogues.map(rogueName);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} & ${names.at(-1)}`;
}

/** "Alex as Spider & Lydia", "Sarah spectating", "Tom choosing a seat". */
function seatedAs(player: Player): string {
  if (!player.chosen) return `${nameOf(player)} choosing a seat`;
  return player.seats.length > 0
    ? `${nameOf(player)} as ${team(player.seats)}`
    : `${nameOf(player)} spectating`;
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
        ...others.filter((p) => p.seats.includes(r.id)).map(nameOf),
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
        <label htmlFor="player-name">Your name</label>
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
