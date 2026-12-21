/**
 * Motion that shows where things go: a copy of something on screen flies from
 * where it was to where it went. Short (about 200ms) so it never slows play,
 * and never needed to follow the game: the screen is already in its new state
 * underneath, and the copy only travels over it. Part of the game, so it runs
 * whatever the system's reduce-motion setting. Every duration here is as
 * designed, and is played at the player's animation speed (`scaled`).
 */
import { scaled } from "../ui/settings.ts";

export const FLY_MS = 220;

/**
 * A place a flying copy can land, found by selector once the change has rendered.
 * `replace` hides the element there until the copy arrives, so the copy becomes it;
 * `fade` fades the copy out as it lands, for a place that's only a destination (a
 * panel, a list).
 */
export interface Landing {
  selector: string;
  replace?: boolean;
  fade?: boolean;
}

function app(): Element | null {
  return document.querySelector(".r-app");
}

/** A fixed-position copy of an element, over everything, where the element is now. */
function copyOf(el: Element): { copy: HTMLElement; from: DOMRect } | null {
  const root = app();
  if (!root) return null;
  const from = el.getBoundingClientRect();
  if (from.width === 0) return null;
  const copy = el.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("r-flying");
  Object.assign(copy.style, {
    position: "fixed",
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    margin: "0",
    transform: "none",
    translate: "none",
  });
  root.appendChild(copy);
  return { copy, from };
}

/**
 * Copies `el` now, and once the change it starts has rendered, flies the copy to
 * the first of the landings that is on screen. Call it just before sending the
 * command that moves the thing.
 */
export function flyFrom(el: Element | null | undefined, landings: Landing[]): void {
  if (!el) return;
  const made = copyOf(el);
  if (!made) return;
  const { copy, from } = made;
  // Two frames: one for React to render the change, one for layout to settle.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const found = landings
        .map((l) => ({ landing: l, target: document.querySelector<HTMLElement>(l.selector) }))
        .find(({ target }) => target && target.getBoundingClientRect().width > 0);
      const target = found?.target;
      const landing = found?.landing;
      if (!target || !landing) {
        // Nowhere to land: rise a little and fade, so the card still reads as played.
        copy
          .animate(
            [
              { transform: "none", opacity: 1 },
              { transform: "translateY(-40px) scale(1.05)", opacity: 0 },
            ],
            { duration: scaled(FLY_MS), easing: "ease-out" },
          )
          .finished.then(
            () => copy.remove(),
            () => copy.remove(),
          );
        return;
      }
      const to = target.getBoundingClientRect();
      // Shrinks into a smaller place, never grows: a card landing on the panel stays card-sized.
      const scale = Math.min(1, to.width / from.width, to.height / from.height);
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      if (landing.replace) target.style.visibility = "hidden";
      const land = () => {
        if (landing.replace) target.style.visibility = "";
        copy.remove();
      };
      copy
        .animate(
          [
            { transform: "none", opacity: 1 },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${scale})`,
              opacity: landing.fade ? 0 : 1,
            },
          ],
          { duration: scaled(FLY_MS), easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" },
        )
        .finished.then(land, land);
    }),
  );
}

/** Flies a copy of a dragged card back to where it was picked up from: it can't go where it was dropped. */
export function snapBack(el: Element | null | undefined, from: { x: number; y: number }): void {
  if (!el) return;
  const made = copyOf(el);
  if (!made) return;
  const { copy, from: at } = made;
  const dx = from.x - (at.left + at.width / 2);
  const dy = from.y - (at.top + at.height / 2);
  copy
    .animate([{ transform: "rotate(-3deg)" }, { transform: `translate(${dx}px, ${dy}px)` }], {
      duration: scaled(160),
      easing: "ease-out",
    })
    .finished.then(
      () => copy.remove(),
      () => copy.remove(),
    );
}

const MOVE_MS = 380;

/**
 * Shows something arriving at `target` from somewhere else on screen: a copy
 * of `look` (the target itself, unless something else should be seen
 * travelling, such as a card's back) starts at `from` and travels to where the
 * target is, which stays out of sight until the copy lands. The screen is
 * already in its new state; the copy only travels over it.
 */
export function arriveFrom(
  target: HTMLElement | null | undefined,
  from: DOMRect,
  look: Element | null = target ?? null,
): void {
  const root = app();
  if (!target || !look || !root || from.width === 0) return;
  const to = target.getBoundingClientRect();
  if (to.width === 0) return;
  const copy = look.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("r-flying");
  Object.assign(copy.style, {
    position: "fixed",
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    margin: "0",
    transform: "none",
    translate: "none",
  });
  root.appendChild(copy);
  target.style.visibility = "hidden";
  let landed = false;
  const land = () => {
    if (landed) return;
    landed = true;
    target.style.visibility = "";
    copy.remove();
  };
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const scale = to.width / from.width;
  copy
    .animate(
      [{ transform: "none" }, { transform: `translate(${dx}px, ${dy}px) scale(${scale})` }],
      { duration: scaled(MOVE_MS), easing: "cubic-bezier(0.3, 0.7, 0.4, 1)" },
    )
    .finished.then(land, land);
  // A page that isn't being painted may never finish the animation: the target still appears.
  setTimeout(land, scaled(MOVE_MS + 200));
}

/** A pile being shuffled: it shakes from side to side, once whatever is flying to it (`after` of them, in milliseconds) has landed. */
export function riffle(pile: Element | null | undefined, after = 0): void {
  pile?.animate(
    [
      { transform: "none" },
      { transform: "translateX(-5px) rotate(-4deg)" },
      { transform: "translateX(5px) rotate(4deg)" },
      { transform: "translateX(-3px) rotate(-2deg)" },
      { transform: "none" },
    ],
    { duration: scaled(420), delay: scaled(after), easing: "ease-in-out" },
  );
}
