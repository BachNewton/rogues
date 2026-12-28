/**
 * The motion layer: plays each change the game store presents, from what the
 * screen showed to what it shows now, as `game/motions.ts` plans it. It is the
 * one place anything on screen moves because the game changed, for the
 * player's own click, a partner's command and a step of the rules alike.
 *
 * How: just before the screen changes (the store's `setState`, before React
 * draws the new state), it notes where every anchored thing is (`data-motion`)
 * and copies what it will need of how things looked. Once the new state is
 * drawn, it plays the plan's beats over it: copies travel over the screen
 * (cards) or inside the map layer (pieces, in world coordinates, so the camera
 * stays the player's), and what a beat hasn't reached yet keeps its old look.
 * The screen underneath is already the new state: settling a motion, which a
 * press or the next change does, only takes the copies away.
 *
 * Every duration is as designed (`MOTION_MS`) and played at the game's speed
 * (`scaled`).
 *
 * What is heard goes with what moves: the layer plays a transition's sounds
 * (`game/sounds.ts`) in the same time, and settling drops those still to come.
 */
import { useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import cardBackUrl from "../assets/branding/card-back.svg";
import {
  anchor,
  CARD_FIRST_MS,
  DECK_MS,
  HELD_UP_MS,
  MOTION_MS,
  type Motion,
  motionMs,
  type Plan,
  PUT_DOWN_MS,
  planMs,
} from "../game/motions.ts";
import { ROLL_MS, type RollMoment, rollAt, rolled, rollTimes } from "../game/rollPlay.ts";
import { FALL_LANDS_MS, LOCK_CLICK_MS } from "../game/sounds.ts";
import { scaled } from "../game/speed.ts";
import { onSettleMotion, type Transition, useGame } from "../game/store.ts";
import { cameraNow } from "../ui/camera.ts";
import { playSound } from "../ui/sound.ts";
import { CardFace } from "./Card.tsx";
import { drawDice } from "./Dice.tsx";
import { objectivesData } from "./Objectives.tsx";
import { useRollMoment } from "./rollMoment.ts";
import { SettledCard } from "./SettledCard.tsx";
import { afterSettled, clearSettled, hurrySettled, playSettled } from "./settledObjectives.ts";

/** Where a thing is: on the screen, or in the map's world, which the camera moves. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  world: boolean;
}

interface Seen {
  el: HTMLElement;
  box: Box;
  /** The anchors of everything it stands for: several for a token identical enemies share. */
  names: string[];
  /** The room it was in, for a piece: by the time a piece that went is played, it is off the page. */
  room?: string | undefined;
  /** A copy of how it looked just before the change, for what the plan needs. */
  look?: HTMLElement;
}

/** Everything anchored on screen, by what it is: one thing can show in several places (Lydia's gear on her frame and on her side of the table). */
type Seens = Map<string, Seen[]>;

/** What the screen showed just before the change. */
interface Before {
  n: number;
  seen: Seens;
}

const EASE = "cubic-bezier(0.3, 0.7, 0.4, 1)";
/** How far above its path a card rises in flight, and a piece being carried, in pixels. */
const ARC = 40;
const LIFT = 1.18;
/** How far a card of the hand is lowered away from the middle, and the hand raised (`band.css`), in pixels. */
const FAN_DROP = 0.6;
const FAN_RISE = 5;

let before: Before | null = null;
/** What is playing now: brought to its end at once by `settle`. */
const running = {
  animations: new Set<Animation>(),
  timers: new Set<ReturnType<typeof setTimeout>>(),
  copies: new Set<HTMLElement>(),
  hidden: new Map<HTMLElement, number>(),
};

// ---- Measuring

function worldLayer(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".r-world");
}

function boxOf(el: HTMLElement): Box | null {
  const r = el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  const world = el.closest<HTMLElement>(".r-world");
  if (world) {
    const o = world.getBoundingClientRect();
    const z = cameraNow()?.zoom ?? 1;
    return {
      x: (r.left - o.left) / z,
      y: (r.top - o.top) / z,
      w: r.width / z,
      h: r.height / z,
      world: true,
    };
  }
  return { x: r.left, y: r.top, w: r.width, h: r.height, world: false };
}

/** Where a piece being dragged is: at the pointer, where its token is drawn, and as large as it is in its room. */
function draggedBox(piece: HTMLElement, home: Box): Box {
  const token = document.querySelector<HTMLElement>('.r-ghost[data-kind="rogue"] > :first-child');
  if (!token || !home.world) return home;
  const at = token.getBoundingClientRect();
  const from = piece.getBoundingClientRect();
  const zoom = from.width / home.w || 1;
  return {
    ...home,
    x: home.x + (at.left + at.right - from.left - from.right) / 2 / zoom,
    y: home.y + (at.top + at.bottom - from.top - from.bottom) / 2 / zoom,
  };
}

/** Every anchored thing on screen, by what it is, in the page's order but for a copy being dragged, which comes first. */
function scan(): Seens {
  const found: Seens = new Map();
  for (const el of document.querySelectorAll<HTMLElement>("[data-motion]")) {
    const names = (el.dataset.motion ?? "").split(" ");
    const home = boxOf(el);
    if (!home) continue;
    const box = el.dataset.taken === "drag" ? draggedBox(el, home) : home;
    const room = names[0]?.startsWith("piece:") ? roomOf(el) : undefined;
    const seen: Seen = { el, box, names, room };
    for (const name of names) {
      const list = found.get(name) ?? [];
      if (el.dataset.drag !== undefined) list.unshift(seen);
      else list.push(seen);
      found.set(name, list);
    }
  }
  return found;
}

/** Where a thing shows first: the copy being dragged, else the first on the page. */
function firstOf(seen: Seens, name: string | null): Seen | undefined {
  return name === null ? undefined : seen.get(name)?.[0];
}

/** The part of a thing that shows it: a card's face, a card back's picture, else the thing itself. */
function lookOf(el: HTMLElement): HTMLElement {
  return el.querySelector<HTMLElement>(".r-face") ?? el.querySelector<HTMLElement>("img") ?? el;
}

/** Whether a thing shows a card face down. */
function isBack(el: HTMLElement): boolean {
  return el.dataset.back !== undefined;
}

/**
 * What a copy keeps of how each part looked, set on it as it was: a copy sits
 * outside the place that gave it its look (a figure sits on its line as its
 * column sets it), so without these it would show a few pixels off, or show
 * what that place hides. Sizes aren't
 * kept: a copy is drawn at the size of the box it is placed in. Nor is
 * visibility: what it copies may be held out of sight by a motion meanwhile.
 */
const LOOK = [
  "display",
  "opacity",
  "filter",
  "color",
  "line-height",
  "font-weight",
  "letter-spacing",
  "box-shadow",
  "white-space",
  "text-align",
  "align-items",
  "justify-content",
] as const;

/** A copy of how something looks, that no motion will take for the thing itself. */
function copyOf(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = [el, ...el.querySelectorAll<HTMLElement>("*")];
  const into = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  from.forEach((node, i) => {
    const part = into[i];
    if (!part) return;
    const style = getComputedStyle(node);
    for (const prop of LOOK) part.style.setProperty(prop, style.getPropertyValue(prop));
    // A canvas is copied without what is drawn on it.
    if (node instanceof HTMLCanvasElement && node.width > 0) {
      (part as HTMLCanvasElement).getContext("2d")?.drawImage(node, 0, 0);
    }
  });
  // Nor what is only there for the pointer: a pile's "Scrap · +2 gear" while a card is over it.
  for (const hint of copy.querySelectorAll("[data-transient]")) hint.remove();
  // Not what the pointer was doing to it: a pile lit as a place to drop a card is still a pile.
  const marked = "[data-motion], [id], [data-aim], [data-cursor], [data-take]";
  for (const node of [copy, ...copy.querySelectorAll<HTMLElement>(marked)]) {
    for (const attr of ["data-motion", "id", "data-aim", "data-cursor", "data-take"]) {
      node.removeAttribute(attr);
    }
  }
  // A piece being dragged is itself at the pointer, not the shade it leaves in its room.
  if (el.dataset.taken === "drag") copy.style.opacity = "1";
  delete copy.dataset.taken;
  copy.setAttribute("aria-hidden", "true");
  copy.removeAttribute("tabindex");
  copy.style.fontSize = getComputedStyle(el).fontSize;
  return copy;
}

/**
 * A copy of how a card looks where it is: its face (or back) in a bare shell
 * of what holds it, so the look its state gives it comes too (dimmed while it
 * can't be used, lit while it can), and it travels as it will land.
 */
function cardCopy(el: HTMLElement): HTMLElement {
  const look = lookOf(el);
  if (look === el) return copyOf(el);
  const shell = el.cloneNode(false) as HTMLElement;
  for (const attr of [
    ...["data-motion", "id", "data-cursor", "data-selected", "data-lifted", "data-grown"],
    ...["data-take", "tabindex"],
  ]) {
    shell.removeAttribute(attr);
  }
  shell.setAttribute("aria-hidden", "true");
  Object.assign(shell.style, { padding: "0", border: "none", outline: "none", background: "none" });
  shell.appendChild(copyOf(look));
  return shell;
}

/** The anchors whose old look a plan needs. */
function looksNeeded(plan: Plan): Set<string> {
  const names = new Set<string>([anchor.now, anchor.nowCard, ...plan.holds.map((h) => h.anchor)]);
  for (const { objective } of plan.settled ?? []) names.add(anchor.objective(objective));
  for (const beat of plan.beats) {
    for (const m of beat.motions) {
      if (m.kind === "card") names.add(`card:${m.card}`);
      if (m.kind === "carry") names.add(m.piece);
      if (m.kind === "tally") names.add(m.what);
    }
  }
  return names;
}

// ---- Playing

function overlay(world: boolean): HTMLElement | null {
  const parent = world ? worldLayer() : document.querySelector<HTMLElement>(".r-app");
  if (!parent) return null;
  const cls = world ? "r-motion-world" : "r-motion";
  let layer = parent.querySelector<HTMLElement>(`:scope > .${cls}`);
  if (!layer) {
    layer = document.createElement("div");
    layer.className = cls;
    layer.setAttribute("aria-hidden", "true");
    parent.appendChild(layer);
  }
  // Last, so it is over everything else there.
  if (parent.lastElementChild !== layer) parent.appendChild(layer);
  return layer;
}

/** Puts a copy where a box is, over everything. */
function place(copy: HTMLElement, box: Box): HTMLElement | null {
  const layer = overlay(box.world);
  if (!layer) return null;
  copy.classList.add("r-flying");
  Object.assign(copy.style, {
    position: "absolute",
    left: `${box.x}px`,
    top: `${box.y}px`,
    width: `${box.w}px`,
    height: `${box.h}px`,
    margin: "0",
    transform: "none",
    translate: "none",
    rotate: "none",
    scale: "none",
    visibility: "visible",
    animation: "none",
  });
  copy.style.setProperty("--card-w", `${box.w}px`);
  layer.appendChild(copy);
  running.copies.add(copy);
  return copy;
}

function hide(el: HTMLElement): void {
  const n = running.hidden.get(el) ?? 0;
  running.hidden.set(el, n + 1);
  el.style.visibility = "hidden";
}

function show(el: HTMLElement): void {
  const n = (running.hidden.get(el) ?? 0) - 1;
  if (n > 0) {
    running.hidden.set(el, n);
    return;
  }
  running.hidden.delete(el);
  el.style.visibility = "";
}

function drop(copy: HTMLElement): void {
  running.copies.delete(copy);
  copy.remove();
}

function animate(el: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Animation {
  const animation = el.animate(frames, options);
  running.animations.add(animation);
  const done = () => running.animations.delete(animation);
  animation.finished.then(done, done);
  return animation;
}

/** Runs `fn` after a number of milliseconds as designed, at the game's speed. */
function later(ms: number, fn: () => void): void {
  if (ms <= 0) {
    fn();
    return;
  }
  const timer = setTimeout(() => {
    running.timers.delete(timer);
    fn();
  }, scaled(ms));
  running.timers.add(timer);
}

/** Brings everything playing to its end at once: copies go, and everything hidden shows. */
function settle(): void {
  for (const timer of running.timers) clearTimeout(timer);
  running.timers.clear();
  for (const animation of running.animations) animation.cancel();
  running.animations.clear();
  for (const copy of running.copies) copy.remove();
  running.copies.clear();
  for (const el of running.hidden.keys()) el.style.visibility = "";
  running.hidden.clear();
  if (useRollMoment.getState().at) useRollMoment.setState({ at: null });
  hurrySettled();
}

/** A box's centre, and the move from one box to another, in the space they share. */
function shift(from: Box, to: Box): { dx: number; dy: number; sx: number; sy: number } {
  return {
    dx: to.x + to.w / 2 - (from.x + from.w / 2),
    dy: to.y + to.h / 2 - (from.y + from.h / 2),
    sx: to.w / from.w,
    sy: to.h / from.h,
  };
}

/** A card back, the size of a box. */
function backCopy(): HTMLElement {
  const img = document.createElement("img");
  img.src = cardBackUrl;
  img.alt = "";
  img.className = "r-flying-back";
  return img;
}

interface Played {
  before: Before;
  after: Seens;
  /** Copies kept of how held things looked, by anchor, until their hold ends. */
  held: Map<string, HTMLElement[]>;
  /** Pieces carried into a room still out of sight (one about to turn over), standing there until it shows. */
  resting: Map<string, HTMLElement>;
  /** Tokens some of whose enemies are still to arrive: how many, and the copy that stands there for the others. */
  awaiting: Map<HTMLElement, { missing: number; others: HTMLElement | null }>;
}

/** Whether something is out of sight because a motion is keeping what it is in hidden. */
function hiddenWithin(el: HTMLElement): boolean {
  for (let at = el.parentElement; at; at = at.parentElement)
    if (running.hidden.has(at)) return true;
  return false;
}

/** A shared token's count set to `n`; a token for one shows none. */
function setCount(token: HTMLElement, n: number): void {
  const count = token.querySelector<HTMLElement>("[data-piece-count]");
  if (n < 2) count?.remove();
  else if (count) count.textContent = String(n);
}

/**
 * One of a shared token's enemies is still on its way: until it lands
 * (`arrived`), the token shows as it is without it, or not at all when it
 * stands for no other.
 */
function awaitPiece(p: Played, { el, box, names }: Seen): void {
  const missing = (p.awaiting.get(el)?.missing ?? 0) + 1;
  let others = p.awaiting.get(el)?.others ?? null;
  if (missing === 1) {
    others = place(copyOf(el), box);
    hide(el);
  }
  if (others && missing === names.length) {
    drop(others);
    others = null;
  }
  if (others) setCount(others, names.length - missing);
  p.awaiting.set(el, { missing, others });
}

/** One of a shared token's enemies has landed on it. */
function arrived(p: Played, { el, box, names }: Seen): void {
  const at = p.awaiting.get(el);
  if (!at) return;
  if (at.missing === 1) {
    if (at.others) drop(at.others);
    p.awaiting.delete(el);
    show(el);
    return;
  }
  // The copy keeps no count it once lost, so it is made again from the token.
  if (at.others) drop(at.others);
  const others = place(copyOf(el), box);
  const missing = at.missing - 1;
  if (others) setCount(others, names.length - missing);
  p.awaiting.set(el, { missing, others });
}

/** Where a thing shows now, or else the tokens of those it shared one with: an enemy gone from a stack leaves the rest. */
function nowOrRest(p: Played, name: string): Seen[] {
  const now = p.after.get(name);
  if (now) return now;
  const rest = firstOf(p.before.seen, name)?.names.find((other) => p.after.has(other));
  return (rest && p.after.get(rest)) || [];
}

/** Takes the copy a hold keeps of something for a motion of its own (a room turning, a piece leaving); any others go. */
function takeHeld(p: Played, name: string): HTMLElement | undefined {
  const copies = p.held.get(name);
  p.held.delete(name);
  for (const extra of copies?.slice(1) ?? []) drop(extra);
  return copies?.[0];
}

/** One of the faces the layer keeps of the cards a plan moves (`MotionLayer`). */
function keptFace(card: number, size: "mini" | "full"): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `.r-motion-faces > [data-face="${card}"] > .r-face[data-size="${size}"]`,
  );
}

/**
 * A card's face as a place would show it, for a card that isn't shown anywhere:
 * one from a deck, or under the top of a pile. It is put in the place only while its look is copied.
 */
function faceIn(card: number, place: HTMLElement | undefined): HTMLElement | null {
  const face = keptFace(card, "mini");
  if (!face) return null;
  if (!place?.isConnected) return copyOf(face);
  const guest = face.cloneNode(true) as HTMLElement;
  place.appendChild(guest);
  const copy = copyOf(guest);
  guest.remove();
  return copy;
}

/**
 * A card has left a pile, or landed on it, while the pile still shows how it
 * was because others are yet to: its count goes with each, and where it shows
 * its top card (a partner's discard pile) that is the one that landed.
 */
function countCard(p: Played, pile: string | null, by: 1 | -1, top?: HTMLElement | null): void {
  for (const copy of (pile !== null && p.held.get(pile)) || []) {
    const count = copy.querySelector<HTMLElement>("[data-pile-count]");
    if (!count) continue;
    const n = Number(count.textContent) + by;
    count.textContent = String(n);
    copy.dataset.empty = String(n === 0);
    if (!top) continue;
    copy.querySelector(".r-face")?.remove();
    copy.prepend(top);
  }
}

/** Where a card comes from when that isn't a card's shape: a small card's place in the middle of it. */
function cardShaped(box: Box): Box {
  if (box.w <= box.h) return box;
  const w = Math.min(box.w, box.h * 2);
  const h = w * 1.4;
  return { ...box, x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Where a card played from the hand is held up, for all to read: over the map's middle, clear of the round. */
function heldUpBox(): Box {
  const w = 200;
  const h = 280;
  return {
    x: (window.innerWidth - w) / 2,
    y: Math.max(8, window.innerHeight * 0.21),
    w,
    h,
    world: false,
  };
}

/** A card played from the hand: it comes up full, stays while what it does begins, then goes to the discard pile. False when there is nowhere to play it. */
function playHeldUp(m: Extract<Motion, { kind: "card" }>, p: Played): boolean {
  const was = firstOf(p.before.seen, `card:${m.card}`);
  const to = firstOf(p.after, m.to)?.box;
  const face = keptFace(m.card, "full");
  if (!was || !to || !face || isBack(was.el) || was.box.world || to.world) return false;
  const from = was.box;
  const box = heldUpBox();
  const full = place(copyOf(face), box);
  if (!full) return false;
  // Lying over the game, not in a row of cards.
  full.style.boxShadow = "var(--r-card-lift)";
  countCard(p, m.from, -1);
  const pose = (at: Box, turn = 0) => {
    const { dx, dy, sx } = shift(box, at);
    return `translate(${dx}px, ${dy}px) scale(${sx}) rotate(${turn}deg)`;
  };
  const up = MOTION_MS.card;
  const all = up + HELD_UP_MS + PUT_DOWN_MS;
  // From the hand's size it changes into the full card as it comes up.
  const small = from.w < box.w * 0.9 ? keptFace(m.card, "mini") : null;
  const mini = small && place(copyOf(small), from);
  if (mini) {
    const { dx, dy, sx } = shift(from, box);
    animate(
      mini,
      [
        { transform: "none", opacity: 1 },
        {
          transform: `translate(${dx / 2}px, ${dy / 2}px) scale(${1 + (sx - 1) / 2})`,
          opacity: 0,
        },
      ],
      { duration: scaled(up * 0.45), fill: "forwards" },
    ).finished.then(
      () => drop(mini),
      () => drop(mini),
    );
  }
  animate(
    full,
    [
      { transform: pose(from), opacity: mini ? 0 : 1, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" },
      { transform: pose({ ...box, y: box.y - 6 }), opacity: 1, offset: (up * 0.8) / all },
      { transform: pose(box), offset: up / all },
      {
        transform: pose(box),
        offset: (up + HELD_UP_MS) / all,
        easing: "cubic-bezier(0.5, 0, 0.8, 0.5)",
      },
      { transform: pose(to, -14), opacity: 1 },
    ],
    { duration: scaled(all) },
  ).finished.then(
    () => {
      drop(full);
      countCard(p, m.to, 1);
    },
    () => drop(full),
  );
  return true;
}

/** How a card lies in the fan of a hand (`fanned` in `Band.tsx`): its turn, and what turning about its lower edge moves its middle by. */
function lieOf(el: HTMLElement | undefined, h: number): { turn: number; dx: number; dy: number } {
  const turn = Number.parseFloat(el?.style.getPropertyValue("--turn") || "0");
  if (!el || !turn) return { turn: 0, dx: 0, dy: 0 };
  const t = Number(el.style.getPropertyValue("--t"));
  const angle = (t * turn * Math.PI) / 180;
  return {
    turn: t * turn,
    dx: (h / 2) * Math.sin(angle),
    dy: t * t * FAN_DROP - FAN_RISE + (h / 2) * (1 - Math.cos(angle)),
  };
}

/** The part of a lost card's way spent turning face up over its deck, and then resting there. */
const LOST_TURN = 0.26;
const LOST_REST = 0.4;

/**
 * What stands for a place a card comes from or goes to. Played for an action, a
 * card goes into the "now" box: to what it adds to the roll, when it adds
 * something. The encounter deck is only on screen in its own step.
 */
function placeOf(
  seen: Seens,
  { card }: Extract<Motion, { kind: "card" }>,
  name: string | null,
): Seen | undefined {
  if (name === anchor.stage) return firstOf(seen, anchor.term(card)) ?? firstOf(seen, name);
  if (name === anchor.encounterDeck) return firstOf(seen, name) ?? firstOf(seen, anchor.encounters);
  return firstOf(seen, name);
}

/** A card travelling from where it was shown to where it is shown next, turning over on the way when its two ends differ. One that goes nowhere on screen rises and fades. */
function playCard(m: Extract<Motion, { kind: "card" }>, p: Played): void {
  if (m.played && playHeldUp(m, p)) return;
  const name = `card:${m.card}`;
  const was = firstOf(p.before.seen, name);
  const is = firstOf(p.after, name);
  const into = is ? undefined : placeOf(p.after, m, m.to);
  // Where it isn't shown itself, it lands as its place shows it: a partner's discard pile shows its face.
  const face = into?.el.querySelector<HTMLElement>(".r-face");
  // A partner's deck may have come on screen only now.
  // The encounter deck comes on as the first card is drawn from it.
  const drawn = m.from === anchor.encounterDeck ? firstOf(p.after, m.from) : undefined;
  const out = was
    ? undefined
    : (drawn ?? placeOf(p.before.seen, m, m.from) ?? placeOf(p.after, m, m.from));
  const from = was?.box ?? (out && cardShaped(out.box));
  const away = m.to === null && !is;
  const to = away
    ? from && { ...from, y: from.y - from.h * 0.8 }
    : (is?.box ?? (face ? boxOf(face) : null) ?? (into && cardShaped(into.box)));
  countCard(p, m.from, -1);
  if (!from || !to || from.world || to.world) {
    countCard(p, m.to, 1);
    return;
  }
  const startBack = was ? isBack(was.el) : m.back.from;
  const endBack = is ? isBack(is.el) : m.back.to || (!face && was !== undefined && isBack(was.el));
  const oldLook = was?.look;
  const newLook = is
    ? cardCopy(is.el)
    : face || !oldLook || startBack
      ? faceIn(m.card, into?.el)
      : null;
  const start = startBack ? backCopy() : (oldLook ?? faceIn(m.card, out?.el) ?? newLook);
  const end = endBack ? backCopy() : (newLook ?? oldLook);
  if (!start || !end) {
    countCard(p, m.to, 1);
    return;
  }
  if (is) hide(is.el);
  const ms = motionMs(m);
  // It lands as it will lie in the fan, and leaves it as it lay.
  const lay = lieOf(was?.el, from.h);
  const lies = lieOf(is?.el, to.h);
  /** Out of sight, over the end of the way. */
  const fade = (copy: HTMLElement) => {
    if (away)
      animate(copy, [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], {
        duration: scaled(ms),
        fill: "forwards",
      });
  };
  // To its place beside the "now" box it goes straight.
  const arc = is?.names.includes(anchor.nowCard) ? 0 : ARC;
  /**
   * Where the card is a part `t` of the way, on a rising arc, for a copy laid
   * out at `box`. Each copy is laid out at the size it shows at (the face it
   * leaves with at the size it left, the face it arrives with at the size it
   * lands), and only scaled on the way, so its text never wraps differently
   * from the card it stands for.
   */
  const pose = (box: Box, t: number, turn: number) => {
    const lerp = (a: number, b: number) => a + (b - a) * t;
    const x = lerp(from.x + from.w / 2, to.x + to.w / 2);
    const y = lerp(from.y + from.h / 2, to.y + to.h / 2) - arc * 4 * t * (1 - t);
    const dx = x - (box.x + box.w / 2) + lerp(lay.dx, lies.dx);
    const dy = y - (box.y + box.h / 2) + lerp(lay.dy, lies.dy);
    const sx = lerp(from.w, to.w) / box.w;
    const sy = lerp(from.h, to.h) / box.h;
    const lean = lerp(lay.turn, lies.turn);
    return `translate(${dx}px, ${dy}px) rotate(${lean}deg) scale(${sx}, ${sy}) rotateY(${turn}deg)`;
  };
  const land = () => {
    if (is) show(is.el);
    countCard(p, m.to, 1, face && faceIn(m.card, into?.el));
  };
  if (startBack === endBack) {
    const copy = place(start, from);
    if (!copy) {
      land();
      return;
    }
    fade(copy);
    const path = (box: Box) => [0, 0.5, 1].map((t) => ({ transform: pose(box, t, 0) }));
    // A face that changes on the way (a card going into play loses its cost, gains its uses) changes as it goes.
    const arriving = end !== start && !startBack ? place(end, to) : null;
    if (arriving) {
      // What the two faces share in the same place stays; anything else (the cost, a line that moves for the uses) fades out early.
      const within = (part: Element, root: Element) => {
        const r = part.getBoundingClientRect();
        const o = root.getBoundingClientRect();
        return { x: (r.left - o.left) / o.width, y: (r.top - o.top) / o.height };
      };
      for (const part of copy.querySelectorAll<HTMLElement>("[class]")) {
        const kind = part.classList[0];
        const same = kind ? arriving.querySelector(`.${kind}`) : null;
        const here = within(part, copy);
        const there = same ? within(same, arriving) : null;
        if (!there || Math.abs(here.x - there.x) > 0.02 || Math.abs(here.y - there.y) > 0.02) {
          animate(part, [{ opacity: 1 }, { opacity: 0 }], {
            duration: scaled(ms * 0.4),
            easing: "ease-out",
            fill: "forwards",
          });
        }
      }
      animate(
        arriving,
        path(to).map((frame, i) => ({ ...frame, opacity: i === 0 ? 0 : i === 1 ? 0.3 : 1 })),
        { duration: scaled(ms), easing: EASE },
      ).finished.then(
        () => drop(arriving),
        () => drop(arriving),
      );
    }
    animate(copy, path(from), { duration: scaled(ms), easing: EASE }).finished.then(
      () => {
        drop(copy);
        land();
      },
      () => drop(copy),
    );
    return;
  }
  // Turning over: the side it left shows until it is edge-on halfway, then the side it arrives with.
  const first = place(start, from);
  const second = place(end, to);
  if (!first || !second) {
    land();
    return;
  }
  second.style.visibility = "hidden";
  fade(second);
  // A lost card is face up before it has gone far, and rests there: what it was is what there is to see.
  const half = m.lost ? LOST_TURN / 2 : 0.5;
  const edge = m.lost ? 0.05 : 0.5;
  const since = (part: number) => (part - half) / (1 - half);
  const arrive: Keyframe[] = m.lost
    ? [
        { transform: pose(to, edge, -90), easing: "ease-out" },
        { transform: pose(to, 0.1, 0), offset: since(LOST_TURN), easing: "linear" },
        { transform: pose(to, 0.13, 0), offset: since(LOST_REST), easing: "ease-in-out" },
        { transform: pose(to, 1, 0) },
      ]
    : [{ transform: pose(to, edge, -90), easing: "ease-out" }, { transform: pose(to, 1, 0) }];
  animate(first, [{ transform: pose(from, 0, 0) }, { transform: pose(from, edge, 90) }], {
    duration: scaled(ms * half),
    easing: "ease-in",
  }).finished.then(
    () => {
      drop(first);
      second.style.visibility = "visible";
      animate(second, arrive, { duration: scaled(ms * (1 - half)) }).finished.then(
        () => {
          drop(second);
          land();
        },
        () => drop(second),
      );
    },
    () => drop(first),
  );
}

/** A piece carried to where it is now, lifted above what it passes. */
function playCarry(m: Extract<Motion, { kind: "carry" }>, p: Played): void {
  const was = firstOf(p.before.seen, m.piece);
  const is = firstOf(p.after, m.piece);
  const look = was?.look;
  /** It stands where it is now: on a token it shares, one more of those there. */
  const land = () => (is && p.awaiting.has(is.el) ? arrived(p, is) : is && show(is.el));
  if (!was || !is || !look || was.box.world !== is.box.world) {
    if (is && p.awaiting.has(is.el)) arrived(p, is);
    return;
  }
  if (!p.awaiting.has(is.el)) hide(is.el);
  const copy = place(look, was.box);
  if (!copy) {
    land();
    return;
  }
  // One of a stack goes alone.
  setCount(copy, 1);
  copy.classList.add("r-carried");
  const { dx, dy } = shift(was.box, is.box);
  animate(
    copy,
    [
      { transform: "none" },
      { transform: `translate(${dx * 0.15}px, ${dy * 0.15}px) scale(${LIFT})`, offset: 0.2 },
      { transform: `translate(${dx * 0.85}px, ${dy * 0.85}px) scale(${LIFT})`, offset: 0.8 },
      { transform: `translate(${dx}px, ${dy}px)` },
    ],
    { duration: scaled(MOTION_MS.carry), easing: "ease-in-out", fill: "forwards" },
  ).finished.then(
    () => {
      land();
      // Into a room still face down: it stands there, where it landed, until the room shows.
      if (hiddenWithin(is.el)) p.resting.set(m.piece, copy);
      else drop(copy);
    },
    () => drop(copy),
  );
}

/** A room turning over: its back turns away, then its face turns in, while the pieces in it stand. */
function playTurn(m: Extract<Motion, { kind: "turn" }>, p: Played): void {
  const is = firstOf(p.after, m.room);
  if (!is) return;
  const back = takeHeld(p, m.room);
  // The back turns away quicker than the face turns in: the face is what to read.
  const away = MOTION_MS.turn * 0.4;
  const into = MOTION_MS.turn - away;
  // The pieces stand while the card turns under them.
  const standing: { el: HTMLElement; copy: HTMLElement }[] = [];
  for (const piece of is.el.querySelectorAll<HTMLElement>("[data-motion^='piece:']")) {
    const box = boxOf(piece);
    if (!box || piece.style.visibility === "hidden") continue;
    // A piece carried in stands where it landed; any other is copied where it is.
    const names = (piece.dataset.motion ?? "").split(" ");
    const name = names.find((n) => p.resting.has(n)) ?? "";
    const copy = p.resting.get(name) ?? place(copyOf(piece), box);
    p.resting.delete(name);
    if (!copy) continue;
    hide(piece);
    standing.push({ el: piece, copy });
  }
  const done = () => {
    for (const { el, copy } of standing) {
      drop(copy);
      show(el);
    }
  };
  hide(is.el);
  const turnIn = () => {
    show(is.el);
    animate(
      is.el,
      [
        { transform: "perspective(900px) rotateY(-90deg)" },
        { transform: "perspective(900px) rotateY(8deg)", offset: 0.7 },
        { transform: "perspective(900px) rotateY(0deg)" },
      ],
      { duration: scaled(into), easing: "ease-out" },
    ).finished.then(done, done);
  };
  if (!back) {
    turnIn();
    return;
  }
  animate(
    back,
    [
      { transform: "perspective(900px) rotateY(0deg)" },
      { transform: "perspective(900px) rotateY(90deg)" },
    ],
    { duration: scaled(away), easing: "ease-in" },
  ).finished.then(
    () => {
      drop(back);
      turnIn();
    },
    () => drop(back),
  );
}

/** A piece arriving where it is: it drops in and lands. */
function playEnter(m: Extract<Motion, { kind: "enter" }>, p: Played): void {
  const is = firstOf(p.after, m.piece);
  if (!is) return;
  // Onto a token it shares, it drops in alone, and is counted once it lands.
  const alone = p.awaiting.has(is.el) ? place(copyOf(is.el), is.box) : null;
  if (alone) setCount(alone, 1);
  const { finished } = animate(
    alone ?? is.el,
    [
      { transform: "translateY(-28px) scale(1.5)", opacity: 0 },
      { transform: "translateY(0) scale(0.92)", opacity: 1, offset: 0.7 },
      { transform: "none", opacity: 1 },
    ],
    { duration: scaled(MOTION_MS.enter), easing: "ease-out", composite: "add" },
  );
  if (!alone) return;
  finished.then(
    () => {
      drop(alone);
      arrived(p, is);
    },
    () => drop(alone),
  );
}

/** A piece going: it falls over and fades, or only fades. */
function playLeave(m: Extract<Motion, { kind: "leave" }>, p: Played): void {
  const copy = takeHeld(p, m.piece);
  if (!copy) return;
  // One of a stack goes alone.
  setCount(copy, 1);
  /** How far through it is down. */
  const lands = FALL_LANDS_MS / MOTION_MS.leave;
  animate(
    copy,
    m.fall
      ? [
          { transform: "none", opacity: 1, filter: "none", easing: "ease-out" },
          { transform: "translateY(2px) rotate(-12deg)", offset: lands * 0.4, easing: "ease-in" },
          // Down as the thud is heard, then lying there as it goes.
          { transform: "translateY(10px) rotate(84deg) scale(0.9)", offset: lands },
          { transform: "translateY(8px) rotate(75deg) scale(0.9)", offset: lands + 0.09 },
          {
            transform: "translateY(10px) rotate(80deg) scale(0.9)",
            opacity: 1,
            filter: "grayscale(1)",
            offset: lands + 0.18,
          },
          {
            transform: "translateY(10px) rotate(80deg) scale(0.9)",
            opacity: 0,
            filter: "grayscale(1)",
          },
        ]
      : [{ opacity: 1 }, { opacity: 0 }],
    { duration: scaled(MOTION_MS.leave), easing: m.fall ? "linear" : "ease-in" },
  ).finished.then(
    () => drop(copy),
    () => drop(copy),
  );
}

/** An enemy lunging at a rogue: up to them, then back; or up to them and staying, while the blow waits on a window. */
function playStrike(m: Extract<Motion, { kind: "strike" }>, p: Played): void {
  const enemy = firstOf(p.after, m.piece);
  const rogue = firstOf(p.after, m.target);
  if (!enemy || !rogue || enemy.box.world !== rogue.box.world) return;
  const { dx, dy } = shift(enemy.box, rogue.box);
  // It reaches the rogue's edge, not their middle.
  const reach = Math.max(0, 1 - enemy.box.w / Math.max(1, Math.hypot(dx, dy)));
  const at = `translate(${dx * reach}px, ${dy * reach}px) scale(1.15)`;
  if (m.held) {
    animate(enemy.el, [{ transform: "none" }, { transform: at }], {
      duration: scaled(MOTION_MS.strike),
      easing: "ease-in",
      fill: "forwards",
      composite: "add",
    });
    return;
  }
  animate(
    enemy.el,
    [
      { transform: "none", offset: 0 },
      { transform: "translate(0, -4px) scale(1.1)", offset: 0.25 },
      { transform: at, offset: 0.45 },
      { transform: "none", offset: 1 },
    ],
    // It reaches the rogue at the end of its beat, and goes back while the blow lands.
    { duration: scaled(MOTION_MS.strike / 0.45), easing: "ease-in-out", composite: "add" },
  );
}

/** A blow landing: the piece flinches and the amount rises off it. */
function playHit(m: Extract<Motion, { kind: "hit" }>, p: Played): void {
  const is = firstOf(p.after, m.piece);
  if (!is) return;
  animate(
    is.el,
    [
      { transform: "none", filter: "none" },
      {
        transform: "translateX(-5px) scale(0.92)",
        filter: "brightness(1.6) saturate(2)",
        offset: 0.15,
      },
      { transform: "translateX(4px)", offset: 0.35 },
      { transform: "translateX(-2px)", offset: 0.55 },
      { transform: "none", filter: "none" },
    ],
    { duration: scaled(MOTION_MS.hit), easing: "ease-out", composite: "add" },
  );
  const amount = document.createElement("span");
  amount.className = "r-hit-amount";
  amount.dataset.none = String(m.amount === 0);
  amount.textContent = m.amount === 0 ? "0" : `−${m.amount}`;
  const copy = place(amount, { ...is.box, h: is.box.h });
  if (!copy) return;
  copy.style.width = "auto";
  copy.style.height = "auto";
  animate(
    copy,
    [
      { transform: "translate(-10%, 0) scale(0.6)", opacity: 0 },
      { transform: "translate(-10%, -60%) scale(1.15)", opacity: 1, offset: 0.25 },
      { transform: "translate(-10%, -110%)", opacity: 1, offset: 0.75 },
      { transform: "translate(-10%, -150%)", opacity: 0 },
    ],
    { duration: scaled(MOTION_MS.hit * 2), easing: "ease-out" },
  ).finished.then(
    () => drop(copy),
    () => drop(copy),
  );
}

/** A deck shaken as it's shuffled. */
function playShuffle(m: Extract<Motion, { kind: "shuffle" }>, p: Played): void {
  const is = firstOf(p.after, m.pile);
  if (!is) return;
  animate(
    lookOf(is.el),
    [
      { transform: "none" },
      { transform: "translateX(-5px) rotate(-4deg)" },
      { transform: "translateX(5px) rotate(4deg)" },
      { transform: "translateX(-3px) rotate(-2deg)" },
      { transform: "none" },
    ],
    { duration: scaled(MOTION_MS.shuffle), easing: "ease-in-out", composite: "add" },
  );
}

/** A thing swelling as it changes, and settling. */
function pop(name: string, scale: number, ms: number): void {
  for (const el of partsOf(name)) {
    animate(el, [{ transform: `scale(${scale})` }, { transform: "none" }], {
      duration: scaled(ms),
      easing: "cubic-bezier(0.3, 1.5, 0.5, 1)",
    });
  }
}

/** What shows something in the "now" box as it is drawn this moment: a roll's parts come as it is told. */
function partsOf(name: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`.r-now [data-motion="${name}"]`)];
}

/** Tells a roll up to a moment, and moves what is new in it since the last. */
function tell(at: RollMoment): void {
  const was = useRollMoment.getState().at;
  flushSync(() => useRollMoment.setState({ at }));
  const grow = (part: number) => {
    for (const el of partsOf(anchor.rollPart(part))) {
      animate(el, [{ transform: "scaleX(0)" }, { transform: "none" }], {
        duration: scaled(280),
        easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
      });
    }
  };
  if (at.summed && !was?.summed) {
    pop(anchor.rollSum, 1.45, 320);
    grow(0);
  }
  if (at.added > (was?.added ?? 0)) {
    pop(anchor.rollTerm(at.added - 1), 1.75, 420);
    pop(anchor.rollTotal, 1.45, 320);
    grow(at.added);
  }
}

/** The dice thrown, then what they come to and each bonus going onto the total. */
function playDice({ bonuses }: Extract<Motion, { kind: "dice" }>): void {
  const [canvas] = partsOf(anchor.dice);
  if (canvas instanceof HTMLCanvasElement) throwDice(canvas);
  const times = rollTimes(bonuses);
  for (const at of [times.landed, times.summed, ...times.added]) {
    later(at, () => tell(rollAt(bonuses, at)));
  }
}

/** Draws the throw on its canvas, frame by frame, to its end. */
function throwDice(canvas: HTMLCanvasElement): void {
  const [a = 1, b = 1] = (canvas.dataset.dice ?? "").split(",").map(Number);
  const all = ROLL_MS.throw + ROLL_MS.second;
  // The browser's own animation keeps the time, at the game's speed; each frame draws where the dice are in it.
  const clock = animate(canvas, [], { duration: scaled(all) });
  let on = true;
  const frame = () => {
    if (!on) return;
    drawDice(canvas, [a, b], Number(clock.effect?.getComputedTiming().progress ?? 0) * all);
    requestAnimationFrame(frame);
  };
  const rest = () => {
    on = false;
    drawDice(canvas, [a, b], Number.POSITIVE_INFINITY);
  };
  clock.finished.then(rest, rest);
  frame();
}

/** How many bonuses the roll on screen has. */
const bonusesShown = () => document.querySelectorAll(".r-now [data-motion^='roll:term:']").length;

/** What a card adds going onto a roll already made: the total is as it was without it, then takes it. */
function playFill({ added }: Extract<Motion, { kind: "fill" }>): void {
  const all = bonusesShown();
  const told = { ...rolled(all), settled: false };
  flushSync(() => useRollMoment.setState({ at: { ...told, added: all - added } }));
  for (let i = 1; i <= added; i++) {
    later((MOTION_MS.fill / (added + 1)) * i, () => tell({ ...told, added: all - added + i }));
  }
}

/** A roll's outcome landing: stamped on, or dropped so the box shakes. */
function playOutcome(): void {
  flushSync(() => useRollMoment.setState({ at: null }));
  const [outcome] = partsOf(anchor.outcome);
  const box = document.querySelector<HTMLElement>(".r-now");
  if (!outcome || !box) return;
  const made = outcome.dataset.success === "true";
  animate(
    outcome,
    made
      ? [
          { opacity: 0, transform: "scale(2.1)" },
          { opacity: 1, transform: "none" },
        ]
      : [
          { opacity: 0, transform: "translateY(-26px) rotate(-7deg)" },
          { opacity: 1, transform: "rotate(3deg)", offset: 0.55 },
          { transform: "none" },
        ],
    { duration: scaled(MOTION_MS.outcome), easing: "cubic-bezier(0.3, 1.4, 0.5, 1)" },
  );
  if (made) return;
  animate(
    box,
    [0, -7, 5, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
    { duration: scaled(MOTION_MS.outcome), easing: "ease-out", composite: "add" },
  );
}

/** The "now" box coming on screen: out from behind its card, or up from the band. */
function openNow(el: HTMLElement): void {
  const beside = el.dataset.beside === "true";
  animate(
    el,
    beside
      ? [
          { transform: "translateX(-46px)", opacity: 0, clipPath: "inset(-9px 100% -9px -9px)" },
          { transform: "none", opacity: 1, clipPath: "inset(-9px)" },
        ]
      : [
          { transform: "translateY(18px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
    { duration: scaled(280), easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
  );
}

/** The encounter deck coming down from behind the round strip, or going back up: itself, so it stays behind the strip. */
function playDeck({ on }: Extract<Motion, { kind: "deck" }>): void {
  const el = document.querySelector<HTMLElement>(".r-encounter-deck");
  if (!el) return;
  const away = { transform: "translateY(-100vh)", visibility: "visible" };
  const here = { transform: "none", visibility: "visible" };
  animate(el, on ? [away, here] : [here, away], {
    duration: scaled(MOTION_MS.deck),
    easing: on ? "cubic-bezier(0.16, 0.9, 0.3, 1)" : "cubic-bezier(0.6, 0, 0.85, 0.3)",
  });
}

/** The encounter deck in the open, `from` how long after now and for how long, coming out from behind the card there and going back behind the next. */
function deckOut(from: number, ms: number): void {
  const el = document.querySelector<HTMLElement>(".r-encounter-deck");
  if (!el) return;
  const all = from + ms + DECK_MS.back;
  animate(
    el,
    [
      ...(from > 0 ? [{ easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" }] : []),
      { translate: "0 0", offset: from / all, easing: "linear" },
      { translate: "0 0", offset: (from + ms) / all, easing: "cubic-bezier(0.5, 0, 0.2, 1)" },
      {},
    ],
    { duration: scaled(all) },
  );
}

/** A room's locks changing: the marks swell and settle, or the padlock once none are left. */
function playLocks(m: Extract<Motion, { kind: "locks" }>, p: Played): void {
  const is = firstOf(p.after, m.locks);
  if (!is) return;
  animate(
    is.el.querySelector("[data-locks]") ?? is.el,
    [{ transform: "scale(1.5)" }, { transform: "none" }],
    { duration: scaled(MOTION_MS.locks), delay: scaled(LOCK_CLICK_MS), easing: "ease-out" },
  );
}

/** The parts of a tally that can change: each mark of a row, and a number. */
const TALLY_PARTS = "[data-on], [data-held], b";

/**
 * What was held being spent, or coming back, wherever it shows (the plate, the
 * rogue's frame, their token, an item's face): each mark that changed, and the
 * number, swells and settles in place, shrinking as it is spent and growing as
 * it comes back. It plays on the thing itself, so it goes along when a row slides.
 */
function playTally(m: Extract<Motion, { kind: "tally" }>, p: Played): void {
  const now = p.after.get(m.what) ?? [];
  (p.before.seen.get(m.what) ?? []).forEach(({ look }, i) => {
    const old = look?.querySelectorAll<HTMLElement>(TALLY_PARTS);
    now[i]?.el.querySelectorAll<HTMLElement>(TALLY_PARTS).forEach((part, k) => {
      const was = old?.[k];
      const same = was?.dataset.on === part.dataset.on && was?.dataset.held === part.dataset.held;
      if (same && part.tagName !== "B") return;
      animate(part, [{ transform: `scale(${m.spent ? 1.7 : 0.3})` }, { transform: "none" }], {
        duration: scaled(MOTION_MS.tally),
        easing: "ease-in-out",
      });
    });
  });
}

/** The arrow's head at the light's leading edge, in pixels: as far as a phase's own reaches. */
const HEAD = 7;

/** The part of the phases' track that is lit, from `left` to `right` and the arrow's head after it. */
function lit(left: number, right: number): string {
  const l = `${left}px`;
  const r = `${right}px`;
  return `polygon(${l} 0, ${r} 0, ${right + HEAD}px 50%, ${r} 100%, ${l} 100%)`;
}

/**
 * The round going to its next phase: the light that marks the phase happening
 * now glides over to the next, in one piece. A new round begins at the left
 * again, so the light goes off the right end of the track as it comes in at the
 * left. What is lit is a copy of the track with every phase
 * lit, seen only where the light is, so words turn dark as it reaches them.
 */
function playPhase(m: Extract<Motion, { kind: "phase" }>, p: Played): void {
  const track = firstOf(p.after, anchor.phases);
  const from = firstOf(p.before.seen, anchor.phase(m.from));
  const to = firstOf(p.after, anchor.phase(m.to));
  if (!track || !from || !to) return;
  const { box, el } = track;
  const copies: HTMLElement[] = [];
  /** The track with some of its phases' looks changed. */
  const drawn = (look: (phase: HTMLElement) => string | undefined) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.setAttribute("aria-hidden", "true");
    for (const part of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
      if (part.dataset.phase !== undefined) part.dataset.step = look(part) ?? part.dataset.step;
      for (const attr of ["data-motion", "data-details", "id"]) part.removeAttribute(attr);
    }
    // Outside the strip it would take the layer's own text size, and its border would add to its width.
    const { fontSize, lineHeight } = getComputedStyle(el);
    Object.assign(copy.style, { fontSize, lineHeight, boxSizing: "border-box" });
    copies.push(copy);
    return place(copy, box);
  };
  const under = drawn((phase) => (phase.dataset.phase === m.to ? "next" : undefined));
  if (!under) return;
  hide(el);
  const span = (at: Box) => ({ left: at.x - box.x, right: at.x - box.x + at.w });
  const was = span(from.box);
  const is = span(to.box);
  /** A light gliding from one place on the track to another. */
  const glide = (start: { left: number; right: number }, end: { left: number; right: number }) => {
    const light = drawn(() => "now");
    if (!light) return null;
    return animate(
      light,
      [{ clipPath: lit(start.left, start.right) }, { clipPath: lit(end.left, end.right) }],
      { duration: scaled(MOTION_MS.phase), easing: "ease-in-out", fill: "both" },
    );
  };
  let last: Animation | null;
  if (m.wraps) {
    const off = box.w + HEAD;
    glide(was, { left: off, right: off + was.right - was.left });
    last = glide({ left: is.left - is.right - HEAD, right: -HEAD }, is);
  } else {
    last = glide(was, is);
  }
  const done = () => {
    for (const copy of copies) drop(copy);
    show(el);
  };
  last?.finished.then(done, () => {});
}

function playMotion(m: Motion, p: Played): void {
  switch (m.kind) {
    case "phase":
      playPhase(m, p);
      return;
    case "tally":
      playTally(m, p);
      return;
    case "card":
      playCard(m, p);
      return;
    case "carry":
      playCarry(m, p);
      return;
    case "turn":
      playTurn(m, p);
      return;
    case "enter":
      playEnter(m, p);
      return;
    case "leave":
      playLeave(m, p);
      return;
    case "strike":
      playStrike(m, p);
      return;
    case "hit":
      playHit(m, p);
      return;
    case "shuffle":
      playShuffle(m, p);
      return;
    case "locks":
      playLocks(m, p);
      return;
    case "dice":
      playDice(m);
      return;
    case "fill":
      playFill(m);
      return;
    case "outcome":
      playOutcome();
      return;
    case "deck":
      playDeck(m);
      return;
  }
}

/** The anchors a plan moves itself, which nothing else should slide. */
function moved(plan: Plan): Set<string> {
  const names = new Set<string>();
  for (const beat of plan.beats) {
    for (const m of beat.motions) {
      if (m.kind === "card") names.add(`card:${m.card}`);
      if (m.kind === "carry" || m.kind === "enter" || m.kind === "leave") names.add(m.piece);
    }
  }
  return names;
}

/** What slides when it stays but moves: cards in a row, tokens in a room. */
const SLIDES = ["card:", "piece:"];

/** The piles in the band, which are the rogue on screen's. */
const PILES = ["deck:", "discard:"];

/** The room an element is in, by its anchor; undefined for anything not in one. */
function roomOf(el: HTMLElement | undefined): string | undefined {
  return el?.closest<HTMLElement>("[data-motion^='room:']")?.dataset.motion;
}

/** What stayed but moved, slides from where it was to where it is: cards making room in a row, tokens in a room, which close up only once a token that went is gone. */
function slideTheRest(plan: Plan, p: Played): void {
  const skip = moved(plan);
  /** When the last piece to go from each room is gone. */
  const gone = new Map<string | undefined, number>();
  for (const beat of plan.beats) {
    for (const m of beat.motions) {
      if (m.kind !== "leave") continue;
      const room = firstOf(p.before.seen, m.piece)?.room;
      gone.set(room, Math.max(gone.get(room) ?? 0, beat.at + beat.ms));
    }
  }
  /** What has slid already: a token several enemies share slides once, from where one of them was. */
  const slid = new Set<HTMLElement>();
  for (const [name, now] of p.after) {
    if (skip.has(name) || !SLIDES.some((kind) => name.startsWith(kind))) continue;
    const then = p.before.seen.get(name) ?? [];
    // Each place it shows in, paired with where it showed before, in the page's order.
    now.forEach((is, i) => {
      const was = then[i];
      if (!was || was.box.world !== is.box.world || slid.has(is.el)) return;
      slid.add(is.el);
      const dx = was.box.x - is.box.x;
      const dy = was.box.y - is.box.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const others = p.awaiting.get(is.el)?.others;
      for (const el of others ? [is.el, others] : [is.el]) {
        animate(
          el,
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0, 0)" }],
          {
            duration: scaled(name.startsWith("piece:") ? MOTION_MS.enter : MOTION_MS.card),
            delay: scaled(name.startsWith("piece:") ? (gone.get(roomOf(is.el)) ?? 0) : 0),
            easing: EASE,
            // Until its turn comes it stays where it was.
            fill: "backwards",
            composite: "add",
          },
        );
      }
    });
  }
}

/** When the room a held part of it is in has turned over, for one a plan turns: until then its back shows how the part was. 0 for anything else. */
function turned(plan: Plan, el: HTMLElement | undefined): number {
  if (!el?.dataset.motion?.startsWith("locks:")) return 0;
  const room = roomOf(el);
  const beat = plan.beats.find((b) => b.motions.some((m) => m.kind === "turn" && m.room === room));
  return beat ? beat.at + beat.ms : 0;
}

/** The card beside the "now" box, by its anchor. */
function nowCard(seen: Seens): string | undefined {
  return firstOf(seen, anchor.nowCard)?.names.find((name) => name !== anchor.nowCard);
}

/** A copy of something gone from the screen, fading as it sinks. */
function sink(copy: HTMLElement): void {
  const done = () => drop(copy);
  animate(copy, [{}, { opacity: 0, transform: "translateY(10px)" }], {
    duration: scaled(180),
    easing: "ease-in",
    fill: "forwards",
  }).finished.then(done, done);
}

/** Which of the "now" box and its card are going: the box also when a new card comes, which is seen before it. A card that is carried somewhere isn't. */
function nowLeaving(plan: Plan, p: Played): Set<string> {
  const [was, is] = [nowCard(p.before.seen), nowCard(p.after)];
  // Not to a pile that isn't on screen, though: there is nowhere to see it go.
  const carried = plan.beats.some((beat) =>
    beat.motions.some(
      (m) =>
        m.kind === "card" &&
        anchor.card(m.card) === was &&
        (m.to === null || p.after.has(m.to) || p.after.has(was)),
    ),
  );
  const box = !p.after.has(anchor.now) || (is !== undefined && is !== was);
  return new Set([
    ...(box && p.before.seen.has(anchor.now) ? [anchor.now] : []),
    ...(was !== undefined && was !== is && !carried ? [anchor.nowCard] : []),
  ]);
}

/**
 * The card first: a card new beside the "now" box is seen by itself for a
 * moment, once it is there, before the box says anything. With no new card the
 * box comes as soon as what it waits for has been seen.
 */
function cardFirst(plan: Plan, p: Played): void {
  const box = firstOf(p.after, anchor.now);
  if (!box) return;
  /** When a hold lets go of something. */
  const released = (name: string) =>
    Math.max(
      0,
      ...plan.holds.flatMap((h) => {
        const beat = plan.beats[h.beat];
        if (h.anchor !== name || !beat) return [];
        return [beat.at + (h.at === "end" ? beat.ms : (h.after ?? 0))];
      }),
    );
  const card = nowCard(p.after);
  const isNew = card !== undefined && card !== nowCard(p.before.seen);
  let at = released(anchor.now);
  if (isNew) {
    let there = released(anchor.nowCard);
    // The game brings an encounter, an enemy that attacks and what a step is about; the rest the player reached for.
    const { step, state } = useGame.getState();
    let brought = step !== null || state.pending?.kind === "window";
    for (const beat of plan.beats) {
      for (const m of beat.motions) {
        if (m.kind !== "card" || anchor.card(m.card) !== card) continue;
        there = Math.max(there, beat.at + (m.after ?? 0) + motionMs(m));
        brought = m.from === anchor.encounterDeck;
      }
    }
    at = Math.max(at, there + (brought ? CARD_FIRST_MS.brought : CARD_FIRST_MS.chosen));
  } else if (p.before.seen.has(anchor.now) && at === 0) return;
  if (at === 0) {
    openNow(box.el);
    return;
  }
  hide(box.el);
  later(at, () => {
    show(box.el);
    openNow(box.el);
  });
}

/** Plays a transition over the screen just drawn. */
function play(transition: Transition): void {
  const was = before;
  before = null;
  if (!was || was.n !== transition.n) return;
  const { plan } = transition;
  const p: Played = {
    before: was,
    after: scan(),
    held: new Map(),
    resting: new Map(),
    awaiting: new Map(),
  };
  // An enemy on its way to a token it shares with others leaves them in sight.
  for (const m of plan.beats.flatMap((beat) => beat.motions)) {
    const is = m.kind === "carry" || m.kind === "enter" ? firstOf(p.after, m.piece) : undefined;
    if (is && is.names.length > 1) awaitPiece(p, is);
  }
  // What a beat hasn't reached keeps its old look; what wasn't there stays out of sight.
  const starts = plan.beats.map((beat) => beat.at);
  const leaving = nowLeaving(plan, p);
  const releases: { ms: number; release: () => void }[] = [];
  for (const hold of plan.holds) {
    // Wherever it shows: Lydia's gear on her frame and on her side of the table alike.
    const now = nowOrRest(p, hold.anchor).filter((is) => !p.awaiting.has(is.el));
    // A pile of a rogue no longer on screen has the next one's in its place.
    const handedOver = PILES.some((kind) => hold.anchor.startsWith(kind)) && now.length === 0;
    const old = hold.blank || handedOver ? [] : (was.seen.get(hold.anchor) ?? []);
    const copies = old.flatMap((at, i) => {
      const copy = at.look ? place(at.look, at.box) : null;
      if (!copy) return [];
      // An enemy that parts from those it shared a token with is held alone: they have theirs already.
      if (hold.anchor.startsWith("piece:enemy:") && p.after.has(hold.anchor)) {
        setCount(copy, now[i]?.names.length ?? 1);
      }
      const to = now[i]?.box;
      const shown = turned(plan, now[i]?.el);
      if (shown > 0) {
        // The copy of the room's back has it until the room has turned; then it is the face's.
        copy.style.visibility = "hidden";
        later(shown, () => {
          copy.style.visibility = "visible";
        });
      }
      if (to && to.world === at.box.world) {
        // It goes with what holds it, as that slides.
        // A room's locks end at its right edge, however many they are.
        const wider = hold.anchor.startsWith("locks:") ? to.w - at.box.w : 0;
        const dx = to.x + wider - at.box.x;
        const dy = to.y - at.box.y;
        if (dx !== 0 || dy !== 0) {
          animate(copy, [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px)` }], {
            duration: scaled(MOTION_MS.card),
            easing: EASE,
            fill: "forwards",
          });
        }
      }
      return [copy];
    });
    if (copies.length > 0) p.held.set(hold.anchor, copies);
    for (const is of now) hide(is.el);
    const ms =
      (starts[hold.beat] ?? 0) +
      (hold.at === "end" ? (plan.beats[hold.beat]?.ms ?? 0) : 0) +
      (hold.after ?? 0);
    releases.push({
      ms,
      release: () => {
        // Where it shows now may have moved meanwhile (a partner's pointer lifting their pile): it slides there from its copy.
        const ours = p.held.get(hold.anchor) === copies;
        now.forEach((is, i) => {
          const copy = ours ? copies[i] : undefined;
          const from = copy ? boxOf(copy) : null;
          const to = boxOf(is.el);
          show(is.el);
          if (!from || !to || from.world !== to.world) return;
          const dx = from.x - to.x;
          const dy = from.y - to.y;
          if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
          animate(is.el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
            duration: scaled(MOTION_MS.card / 2),
            easing: EASE,
            composite: "add",
          });
        });
        // A motion may have taken the copies for itself (a room turning, a piece leaving).
        if (ours) {
          p.held.delete(hold.anchor);
          for (const copy of copies) (leaving.has(hold.anchor) ? sink : drop)(copy);
        }
      },
    });
  }
  slideTheRest(plan, p);
  for (const name of leaving) {
    const old = p.held.has(name) ? undefined : firstOf(was.seen, name);
    const copy = old?.look && place(old.look, old.box);
    if (copy) sink(copy);
  }
  cardFirst(plan, p);
  const roll = plan.beats.flatMap((b) => b.motions).find((m) => m.kind === "dice");
  if (roll?.kind === "dice") {
    // The dice are in the hand until they are thrown.
    const thrown = plan.beats.find((b) => b.motions.includes(roll))?.at === 0;
    useRollMoment.setState({ at: rollAt(roll.bonuses, thrown ? 0 : -1) });
  }
  if (plan.settled) {
    playSettled(plan.settled, (id) => firstOf(was.seen, anchor.objective(id))?.look ?? null);
  }
  const pulls = (m: Motion) => m.kind === "card" && m.from === anchor.encounterDeck;
  // The deck comes on in the open, and is there without a break until the first card has been pulled from it.
  const arrives = plan.beats.findIndex((b) => b.motions.some((m) => m.kind === "deck" && m.on));
  const first = arrives < 0 ? undefined : plan.beats.flatMap((b) => b.motions).find(pulls);
  if (arrives >= 0) {
    const from = starts[arrives] ?? 0;
    const pull = first ? plan.beats.findIndex((b) => b.motions.includes(first)) : arrives;
    const until = (starts[pull] ?? 0) + (first ? motionMs(first) : MOTION_MS.deck);
    later(from, () => deckOut(0, until - from));
  }
  plan.beats.forEach((beat, i) => {
    for (const m of beat.motions) {
      const at = (starts[i] ?? 0) + (m.kind === "card" ? (m.after ?? 0) : 0);
      // A card yet to come from its deck isn't where it is going until it gets there.
      const name = m.kind === "card" ? `card:${m.card}` : null;
      const coming = at > 0 && name && !was.seen.has(name) ? firstOf(p.after, name)?.el : null;
      if (coming) hide(coming);
      if (m.kind === "card" && pulls(m) && m !== first) {
        later(starts[i] ?? 0, () => deckOut(m.after ?? 0, motionMs(m)));
      }
      later(at, () => {
        if (coming) show(coming);
        playMotion(m, p);
      });
    }
  });
  // After the beats starting at the same moment, which may take a held copy for themselves.
  for (const { ms, release } of releases) later(ms, release);
  // A piece left standing in a room that never turned shows as itself once all is done.
  later(planMs(plan), () => {
    for (const copy of p.resting.values()) drop(copy);
    p.resting.clear();
  });
}

/** Plays what is heard with a transition: each sound as what it belongs to is seen, and the game's end with its panel. */
function playSounds({ sounds }: Transition): void {
  for (const { sound, at, pitch } of sounds.cues) later(at, () => playSound(sound, pitch));
  const { ending } = sounds;
  if (ending) afterSettled(() => playSound(ending));
}

// Just before the screen changes, while it still shows what it showed: settle
// what is playing, and note where everything is.
useGame.subscribe((s, prev) => {
  if (s.transition === prev.transition) return;
  settle();
  before = null;
  const t = s.transition;
  // The screen cuts to a game undone or rebuilt: an objective settled in the last may be open in it.
  if (!t) clearSettled();
  if (!t || typeof document === "undefined") return;
  const seen = scan();
  for (const name of looksNeeded(t.plan)) {
    for (const at of seen.get(name) ?? []) {
      at.look = name.startsWith("card:") ? cardCopy(at.el) : copyOf(at.el);
    }
  }
  before = { n: t.n, seen };
});
onSettleMotion(settle);

/**
 * Mounted once, after the map and the HUD: plays each transition once the
 * screen shows its new state. It draws, out of sight, the face of each card the
 * plan moves, since one that comes from a deck or lies in a pile is shown
 * nowhere to copy it from (`faceIn`), and the card of each objective it settles.
 */
export function MotionLayer() {
  const transition = useGame((s) => s.transition);
  const state = useGame((s) => s.state);
  const { cards } = state;
  useLayoutEffect(() => {
    if (!transition) return;
    play(transition);
    playSounds(transition);
  }, [transition]);
  useLayoutEffect(() => clearSettled, []);
  const settled = transition?.plan.settled ?? [];
  const objectives = settled.length > 0 ? objectivesData(state).all : [];
  const moving = new Set(
    transition?.plan.beats.flatMap((b) =>
      b.motions.flatMap((m) => (m.kind === "card" ? [m.card] : [])),
    ),
  );
  return (
    <>
      <div className="r-motion-faces" aria-hidden="true">
        {[...moving].map((uid) => {
          const defId = cards[uid]?.defId;
          return (
            defId && (
              <span key={uid} data-face={uid}>
                <CardFace defId={defId} size="mini" />
                <CardFace defId={defId} size="full" />
              </span>
            )
          );
        })}
        {objectives
          .filter((o) => settled.some((s) => s.objective === o.id))
          .map((o) => (
            <span key={o.id} data-settled={o.id}>
              <SettledCard objective={o} />
            </span>
          ))}
      </div>
      <div className="r-settled" aria-hidden="true" />
    </>
  );
}
