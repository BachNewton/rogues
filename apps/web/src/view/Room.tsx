/**
 * A room on the map: its card's art, its name, locks and Defense, its rules and
 * actions, attachments, and the rogues and enemies in it. Face down, it shows
 * its card's back. A pure view: it draws only its props, which `roomData`
 * derives from a scene. Where the room sits is the map's job.
 */
import {
  burdensOf,
  type CellId,
  defenseAt,
  type EnemyState,
  enemyForecast,
  enemySubversion,
  enemyVitals,
  type GameState,
  getCardDef,
  getRogueDef,
  locationText,
  type Option,
  type RogueBurden,
  type RogueId,
  type RoomNote,
  roomNotes,
  turnState,
  type Uid,
} from "@rogues/engine";
import { attackOn } from "../game/attack.ts";
import { counted, location, roguesToMove, roomPointedAt, shownSide } from "../game/describe.ts";
import { type TurnActions, turnActions } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { oddsOf } from "../game/odds.ts";
import { cellOptions } from "../game/options.ts";
import { restsOnTurn, stepCell } from "../game/steps.ts";
import { type Aim, aimAt, sameSource, stopsOf } from "../ui/acting.ts";
import { Chains } from "./Chains.tsx";
import { cardIcon, locationArt } from "./cardArt.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph } from "./Glyph.tsx";
import { type Side, sideToward } from "./geometry.ts";
import { Piece } from "./Piece.tsx";
import { ownColour, type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** What every token in a room shows. */
interface PieceBase {
  /** Which token it is, among those of its room. */
  key: string;
  name: string;
  health: number;
  maxHealth: number;
}

/** A rogue's token in a room. */
export interface RoguePiece extends PieceBase {
  kind: "rogue";
  rogue: RogueId;
  /** Their card, which picks their own colour. */
  defId: string;
  hidden: boolean;
  /** The attack on screen is aimed at them. */
  struck: boolean;
  /** The acting rogue's actions; null for anyone not acting. */
  actions: TurnActions | null;
  /** They are picked up, to move: held up by a click, or dragged. */
  taken: "drag" | "click" | null;
  /** The dangers in front of them: an injury, a stress. */
  burdens: RogueBurden[];
}

/** An enemy's token in a room: identical enemies can share one, with a count. */
export interface EnemyPiece extends PieceBase {
  kind: "enemy";
  /** The enemy it shows: the first of those that share it. */
  uid: Uid;
  /** Every enemy it stands for. */
  uids: Uid[];
  defId: string;
  /** Its card's icon. */
  icon: string | null;
  /** A unique enemy (Varick). */
  unique: boolean;
  /** The pending choice's answer that picks it, if one does: clicking it answers. */
  answer: Option | null;
  /** What that answer would roll, for screen readers; null for nothing. */
  roll: string | null;
  /** What is picked up can be put on it, or is over it now. */
  aim: Aim;
  /** The answer that is focused in the "now" box picks it. */
  focused: boolean;
  /** It is attacking, for as long as its attack is on screen. */
  attacking: boolean;
  /** It will attack this round, as things stand: where it is, or where it moves to. */
  attacks: boolean;
  /** The side it will leave its room by this round, as things stand; null when it stays. */
  moves: Side | null;
  /** Both in the engine's words, for screen readers. */
  forecast: string;
}

export type RoomPiece = RoguePiece | EnemyPiece;

/** A card attached to a room (Grasping Shadows): a danger to anyone there. Copies of one card share an entry. */
export interface RoomAttachment {
  key: string;
  defId: string;
  name: string;
  /** The card's rules. */
  text: string;
  /** How many copies are attached. */
  count: number;
  /** Each copy's card, one icon each. */
  copies: Uid[];
}

/** One of the room's own actions ("As an action, …"). */
export interface RoomAction {
  key: string;
  label: string;
  /** How many of the times it must be done are, when it takes several to come to anything (subverting a boss). */
  steps?: { done: number; of: number };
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
  /** What is picked up can be put here, or is over it now. */
  aim: Aim;
  /** Something is picked up that can't go here, nor on anything here. */
  aside: boolean;
  /** Something in the game stops what is picked up from being done here, and only that: it is chained. */
  stopped: boolean;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
  /** The pending choice picks the room itself: a piece it picks is marked on the piece. */
  target: boolean;
  /** What the answer that picks the room itself would roll, for screen readers; null for nothing. */
  roll: string | null;
  /** The answer focused in the "now" box picks the room itself. */
  targetFocused: boolean;
  /** What's being resolved happens here. */
  spot: boolean;
  /**
   * The other players holding something over this room or an enemy in it
   * (`net/attention.ts`), each a ring with their rogue's token: strong for a
   * rogue the game is on.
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

/** The room with the spot ring: where the step on screen happened, where a test or window happens, or what rests on the acting rogue's own turn. None while something is held: only the places it goes to are ringed then. */
export function spotOf({ state, step, rest, ui }: Scene): CellId | null {
  if (step) return stepCell(state, step.events);
  if (ui.taken) return null;
  const spot = spotCell(state);
  if (spot || !rest) return spot;
  return restsOnTurn(state, rest) ? stepCell(rest.state, rest.events) : null;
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
    ...rogues.map((r): RoguePiece => {
      const turn = turnState(state, r.id);
      return {
        key: `rogue:${r.id}`,
        kind: "rogue",
        rogue: r.id,
        defId: r.defId,
        name: getRogueDef(r.defId).name,
        hidden: r.hidden,
        struck: attack?.rogue === r.id && ui.taken === null,
        health: r.health,
        maxHealth: r.maxHealth,
        actions: turn === "acting" || turn === "offered" ? turnActions(r, scene.held) : null,
        taken:
          ui.taken && sameSource(ui.taken.source, { kind: "rogue", rogue: r.id })
            ? ui.taken.how
            : null,
        burdens: burdensOf(state, r.id),
      };
    }),
    ...(rogues.length + enemies.length > FULL_ROW
      ? stackEnemies(state, enemies, targets.enemies, attack?.enemy ?? null)
      : enemies.map((e) => [e] as const)
    ).map(([e, ...same]): EnemyPiece => {
      const answer = targets.enemies.get(e.uid) ?? null;
      const def = getCardDef(e.defId);
      const { to, attacks, text } = enemyForecast(state, e.uid);
      const { health, maxHealth } = enemyVitals(state, e.uid);
      return {
        key: `enemy:${e.uid}`,
        kind: "enemy",
        uid: e.uid,
        uids: [e, ...same].map((x) => x.uid),
        defId: def.id,
        name: def.name,
        icon: cardIcon(def.id),
        unique: def.category === "enemy" && def.unique,
        answer,
        aim: aimAt(
          ui.taken,
          (p) => p.at === "enemy" && [e, ...same].some((x) => x.uid === p.enemy),
        ),
        roll: roll(answer ?? undefined),
        focused: answer !== null && answer === focusedTarget,
        attacking: attack?.enemy === e.uid,
        health,
        maxHealth,
        attacks: attacks.length > 0,
        moves: to === null ? null : sideToward(cell, to),
        forecast: text,
      };
    }),
  ];
  const options = cellOptions(state, state.pending, cell);
  const { taken } = ui;
  const aim = aimAt(taken, (p) => p.at === "cell" && p.cell === cell);
  const stopped =
    taken !== null && stopsOf(scene, taken.source).some((s) => "cell" in s && s.cell === cell);
  const here = rogues.some((r) => r.id === state.activeRogue);
  const anywhere = taken?.targets.some((t) => t.place.at === "map") ?? false;
  const faceUp = l.revealed || l.back === null;
  return {
    cell,
    faceUp,
    name: side.name,
    art: locationArt(side.id),
    text: locationText(side),
    actions: [
      ...(faceUp ? (side.actions ?? []) : []).map((a) => {
        const option =
          options.find((o) => o.kind === "locationAction" && o.ability === a.id) ?? null;
        return { key: a.id, label: a.label, option };
      }),
      ...actionsOnThings(state, enemies, l.attachments, options),
    ],
    defense: defenseAt(state, cell),
    locks: l.locks,
    attachments: l.attachments.reduce<RoomAttachment[]>((out, uid) => {
      const card = state.cards[uid];
      if (!card) return out;
      const same = out.find((a) => a.defId === card.defId);
      if (same) {
        same.count += 1;
        same.copies.push(uid);
      } else {
        const def = getCardDef(card.defId);
        out.push({
          key: String(uid),
          defId: def.id,
          name: def.name,
          text: def.text,
          count: 1,
          copies: [uid],
        });
      }
      return out;
    }, []),
    notes: roomNotes(state, cell),
    pieces,
    here,
    aim,
    aside:
      taken !== null &&
      !anywhere &&
      !here &&
      !stopped &&
      aim === null &&
      !pieces.some((p) => p.kind === "enemy" && p.aim !== null),
    stopped: stopped && aim === null,
    cursor: ui.cursorVisible && ui.cursor.zone === "map" && ui.cursor.cell === cell,
    target: targets.cells.has(cell),
    roll: roll(targets.cells.get(cell)),
    targetFocused: focusedTarget !== undefined && focusedTarget.cell === cell,
    spot: spotOf(scene) === cell,
    watchers: watchersOf(scene, cell),
  };
}

/** How many of an action's times are done, as a dot each. */
function Steps({ done, of }: { done: number; of: number }) {
  return (
    <span className="r-room-steps" role="img" aria-label={`${done} of ${of} done`}>
      {Array.from({ length: of }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: dots are alike, in place order
        <span key={i} data-done={i < done} />
      ))}
    </span>
  );
}

/** What the enemies in a room, and the dangers attached to it, let a rogue there do about them for an action: one for each kind, however many there are of it. */
function actionsOnThings(
  state: GameState,
  enemies: readonly EnemyState[],
  attached: readonly Uid[],
  options: readonly Option[],
): RoomData["actions"] {
  const offered = (kind: Option["kind"], defId: string, ability: string) =>
    options.find(
      (o) =>
        o.kind === kind &&
        o.ability === ability &&
        o.card !== undefined &&
        state.cards[o.card]?.defId === defId,
    ) ?? null;
  const defs = [...enemies.map((e) => e.uid), ...attached].map(
    (uid) => state.cards[uid]?.defId ?? "",
  );
  return [...new Set(defs)].flatMap((defId) => {
    const def = getCardDef(defId);
    if (def.category === "enemy") {
      const enemy = enemies.find((e) => e.defId === defId);
      const steps = enemy && enemySubversion(state, enemy.uid);
      return (def.actions ?? []).map(({ id, label }) => ({
        key: `${defId}:${id}`,
        label,
        ...(steps && steps.of > 1 ? { steps } : {}),
        option: offered("enemyAction", defId, id),
      }));
    }
    const action = def.category === "danger" ? def.attachment?.action : undefined;
    if (!action) return [];
    const { id, label } = action;
    return [{ key: `${defId}:${id}`, label, option: offered("dangerAction", defId, id) }];
  });
}

/** The other players on this room, or on an enemy in it, in seat order. */
function watchersOf({ state, attention }: Scene, cell: CellId): RoomData["watchers"] {
  if (!attention) return [];
  const on = roguesToMove(state);
  return state.rogues.flatMap((r) => {
    const target = attention[r.id]?.on;
    if (!target || roomPointedAt(state, target) !== cell) return [];
    return [{ who: rogueBadge(r), strong: on.includes(r.id) }];
  });
}

/** How many full-size tokens fit in a room's row (the room's width in `styles/base/room.css`). */
const FULL_ROW = 7;

/**
 * When a room's pieces don't all fit in its row, identical enemies share one
 * token, with a count: same card, same damage and the same forecast. An enemy a pending choice
 * picks keeps its own token, so clicking it picks that one, and so does the
 * enemy attacking, so it is plain which one it is.
 */
function stackEnemies(
  state: GameState,
  enemies: EnemyState[],
  targets: Map<number, Option>,
  attacking: number | null,
): [EnemyState, ...EnemyState[]][] {
  const stacks = new Map<string, [EnemyState, ...EnemyState[]]>();
  for (const e of enemies) {
    const apart = targets.has(e.uid) || e.uid === attacking;
    const key = apart
      ? `uid:${e.uid}`
      : `${e.defId}:${e.damage}:${enemyForecast(state, e.uid).text}`;
    const stack = stacks.get(key);
    if (stack) stack.push(e);
    else stacks.set(key, [e]);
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
    ? `${counted(room.locks, "lock")}, Defense ${room.defense}`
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
    ...room.watchers.map((w) => `${w.who.name} is aiming here`),
  ].join(", ");
}

function pieceName(p: RoomPiece): string {
  if (p.kind === "rogue") return p.hidden ? `${p.name} (hidden)` : p.name;
  const name = p.uids.length > 1 ? `${p.uids.length} × ${p.name}` : p.name;
  return `${name} (${p.roll ? `${p.roll}. ` : ""}${p.forecast})`;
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
      data-aim={room.aim}
      data-aside={room.aside || undefined}
      data-stopped={room.stopped || undefined}
      data-attached={room.attachments.length > 0}
      data-here={room.here}
      data-cursor={room.cursor}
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
      {room.stopped && <Chains on="room" />}
      <span className="r-room-top" data-details={detailsKey.room(room.cell)}>
        <span className="r-room-head">
          <span className="r-room-name">{room.name}</span>
          {room.text && <span className="r-room-rules">{room.text}</span>}
          {room.actions.length > 0 && (
            <span className="r-room-actions" data-several={room.actions.length > 1}>
              {room.actions.map((a) => (
                // biome-ignore lint/a11y/noStaticElementInteractions: Enter on the acting rogue's room takes it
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
                  {a.steps && <Steps {...a.steps} />}
                </span>
              ))}
            </span>
          )}
        </span>
        <span
          className="r-room-locks"
          data-motion={anchor.locks(room.cell)}
          data-locked={room.locks > 0}
          aria-hidden="true"
        >
          {room.locks > 0 && (
            <span className="r-locks" data-locks="">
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
                  key={n.name}
                  className="r-room-kept"
                  data-details={detailsKey.kept(room.cell, n.by)}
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
                    data-motion={anchor.attachment(uid)}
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
