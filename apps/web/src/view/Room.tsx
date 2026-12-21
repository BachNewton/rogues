/**
 * A room on the map: its name and type, locks, Defense, attachments, and the
 * rogues and enemies in it. A pure view: it draws only its props, which
 * `roomData` derives from a scene. Where the room sits is the map's job.
 */
import {
  type CardClass,
  type CellId,
  defenseAt,
  type GameState,
  getCardDef,
  getRogueDef,
  type Option,
} from "@rogues/engine";
import { location, shownSide } from "../game/describe.ts";
import { cellOptions } from "../game/options.ts";
import { Glyph } from "./Glyph.tsx";
import { classColours } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** A rogue or enemy token in a room. */
export interface RoomPiece {
  key: string;
  kind: "rogue" | "enemy";
  name: string;
  /** A rogue's two class colours. */
  classes: readonly [CardClass, CardClass] | null;
  hidden: boolean;
  /** The pending choice's answer that picks this piece, if one does: clicking it answers. */
  answer: Option | null;
  /** The answer that is focused in the Resolution panel picks this piece. */
  focused: boolean;
}

export interface RoomData {
  cell: CellId;
  /** Whether the room is face up (revealed, or has no back). */
  faceUp: boolean;
  /** The name and type of the side players can see. */
  name: string;
  type: string;
  defense: number;
  locks: number;
  /** The names of the cards attached to it (Grasping Shadows). */
  attachments: string[];
  pieces: RoomPiece[];
  /** The rogue whose turn it is is here. */
  here: boolean;
  /** Something can be done here now. */
  actionable: boolean;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
  /** Its menu is open. */
  selected: boolean;
  /** The pending choice picks it, or a piece in it. */
  target: boolean;
  /** The answer focused in the Resolution panel picks it, or a piece in it. */
  targetFocused: boolean;
  /** What's being resolved happens here. */
  spot: boolean;
}

/** A choice's answers by what they pick on the map, so clicking that thing answers. */
export function choiceTargets(state: GameState) {
  const prompt = state.pending;
  const options = prompt?.kind === "choice" ? prompt.options : [];
  const cells = new Map<CellId, Option>();
  const enemies = new Map<number, Option>();
  const rogues = new Map<string, Option>();
  for (const o of options) {
    if (o.cell !== undefined) cells.set(o.cell, o);
    if (o.enemy !== undefined) enemies.set(o.enemy, o);
    if (o.rogue !== undefined) rogues.set(o.rogue, o);
  }
  return { cells, enemies, rogues, options };
}

/** The room where what's being resolved happens: the test's room, or the rogue the window is about. */
function spotCell(state: GameState): CellId | null {
  const trigger = state.pending?.trigger;
  if (trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll") return trigger.test.cell;
  if (trigger && "rogue" in trigger) {
    return state.rogues.find((r) => r.id === trigger.rogue)?.location ?? null;
  }
  return null;
}

/** The room with the spot ring: where a test or window happens, or the test just resolved. */
export function spotOf({ state, lastResult, ui }: Scene): CellId | null {
  return (
    spotCell(state) ??
    (state.pending?.kind === "action" && !ui.menu ? (lastResult?.test.cell ?? null) : null)
  );
}

export function roomData(scene: Scene, cell: CellId): RoomData {
  const { state, ui } = scene;
  const l = location(state, cell);
  const side = shownSide(l);
  const targets = choiceTargets(state);
  const focusedTarget = targets.options[ui.menuIndex];
  const rogues = state.rogues.filter((r) => r.status === "active" && r.location === cell);
  const enemies = state.enemies.filter((e) => e.location === cell);
  const pieces: RoomPiece[] = [
    ...rogues.map((r): RoomPiece => {
      const def = getRogueDef(r.defId);
      const answer = targets.rogues.get(r.id) ?? null;
      return {
        key: `rogue:${r.id}`,
        kind: "rogue",
        name: def.name,
        classes: def.classes,
        hidden: r.hidden,
        answer,
        focused: answer !== null && answer === focusedTarget,
      };
    }),
    ...enemies.map((e): RoomPiece => {
      const answer = targets.enemies.get(e.uid) ?? null;
      return {
        key: `enemy:${e.uid}`,
        kind: "enemy",
        name: getCardDef(e.defId).name,
        classes: null,
        hidden: false,
        answer,
        focused: answer !== null && answer === focusedTarget,
      };
    }),
  ];
  return {
    cell,
    faceUp: l.revealed || l.back === null,
    name: side.name,
    type: side.type,
    defense: defenseAt(state, cell),
    locks: l.locks,
    attachments: l.attachments.map((uid) => {
      const card = state.cards[uid];
      return card ? getCardDef(card.defId).name : "a card";
    }),
    pieces,
    here: rogues.some((r) => r.id === state.activeRogue),
    actionable: cellOptions(state, state.pending, cell).length > 0,
    cursor: ui.cursorVisible && ui.cursor.zone === "map" && ui.cursor.cell === cell,
    selected: ui.menu?.kind === "cell" && ui.menu.cell === cell,
    target: targets.cells.has(cell) || pieces.some((p) => p.answer !== null),
    targetFocused:
      focusedTarget !== undefined &&
      (focusedTarget.cell === cell ||
        rogues.some((r) => r.id === focusedTarget.rogue) ||
        enemies.some((e) => e.uid === focusedTarget.enemy)),
    spot: spotOf(scene) === cell,
  };
}

/** More locks than this show as a count. */
const LOCKS_SHOWN = 8;

export function Room({
  room,
  style,
  onClick,
  onAnswer,
}: {
  room: RoomData;
  /** Where it sits and its size: the map's. */
  style?: React.CSSProperties;
  onClick?: () => void;
  /** Answers the pending choice by clicking the piece it picks. */
  onAnswer?: (answer: Option) => void;
}) {
  /** A piece the pending choice picks answers it; any other click goes to the room. */
  const answerWith = (answer: Option | null) => (e: React.MouseEvent) => {
    if (!answer) return;
    e.stopPropagation();
    onAnswer?.(answer);
  };
  return (
    <button
      type="button"
      className="r-room"
      style={style}
      data-shown={room.faceUp ? "up" : "down"}
      data-active={room.actionable}
      data-here={room.here}
      data-cursor={room.cursor}
      data-selected={room.selected}
      data-target={room.target}
      data-target-focused={room.targetFocused}
      data-spot={room.spot}
      onClick={onClick}
      aria-label={`${room.name}, Defense ${room.defense}${room.locks ? `, ${room.locks} locks` : ""}`}
    >
      <span className="r-room-name">{room.faceUp ? room.name : `${room.name} ?`}</span>
      <span className="r-room-meta">
        {room.type}
        {room.attachments.length > 0 ? " · shadows" : ""}
      </span>
      {room.locks > 0 && (
        // Keyed by the count, so a change of locks shows where it happens.
        <span key={room.locks} className="r-locks" aria-hidden="true">
          {Array.from({ length: Math.min(room.locks, LOCKS_SHOWN) }, (_, n) => n).map((i) => (
            <span key={i} className="r-lock" />
          ))}
          {room.locks > LOCKS_SHOWN && (
            <span className="r-room-meta">+{room.locks - LOCKS_SHOWN}</span>
          )}
        </span>
      )}
      <span className="r-room-pieces">
        {room.pieces.map((p) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: the choice's buttons in the Resolution panel answer it by keyboard
          // biome-ignore lint/a11y/useKeyWithClickEvents: as above
          <span
            key={p.key}
            className="r-token"
            data-kind={p.kind}
            data-hidden={p.kind === "rogue" ? p.hidden : undefined}
            data-target={p.answer !== null}
            data-target-focused={p.focused}
            onClick={answerWith(p.answer)}
            title={p.name}
            style={p.classes ? classColours(p.classes) : undefined}
          >
            {p.name[0]}
          </span>
        ))}
      </span>
      <span className="r-defense" title={`Defense ${room.defense}`} aria-hidden="true">
        <Glyph name="defense" />
        {room.defense}
      </span>
    </button>
  );
}
