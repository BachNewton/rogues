/**
 * A room on the map: its card's art, its name, locks and Defense, its rules and
 * actions, attachments, and the rogues and enemies in it. Face down, it shows
 * its card's back. A pure view: it draws only its props, which `roomData`
 * derives from a scene. Where the room sits is the map's job.
 */
import {
  type CardClass,
  type CellId,
  defenseAt,
  type EnemyState,
  type GameState,
  getCardDef,
  getRogueDef,
  locationText,
  type Option,
  type RogueId,
} from "@rogues/engine";
import { useLayoutEffect, useRef } from "react";
import { location, shownSide } from "../game/describe.ts";
import { type Odds, oddsOf } from "../game/odds.ts";
import { cellOptions } from "../game/options.ts";
import { stepCell } from "../game/steps.ts";
import { scaled } from "../ui/settings.ts";
import { cardIcon, locationArt } from "./cardArt.ts";
import { Glyph } from "./Glyph.tsx";
import { OddsMark } from "./Odds.tsx";
import { classColours, type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** A rogue or enemy token in a room: identical enemies share one, with a count. */
export interface RoomPiece {
  key: string;
  kind: "rogue" | "enemy";
  name: string;
  /** A rogue's two class colours. */
  classes: readonly [CardClass, CardClass] | null;
  /** An enemy's card icon. */
  icon: string | null;
  /** How many identical enemies the token stands for. */
  count: number;
  /** A unique enemy (Varick). */
  unique: boolean;
  hidden: boolean;
  /** The pending choice's answer that picks this piece, if one does: clicking it answers. */
  answer: Option | null;
  /** The odds of that answer. */
  odds: Odds | null;
  /** The answer that is focused in the "now" box picks this piece. */
  focused: boolean;
  /** An enemy's card and its health now, for the card shown large on hover. */
  enemy: EnemyMarks | null;
  /** The rogue a rogue's token stands for, for their card shown on hover. */
  rogue: RogueId | null;
}

/** What an enemy's card shows beyond its printed face: its card, and its health now. */
export interface EnemyMarks {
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
  /** The odds of the roll taking it starts. */
  odds: Odds | null;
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
  /** The pending choice picks it, or a piece in it. */
  target: boolean;
  /** The odds of the answer that picks the room itself. */
  odds: Odds | null;
  /** The answer focused in the "now" box picks it, or a piece in it. */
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
  const odds = (option: Option | null) => option && oddsOf(scene.previews(option));
  const l = location(state, cell);
  const side = shownSide(l);
  const targets = choiceTargets(state);
  const focusedTarget = targets.options[ui.menuIndex];
  const rogues = state.rogues.filter((r) => r.status === "active" && r.location === cell);
  const enemies = state.enemies.filter((e) => e.location === cell);
  const pieces: RoomPiece[] = [
    ...rogues.map((r): RoomPiece => {
      const def = getRogueDef(r.defId);
      return {
        key: `rogue:${r.id}`,
        kind: "rogue",
        name: def.name,
        classes: def.classes,
        icon: null,
        count: 1,
        unique: false,
        hidden: r.hidden,
        answer: null,
        odds: null,
        focused: false,
        enemy: null,
        rogue: r.id,
      };
    }),
    ...(rogues.length + enemies.length > FULL_ROW
      ? stackEnemies(enemies, targets.enemies)
      : enemies.map((enemy) => ({ enemy, count: 1 }))
    ).map(({ enemy: e, count }): RoomPiece => {
      const answer = targets.enemies.get(e.uid) ?? null;
      const def = getCardDef(e.defId);
      return {
        key: `enemy:${e.uid}`,
        kind: "enemy",
        name: def.name,
        classes: null,
        icon: cardIcon(def.id),
        count,
        unique: def.category === "enemy" && def.unique,
        hidden: false,
        answer,
        odds: odds(answer),
        focused: answer !== null && answer === focusedTarget,
        enemy:
          def.category === "enemy"
            ? {
                defId: def.id,
                health: def.health(state) - e.damage,
                maxHealth: def.health(state),
              }
            : null,
        rogue: null,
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
      return { key: a.id, label: a.label, option, odds: odds(option) };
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
    pieces,
    here: rogues.some((r) => r.id === state.activeRogue),
    actionable: options.length > 0,
    ownAction: options.some((o) => o.kind === "locationAction"),
    cursor: ui.cursorVisible && ui.cursor.zone === "map" && ui.cursor.cell === cell,
    selected: ui.menu?.kind === "cell" && ui.menu.cell === cell,
    target: targets.cells.has(cell) || pieces.some((p) => p.answer !== null),
    odds: odds(targets.cells.get(cell) ?? null),
    targetFocused:
      focusedTarget !== undefined &&
      (focusedTarget.cell === cell ||
        rogues.some((r) => r.id === focusedTarget.rogue) ||
        enemies.some((e) => e.uid === focusedTarget.enemy)),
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
    if (!target || !("cell" in target) || target.cell !== cell) return [];
    return [{ who: rogueBadge(r), strong: on.includes(r.id) }];
  });
}

/** How many full-size tokens fit in a room's row (the room's width in `styles/base/room.css`). */
const FULL_ROW = 7;

/**
 * When a room's pieces don't all fit in its row, identical enemies share one
 * token, with a count: same card, same damage. An enemy a pending choice picks
 * keeps its own token, so clicking it picks that one.
 */
function stackEnemies(
  enemies: EnemyState[],
  targets: Map<number, Option>,
): { enemy: EnemyState; count: number }[] {
  const stacks = new Map<string, { enemy: EnemyState; count: number }>();
  for (const e of enemies) {
    const key = targets.has(e.uid) ? `uid:${e.uid}` : `${e.defId}:${e.damage}`;
    const stack = stacks.get(key);
    if (stack) stack.count += 1;
    else stacks.set(key, { enemy: e, count: 1 });
  }
  return [...stacks.values()];
}

/** More locks than this show as a count: as many marks as fit the room's width. */
const LOCKS_SHOWN = 14;

/**
 * How the pieces fit: one full-size token each while they fit in the row;
 * then identical enemies stack (in `roomData`); then every token shrinks;
 * then they overlap, as cards in hand do.
 */
function crowding(pieces: number): "few" | "many" | "packed" {
  return pieces <= FULL_ROW ? "few" : pieces <= FULL_ROW + 1 ? "many" : "packed";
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
    ...(room.odds ? [room.odds.label] : []),
    ...(room.text ? [room.text] : []),
    ...room.attachments.map((a) => `${a.count > 1 ? `${a.count} × ${a.name}` : a.name}: ${a.text}`),
    ...room.pieces.map(pieceName),
  ].join(", ");
}

function pieceName(p: RoomPiece): string {
  const name = p.count > 1 ? `${p.count} × ${p.name}` : p.hidden ? `${p.name} (hidden)` : p.name;
  return p.odds ? `${name} (${p.odds.label})` : name;
}

/** How long a room takes to turn face up. */
const FLIP_MS = 840;

/**
 * Turns the room over when it's revealed: the face swings in from edge-on, as a
 * card turned over on the table. Only on the change, not when a room is already
 * face up as it first draws, nor when it goes face down (an undo). Short, so it
 * never holds up play, and the face is readable as it lands.
 */
function useFlipOnReveal(ref: React.RefObject<HTMLElement | null>, faceUp: boolean): void {
  const was = useRef(faceUp);
  useLayoutEffect(() => {
    const turned = faceUp && !was.current;
    was.current = faceUp;
    if (!turned) return;
    ref.current?.animate(
      [
        { transform: "perspective(900px) rotateY(90deg)" },
        { transform: "perspective(900px) rotateY(-8deg)", offset: 0.75 },
        { transform: "perspective(900px) rotateY(0deg)" },
      ],
      { duration: scaled(FLIP_MS), easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
    );
  }, [faceUp, ref]);
}

export function Room({
  room,
  style,
  onClick,
  onAnswer,
  onPeek,
  onHover,
}: {
  room: RoomData;
  /** Where it sits and its size: the map's. */
  style?: React.CSSProperties;
  onClick?: () => void;
  /** Answers the pending prompt: a piece a choice picks, or one of the room's own actions. */
  onAnswer?: (answer: Option) => void;
  /** The pointer came onto a rogue's or an enemy's token (its place on screen), or left it (null). */
  onPeek?: (peek: { piece: RoomPiece; at: DOMRect } | null) => void;
  /** The pointer came onto the room, or left it. */
  onHover?: (on: boolean) => void;
}) {
  /** A piece the pending choice picks, or an action that can be taken, answers; any other click goes to the room. */
  const answerWith = (answer: Option | null) => (e: React.MouseEvent) => {
    if (!answer) return;
    e.stopPropagation();
    onAnswer?.(answer);
  };
  const ref = useRef<HTMLButtonElement>(null);
  useFlipOnReveal(ref, room.faceUp);
  return (
    <button
      ref={ref}
      type="button"
      className="r-room"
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
      <span className="r-room-head">
        <span className="r-room-name">{room.name}</span>
        {room.attachments.flatMap((a) => {
          const icon = cardIcon(a.defId);
          const mask = icon ? `url("${icon}")` : undefined;
          return a.copies.map((uid) => (
            <span
              key={uid}
              className="r-room-attachment"
              title={`${a.count > 1 ? `${a.name} ×${a.count}` : a.name}: ${a.text}`}
              style={{ maskImage: mask, WebkitMaskImage: mask }}
            />
          ));
        })}
      </span>
      <span
        className="r-room-locks"
        data-locked={room.locks > 0}
        title={lockLabel(room)}
        aria-hidden="true"
      >
        <span className="r-lock-badge">
          <Glyph name={room.locks > 0 ? "locked" : "defense"} />
          <span className="r-lock-badge-n">{room.defense}</span>
        </span>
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
      </span>
      {room.text && <span className="r-room-rules">{room.text}</span>}
      {room.actions.map((a) => (
        // biome-ignore lint/a11y/noStaticElementInteractions: the room's menu offers the same action by keyboard
        // biome-ignore lint/a11y/useKeyWithClickEvents: as above
        <span
          key={a.key}
          className="r-room-action"
          data-ready={a.option !== null}
          onClick={answerWith(a.option)}
        >
          {a.label}
          <OddsMark odds={a.odds} />
        </span>
      ))}
      <OddsMark odds={room.odds} />
      {room.watchers.map((w, i) => (
        <span
          key={w.who.id}
          className="r-room-watch"
          data-strong={w.strong}
          style={{ ...classColours(w.who.classes), "--w": i } as React.CSSProperties}
          title={`${w.who.name} is looking here`}
        >
          <span className="r-room-watch-pin">
            <RogueToken who={w.who} />
          </span>
        </span>
      ))}
      <span className="r-room-pieces" data-crowd={crowding(room.pieces.length)}>
        {room.pieces.map((p) => {
          // A token with a card to show on hover (an enemy's, a rogue's) needs no tooltip.
          const peeks = onPeek !== undefined && (p.enemy !== null || p.rogue !== null);
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: the choice's buttons in the "now" box answer it by keyboard
            // biome-ignore lint/a11y/useKeyWithClickEvents: as above
            <span
              key={p.key}
              className="r-token"
              data-piece={p.key}
              data-kind={p.kind}
              data-hidden={p.kind === "rogue" ? p.hidden : undefined}
              data-unique={p.unique || undefined}
              data-target={p.answer !== null}
              data-target-focused={p.focused}
              onClick={answerWith(p.answer)}
              onPointerEnter={
                peeks
                  ? (e) => onPeek({ piece: p, at: e.currentTarget.getBoundingClientRect() })
                  : undefined
              }
              onPointerLeave={peeks ? () => onPeek(null) : undefined}
              title={peeks ? undefined : pieceName(p)}
              style={p.classes ? classColours(p.classes) : undefined}
            >
              {p.icon ? (
                <span
                  className="r-token-icon"
                  style={{ maskImage: `url("${p.icon}")`, WebkitMaskImage: `url("${p.icon}")` }}
                />
              ) : (
                p.name[0]
              )}
              <OddsMark odds={p.odds} />
              {p.count > 1 && <span className="r-token-count">{p.count}</span>}
            </span>
          );
        })}
      </span>
    </button>
  );
}
