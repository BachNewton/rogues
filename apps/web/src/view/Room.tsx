/**
 * A room on the map: its card's art, its name, locks and Defense, its rules and
 * actions, attachments, and the rogues and enemies in it. Face down, it shows
 * its card's back. A pure view: it draws only its props, which `roomData`
 * derives from a scene. Where the room sits is the map's job.
 */
import {
  type CellId,
  defenseAt,
  type EnemyState,
  enemyMove,
  enemySight,
  type GameState,
  getCardDef,
  getRogueDef,
  injuriesOf,
  locationText,
  type Option,
  type RogueId,
  type RoomNote,
  roomNotes,
  turnState,
  type Uid,
} from "@rogues/engine";
import { attackOn } from "../game/attack.ts";
import { location, roomPointedAt, shownSide } from "../game/describe.ts";
import { heldOf } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { oddsOf } from "../game/odds.ts";
import { cellOptions } from "../game/options.ts";
import { stepCell } from "../game/steps.ts";
import { cardIcon, locationArt } from "./cardArt.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph } from "./Glyph.tsx";
import { type Side, sideToward } from "./geometry.ts";
import { Piece } from "./Piece.tsx";
import { ownColour, type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** A rogue or enemy token in a room: identical enemies share one, with a count. */
export interface RoomPiece {
  key: string;
  kind: "rogue" | "enemy";
  name: string;
  /** A rogue's card, which picks their own colour. */
  own: string | null;
  /** An enemy's card icon. */
  icon: string | null;
  /** How many identical enemies the token stands for. */
  count: number;
  /** A unique enemy (Varick). */
  unique: boolean;
  hidden: boolean;
  /** The pending choice's answer that picks this piece, if one does: clicking it answers. */
  answer: Option | null;
  /** What that answer would roll, for screen readers; null for nothing. */
  roll: string | null;
  /** The answer that is focused in the "now" box picks this piece. */
  focused: boolean;
  /** An enemy's card and its health now, for its details card. */
  enemy: EnemyMarks | null;
  /** The rogue a rogue's token stands for, for their details card. */
  rogue: RogueId | null;
  /** An enemy attacking, for as long as its attack is on screen. */
  attacking: boolean;
  /** A rogue the attack on screen is aimed at. */
  struck: boolean;
  health: number;
  maxHealth: number;
  /** The acting rogue's actions: left, and held for the action being built up to; null for anyone not acting. */
  actions: { left: number; held: number } | null;
  /** A rogue's injuries in play, each card's uid and card. */
  injuries: { uid: number; defId: string }[];
  /** An enemy sees a rogue in its room: it will attack them in the threat phase. */
  attacks: boolean;
  /** The sides an enemy leaves by when enemies next move, one per room it may go to; null when it stays. */
  moves: Side[] | null;
}

/** What an enemy's card shows beyond its printed face: its card, and its health now. */
export interface EnemyMarks {
  uid: Uid;
  defId: string;
  health: number;
  maxHealth: number;
}

/** A card attached to a room (Grasping Shadows): a danger to anyone there. Copies of one card share an entry. */
export interface RoomAttachment {
  key: string;
  defId: string;
  name: string;
  /** The card's rules. */
  text: string;
  /** How many copies are attached. */
  count: number;
  /** Each copy's card uid, one icon each. */
  copies: string[];
}

/** One of the room's own actions ("As an action, …"). */
export interface RoomAction {
  key: string;
  label: string;
  /** The option that takes it now, if it can be taken now: clicking the action takes it. */
  option: Option | null;
}

export interface RoomData {
  cell: CellId;
  /** Whether the room is face up (revealed, or has no back). */
  faceUp: boolean;
  /** The name of the side players can see: the back's when face down. */
  name: string;
  /** The art of the side players can see. */
  art: string | null;
  /** What the side players can see says: its On Reveal and its rules (`locationText`). */
  text: string;
  /** Its own actions, when face up. */
  actions: RoomAction[];
  defense: number;
  locks: number;
  /** The cards attached to it (Grasping Shadows). */
  attachments: RoomAttachment[];
  /** What keeps pieces here for now (Lure). */
  notes: RoomNote[];
  pieces: RoomPiece[];
  /** The rogue whose turn it is is here. */
  here: boolean;
  /** Something can be done here now. */
  actionable: boolean;
  /** The room's own action ("As an action, …") can be taken now. */
  ownAction: boolean;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
  /** Its menu is open. */
  selected: boolean;
  /** The pending choice picks the room itself: a piece it picks is marked on the piece. */
  target: boolean;
  /** What the answer that picks the room itself would roll, for screen readers; null for nothing. */
  roll: string | null;
  /** The answer focused in the "now" box picks the room itself. */
  targetFocused: boolean;
  /** What's being resolved happens here. */
  spot: boolean;
  /**
   * The other players on this room or an enemy in it (`net/attention.ts`),
   * each a ring with their rogue's token: strong for a rogue the game is on.
   */
  watchers: { who: RogueBadge; strong: boolean }[];
}

/** A choice's answers by what they pick on the map, so clicking that thing answers. */
export function choiceTargets(state: GameState) {
  const prompt = state.pending;
  const options = prompt?.kind === "choice" ? prompt.options : [];
  const cells = new Map<CellId, Option>();
  const enemies = new Map<number, Option>();
  // A rogue is picked with the "now" box's button, not on the map: one control per answer.
  for (const o of options) {
    if (o.cell !== undefined) cells.set(o.cell, o);
    if (o.enemy !== undefined) enemies.set(o.enemy, o);
  }
  return { cells, enemies, options };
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

/** The room with the spot ring: where the step on screen happened, where a test or window happens, or the test just resolved. */
export function spotOf({ state, step, lastResult, ui }: Scene): CellId | null {
  if (step) return stepCell(state, step.events);
  return (
    spotCell(state) ??
    (state.pending?.kind === "action" && !ui.menu ? (lastResult?.test.cell ?? null) : null)
  );
}

export function roomData(scene: Scene, cell: CellId): RoomData {
  const { state, ui } = scene;
  const roll = (answer: Option | undefined) =>
    (answer && oddsOf(scene.previews(answer))?.label) ?? null;
  const l = location(state, cell);
  const side = shownSide(l);
  const targets = choiceTargets(state);
  const focusedTarget = targets.options[ui.menuIndex];
  const rogues = state.rogues.filter((r) => r.status === "active" && r.location === cell);
  const enemies = state.enemies.filter((e) => e.location === cell);
  const attack = attackOn(state, scene.step?.events ?? null);
  const pieces: RoomPiece[] = [
    ...rogues.map((r): RoomPiece => {
      const def = getRogueDef(r.defId);
      const turn = turnState(state, r.id);
      return {
        key: `rogue:${r.id}`,
        kind: "rogue",
        name: def.name,
        own: def.id,
        icon: null,
        count: 1,
        unique: false,
        hidden: r.hidden,
        answer: null,
        roll: null,
        focused: false,
        enemy: null,
        rogue: r.id,
        attacking: false,
        struck: attack?.rogue === r.id,
        health: r.health,
        maxHealth: r.maxHealth,
        actions:
          turn === "acting" || turn === "offered"
            ? { left: r.actionsLeft, held: heldOf(scene.held, r.id).actions }
            : null,
        injuries: injuriesOf(state, r.id).map((c) => ({
          uid: c.uid,
          defId: state.cards[c.uid]?.defId ?? "",
        })),
        attacks: false,
        moves: null,
      };
    }),
    ...(rogues.length + enemies.length > FULL_ROW
      ? stackEnemies(enemies, targets.enemies, attack?.enemy ?? null)
      : enemies.map((enemy) => ({ enemy, count: 1 }))
    ).map(({ enemy: e, count }): RoomPiece => {
      const answer = targets.enemies.get(e.uid) ?? null;
      const def = getCardDef(e.defId);
      const health = def.category === "enemy" ? def.health(state) : 0;
      const move = enemyMove(state, e.uid);
      return {
        key: `enemy:${e.uid}`,
        kind: "enemy",
        name: def.name,
        own: null,
        icon: cardIcon(def.id),
        count,
        unique: def.category === "enemy" && def.unique,
        hidden: false,
        answer,
        roll: roll(answer ?? undefined),
        focused: answer !== null && answer === focusedTarget,
        enemy:
          def.category === "enemy"
            ? {
                uid: e.uid,
                defId: def.id,
                health: def.health(state) - e.damage,
                maxHealth: def.health(state),
              }
            : null,
        rogue: null,
        attacking: attack?.enemy === e.uid,
        struck: false,
        health: health - e.damage,
        maxHealth: health,
        actions: null,
        injuries: [],
        attacks: enemySight(state, e.uid).here.length > 0,
        moves: move.moves ? [...new Set(move.rooms.map((to) => sideToward(cell, to)))] : null,
      };
    }),
  ];
  const options = cellOptions(state, state.pending, cell);
  const faceUp = l.revealed || l.back === null;
  return {
    cell,
    faceUp,
    name: side.name,
    art: locationArt(side.id),
    text: locationText(side),
    actions: (faceUp ? (side.actions ?? []) : []).map((a) => {
      const option = options.find((o) => o.kind === "locationAction" && o.ability === a.id) ?? null;
      return { key: a.id, label: a.label, option };
    }),
    defense: defenseAt(state, cell),
    locks: l.locks,
    attachments: l.attachments.reduce<RoomAttachment[]>((out, uid) => {
      const card = state.cards[uid];
      if (!card) return out;
      const same = out.find((a) => a.defId === card.defId);
      if (same) {
        same.count += 1;
        same.copies.push(String(uid));
      } else {
        const def = getCardDef(card.defId);
        out.push({
          key: String(uid),
          defId: def.id,
          name: def.name,
          text: def.text,
          count: 1,
          copies: [String(uid)],
        });
      }
      return out;
    }, []),
    notes: roomNotes(state, cell),
    pieces,
    here: rogues.some((r) => r.id === state.activeRogue),
    actionable: options.length > 0,
    ownAction: options.some((o) => o.kind === "locationAction"),
    cursor: ui.cursorVisible && ui.cursor.zone === "map" && ui.cursor.cell === cell,
    selected: ui.menu?.kind === "cell" && ui.menu.cell === cell,
    target: targets.cells.has(cell),
    roll: roll(targets.cells.get(cell)),
    targetFocused: focusedTarget !== undefined && focusedTarget.cell === cell,
    spot: spotOf(scene) === cell,
    watchers: watchersOf(scene, cell),
  };
}

/** The other players on this room, or on an enemy in it, in seat order. */
function watchersOf({ state, attention }: Scene, cell: CellId): RoomData["watchers"] {
  if (!attention) return [];
  const on = state.pending?.players ?? (state.activeRogue ? [state.activeRogue] : []);
  return state.rogues.flatMap((r) => {
    const target = attention[r.id]?.on.target;
    if (!target || roomPointedAt(state, target) !== cell) return [];
    return [{ who: rogueBadge(r), strong: on.includes(r.id) }];
  });
}

/** How many full-size tokens fit in a room's row (the room's width in `styles/base/room.css`). */
const FULL_ROW = 7;

/**
 * When a room's pieces don't all fit in its row, identical enemies share one
 * token, with a count: same card and same damage. An enemy a pending choice
 * picks keeps its own token, so clicking it picks that one, and so does the
 * enemy attacking, so it is plain which one it is.
 */
function stackEnemies(
  enemies: EnemyState[],
  targets: Map<number, Option>,
  attacking: number | null,
): { enemy: EnemyState; count: number }[] {
  const stacks = new Map<string, { enemy: EnemyState; count: number }>();
  for (const e of enemies) {
    const apart = targets.has(e.uid) || e.uid === attacking;
    const key = apart ? `uid:${e.uid}` : `${e.defId}:${e.damage}`;
    const stack = stacks.get(key);
    if (stack) stack.count += 1;
    else stacks.set(key, { enemy: e, count: 1 });
  }
  return [...stacks.values()];
}

/** More locks than this show as a count: three rows of marks beside the padlock. */
const LOCKS_SHOWN = 18;

/**
 * How the pieces stand: apart while there are few; closer when there are
 * more; when even then they don't fit, identical enemies share a token (in
 * `roomData`), and past that they spread evenly across the room and touch.
 */
function crowding(pieces: number): "few" | "many" | "packed" {
  return pieces <= 5 ? "few" : pieces <= FULL_ROW ? "many" : "packed";
}

function lockLabel(room: RoomData): string {
  return room.locks > 0
    ? `${room.locks} ${room.locks === 1 ? "lock" : "locks"}, Defense ${room.defense}`
    : `Unlocked, Defense ${room.defense}`;
}

function label(room: RoomData): string {
  return [
    room.name,
    lockLabel(room),
    ...(room.roll ? [room.roll] : []),
    ...(room.text ? [room.text] : []),
    ...room.attachments.map((a) => `${a.count > 1 ? `${a.count} × ${a.name}` : a.name}: ${a.text}`),
    ...room.notes.map((n) => `${n.name}: ${n.text}`),
    ...room.pieces.map(pieceName),
    ...room.watchers.map((w) => `${w.who.name} is looking here`),
  ].join(", ");
}

function pieceName(p: RoomPiece): string {
  const name = p.count > 1 ? `${p.count} × ${p.name}` : p.hidden ? `${p.name} (hidden)` : p.name;
  return p.roll ? `${name} (${p.roll})` : name;
}

export function Room({
  room,
  style,
  onClick,
  onAnswer,
  onPiece,
  onHover,
  onOver,
}: {
  room: RoomData;
  /** Where it sits and its size: the map's. */
  style?: React.CSSProperties;
  onClick?: () => void;
  /** Answers the pending prompt: a piece a choice picks, or one of the room's own actions. */
  onAnswer?: (answer: Option) => void;
  /** The pointer came onto a rogue's or an enemy's token, or left it (null). */
  onPiece?: (piece: RoomPiece | null) => void;
  /** The pointer came onto the room, or left it. */
  onHover?: (on: boolean) => void;
  /** The pointer came onto one of the room's own actions, with its option if it can be taken now, or left it (null). */
  onOver?: (option: Option | null) => void;
}) {
  /** A piece the pending choice picks, or an action that can be taken, answers; any other click goes to the room. */
  const answerWith = (answer: Option | null) => (e: React.MouseEvent) => {
    if (!answer) return;
    e.stopPropagation();
    onAnswer?.(answer);
  };
  return (
    <button
      type="button"
      className="r-room"
      data-motion={anchor.room(room.cell)}
      style={style}
      data-shown={room.faceUp ? "up" : "down"}
      data-active={room.actionable}
      data-own-action={room.ownAction}
      data-attached={room.attachments.length > 0}
      data-here={room.here}
      data-cursor={room.cursor}
      data-selected={room.selected}
      data-target={room.target}
      data-target-focused={room.targetFocused}
      data-spot={room.spot}
      onClick={onClick}
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
      aria-label={label(room)}
    >
      <span className="r-room-face" aria-hidden="true">
        {room.art && <img className="r-room-art" src={room.art} alt="" draggable={false} />}
      </span>
      <span className="r-room-top">
        <span className="r-room-head">
          <span className="r-room-name">{room.name}</span>
          {room.text && <span className="r-room-rules">{room.text}</span>}
          {room.actions.map((a) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: the room's menu offers the same action by keyboard
            // biome-ignore lint/a11y/useKeyWithClickEvents: as above
            <span
              key={a.key}
              className="r-room-action"
              data-ready={a.option !== null}
              onClick={answerWith(a.option)}
              onPointerEnter={() => onOver?.(a.option)}
              onPointerLeave={() => onOver?.(null)}
            >
              {a.label}
            </span>
          ))}
        </span>
        <span
          className="r-room-locks"
          data-motion={anchor.locks(room.cell)}
          data-locked={room.locks > 0}
          aria-hidden="true"
        >
          {room.locks > 0 && (
            // Keyed by the count, so a change of locks shows where it happens.
            <span key={room.locks} className="r-locks">
              {Array.from({ length: Math.min(room.locks, LOCKS_SHOWN) }, (_, n) => n).map((i) => (
                <span key={i} className="r-lock" />
              ))}
              {room.locks > LOCKS_SHOWN && (
                <span className="r-locks-more">+{room.locks - LOCKS_SHOWN}</span>
              )}
            </span>
          )}
          <span className="r-lock-badge">
            <Glyph name={room.locks > 0 ? "locked" : "defense"} />
            <span className="r-lock-badge-n">{room.defense}</span>
          </span>
          {room.attachments.length + room.notes.length > 0 && (
            <span className="r-room-attachments">
              {room.notes.map((n) => (
                <span
                  key={n.card}
                  className="r-room-kept"
                  data-details={detailsKey.kept(room.cell, n.card)}
                >
                  <Glyph name="kept" />
                </span>
              ))}
              {room.attachments.flatMap((a) => {
                const icon = cardIcon(a.defId);
                const mask = icon ? `url("${icon}")` : undefined;
                return a.copies.map((uid) => (
                  <span
                    key={uid}
                    className="r-room-attachment"
                    data-details={detailsKey.card(uid)}
                    data-motion={anchor.attachment(Number(uid))}
                    style={{ maskImage: mask, WebkitMaskImage: mask }}
                  />
                ));
              })}
            </span>
          )}
        </span>
      </span>
      {room.watchers.map((w, i) => (
        <span
          key={w.who.id}
          className="r-room-watch"
          data-strong={w.strong}
          style={{ ...ownColour(w.who.defId), "--w": i } as React.CSSProperties}
        >
          <span className="r-room-watch-pin">
            <RogueToken who={w.who} />
          </span>
        </span>
      ))}
      {/* Face-off: rogues in from the left, enemies in from the right, open floor between. */}
      <span className="r-room-pieces" data-crowd={crowding(room.pieces.length)}>
        {room.pieces.map((p, i) => [
          p.kind === "enemy" && room.pieces[i - 1]?.kind !== "enemy" && (
            <span key="floor" className="r-room-floor" />
          ),
          <Piece
            key={p.key}
            piece={p}
            onAnswer={answerWith}
            onPiece={onPiece}
            details={detailsKey.piece(room.cell, p.key)}
          />,
        ])}
      </span>
    </button>
  );
}
