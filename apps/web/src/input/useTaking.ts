/**
 * Picking things up with the pointer. Anything that can be picked up says what
 * it is with `data-take` (`takeKey`): a card, a basic action, the acting
 * rogue's piece, the deck. Pressed and moved, it is dragged; pressed and let
 * go, it is pressed (`view/cardActions.ts`). While something is held up, a
 * press on a place it can go does it. One listener does all of it, on the
 * window and before anything on the page: a press that picks something up
 * isn't also the start of moving the map.
 */
import { useEffect } from "react";
import { anchor } from "../game/motions.ts";
import { scaled } from "../game/speed.ts";
import { useGame } from "../game/store.ts";
import {
  canTake,
  commit,
  type Place,
  putDown,
  type Source,
  type Taken,
  type Target,
  take,
} from "../ui/acting.ts";
import { useUi } from "../ui/store.ts";
import { press as pressThing } from "../view/cardActions.ts";
import { takeKey } from "../view/takeKey.ts";

/** How far a press moves before it's a drag. */
const DRAG_PX = 8;
/** How far around an enemy's token still counts as on it: it is the smallest thing aimed at. */
const ENEMY_PAD = 14;
/** How long a dragged thing takes to spring back to where it was picked up. */
const BACK_MS = 300;

/** Where the pointer is, for what is drawn at it: read every frame, so moving it renders nothing. */
export const pointerAt = { x: 0, y: 0 };

/** What on screen a place is. */
function elementOf(place: Place): Element | null {
  const find = (selector: string) => document.querySelector(selector);
  switch (place.at) {
    case "enemy":
      return find(`.r-piece[data-motion~="${anchor.enemy(place.enemy)}"]`);
    case "cell":
      return find(`.r-room[data-motion="${anchor.room(place.cell)}"]`);
    case "table":
      return find(".r-inplay");
    case "discard":
      return find('.r-pile[data-pile="discard"]');
    case "hand":
      return find(".r-hand");
    case "now":
      return find(".r-now");
    case "map":
      return find(".r-map");
  }
}

/** The smallest thing first, where several are under the pointer. */
const NEAREST: Place["at"][] = ["enemy", "discard", "table", "hand", "cell", "now", "map"];
/** The part of the screen each place is in: a place counts only while the pointer is on that part itself, not on something lying over it. */
const PART: Record<Place["at"], ".r-map" | ".r-band" | ".r-now"> = {
  enemy: ".r-map",
  cell: ".r-map",
  map: ".r-map",
  table: ".r-band",
  discard: ".r-band",
  hand: ".r-band",
  now: ".r-now",
};

/** The target under a point on screen, if one is. */
function targetAt({ targets, how }: Taken, x: number, y: number): Target | null {
  const under = document.elementFromPoint(x, y);
  if (!under) return null;
  // A click on a button in the box or over the map is that button's; a room is a button too, but is a place itself.
  const onButton = how === "click" && under.closest("button:not(.r-room)") !== null;
  const onRoomAction =
    how === "click" && under.closest('.r-room-action[data-ready="true"]') !== null;
  const sorted = targets.toSorted(
    (a, b) => NEAREST.indexOf(a.place.at) - NEAREST.indexOf(b.place.at),
  );
  for (const t of sorted) {
    const { at } = t.place;
    const part = PART[at];
    if (!under.closest(part) || (onButton && part !== ".r-band")) continue;
    if (at === "now") return t;
    if (at === "map") {
      if (!onRoomAction) return t;
      continue;
    }
    const r = elementOf(t.place)?.getBoundingClientRect();
    const pad = at === "enemy" ? ENEMY_PAD : 0;
    if (r && x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad)
      return t;
  }
  return null;
}

/** What was dragged and let go over nothing springs back to where it was. */
function springBack(source: Source): void {
  const el = document.querySelector<HTMLElement>(
    `[data-take="${CSS.escape(takeKey.key(source))}"]`,
  );
  const from = document.querySelector(".r-ghost > :first-child")?.getBoundingClientRect();
  const shown = el?.querySelector<HTMLElement>(":scope > .r-face") ?? el;
  const to = el?.getBoundingClientRect();
  if (!shown || !from || !to) return;
  shown.animate(
    [
      {
        transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.bottom - to.bottom}px)`,
        zIndex: 400,
      },
      { transform: "none", zIndex: 400 },
    ],
    { duration: scaled(BACK_MS), easing: "cubic-bezier(0.25, 1.25, 0.5, 1)" },
  );
}

/** A press of the button, until it is let go. */
interface Press {
  source: Source | null;
  target: Target | null;
  x: number;
  y: number;
  /** What was asked when it began. */
  asked: string;
  /** What it needs to stay picked up: what it is dragging, or what it is putting on its target. */
  held: Source | null;
}

const askedNow = () => JSON.stringify(useGame.getState().state.pending);

/** Whether a press still means what it did: what it holds is still held, or, holding nothing, the game still asks the same. */
function stands({ held, asked }: Press): boolean {
  return held ? useUi.getState().taken?.source === held : askedNow() === asked;
}

export function useTaking(): void {
  useEffect(() => {
    let press: Press | null = null;
    /** The click that follows a press dealt with here says nothing more. */
    let swallow = false;
    /** The place pressed and let go on: its click does it, once the map has heard the press end. Done any sooner, what was pressed can be gone from the page before then, and the map goes on being dragged. */
    let chosen: Target | null = null;
    const stop = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
    };
    const over = (taken: Taken, x: number, y: number) => {
      const at = targetAt(taken, x, y)?.key ?? null;
      if (at !== taken.over) useUi.getState().setTaken({ ...taken, over: at });
    };

    /** A press that no longer stands does nothing more, its click included, until the button is pressed again. */
    const dropStale = () => {
      if (!press || stands(press)) return;
      press = null;
      swallow = true;
    };

    const down = (e: PointerEvent) => {
      swallow = false;
      chosen = null;
      const { taken, ending, setDevice } = useUi.getState();
      if (e.button === 2 && taken) {
        press = null;
        putDown();
        stop(e);
        return;
      }
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      pointerAt.x = e.clientX;
      pointerAt.y = e.clientY;
      if (ending && !e.target.closest(".r-plate-foot")) useUi.getState().setEnding(false);
      const at = taken && targetAt(taken, e.clientX, e.clientY);
      const found = takeKey.source(e.target);
      // A piece that can't be picked up now is part of its room, which may be an answer.
      const thing = found?.kind === "rogue" && !canTake(useGame.getState(), found) ? null : found;
      // In the band a press is on the thing itself; on the map, on the place around it.
      const target = at && !(thing && PART[at.place.at] === ".r-band") ? at : null;
      const source = target ? null : thing;
      if (!source && !target) return;
      setDevice(e.pointerType === "touch" ? "touch" : "mouse");
      const held = target ? (taken?.source ?? null) : null;
      press = { source, target, x: e.clientX, y: e.clientY, asked: askedNow(), held };
      // A press on a place can still turn out to be the map being dragged.
      if (source) {
        swallow = true;
        stop(e);
      }
    };

    const move = (e: PointerEvent) => {
      pointerAt.x = e.clientX;
      pointerAt.y = e.clientY;
      dropStale();
      const { taken } = useUi.getState();
      if (taken?.how === "drag" && press) {
        over(taken, e.clientX, e.clientY);
        stop(e);
        return;
      }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_PX) {
        const { source } = press;
        if (!source) {
          press = null;
          return;
        }
        stop(e);
        if (canTake(useGame.getState(), source)) {
          take(source, "drag", "pointer");
          press.held = source;
          return;
        }
        // Only what has somewhere to go can be dragged: any other card does what a press on it does.
        press = null;
        if (source.kind === "card") pressThing(source, "pointer");
        return;
      }
      if (taken?.how === "click") over(taken, e.clientX, e.clientY);
    };

    const up = (e: PointerEvent) => {
      dropStale();
      if (!press) return;
      const { source, target } = press;
      press = null;
      if (target) {
        chosen = target;
        return;
      }
      stop(e);
      const { taken } = useUi.getState();
      if (taken?.how === "drag") {
        const at = targetAt(taken, e.clientX, e.clientY);
        // The dragged card is still on screen as the change is made: it goes from where it was let go.
        if (at) commit(at);
        else {
          springBack(taken.source);
          putDown();
        }
        return;
      }
      if (source) pressThing(source, "pointer");
    };

    const cancel = () => {
      press = null;
      if (useUi.getState().taken?.how === "drag") putDown();
    };
    const click = (e: MouseEvent) => {
      if (!swallow && !chosen) return;
      const target = chosen;
      swallow = false;
      chosen = null;
      stop(e);
      if (target) commit(target);
    };
    const menu = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".r-map, .r-band")) e.preventDefault();
    };

    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    window.addEventListener("click", click, true);
    window.addEventListener("contextmenu", menu, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("click", click, true);
      window.removeEventListener("contextmenu", menu, true);
    };
  }, []);
}
