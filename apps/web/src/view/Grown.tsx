/**
 * A card of the band grown into the full card, where it lies: the mini under
 * the pointer or the cursor is at once the card to read, standing on the same
 * edge, and its neighbours move aside just enough that every one still shows
 * its cost. Nothing on it moves, fades or changes size, since it is being read
 * from the moment it shows. What more there is to say (why it can't be used now, what its words
 * mean) stands beside it.
 *
 * `DetailsLayer` decides which card, and draws it with `GrownCard`; `makeRoom`
 * moves the others. Where the pointer counts as being on a card never changes
 * with any of this: that is the card's place in the row, not its face.
 */
import type { Keyword, Uid } from "@rogues/engine";
import { anchor } from "../game/motions.ts";
import { Again, type AgainData } from "./Again.tsx";
import { CardFace, type ItemMarks, type Refusal, RefusalNote } from "./Card.tsx";

/** The full card's size (`--r-card-full-w`, `--r-card-full-h`). */
const FULL = { width: 200, height: 280 };
/** How much of a card pushed aside still shows: its cost and an edge. */
const PEEK = 22;
/** How far the nearest neighbours keep from the full card. */
const CLEAR = 3;
const MARGIN = 6;

/** A card in the band that grows, if this is one. */
export function growsHere(el: Element): boolean {
  return el.matches(".r-band .r-row:not([data-slide='out']) .r-card[data-uid]");
}

/** The stretch of the band a card may use, grown or pushed aside: the hand's, or the cards in play's. */
function reach(card: Element): { left: number; right: number } {
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const acts = box(".r-row:not([data-slide='out']) .r-acts");
  if (card.closest(".r-hand"))
    return { left: acts?.right ?? 0, right: box(".r-plate")?.left ?? window.innerWidth };
  return { left: 0, right: acts?.left ?? window.innerWidth };
}

/** The cards of the group a card is in, in order, as they lie in the row: a card's place doesn't move when its face does. */
function groupOf(card: Element): { cards: HTMLElement[]; lefts: number[]; width: number } {
  const group = card.closest(".r-row-cards");
  const cards = [...(group?.querySelectorAll<HTMLElement>(":scope > .r-card") ?? [])];
  const boxes = cards.map((el) => el.getBoundingClientRect());
  return { cards, lefts: boxes.map((r) => r.left), width: boxes[0]?.width ?? 0 };
}

/** Where the full card stands: over the mini, on the same edge, within its stretch of the band. */
export function placeGrown(card: Element): { left: number; top: number } {
  const { cards, lefts, width } = groupOf(card);
  return {
    left: stands(lefts, cards.indexOf(card as HTMLElement), width, reach(card)),
    top: Math.round(card.getBoundingClientRect().bottom) - FULL.height,
  };
}

/** The left edge of the full card for the one at `at`: about its middle, or as far over as leaves its neighbours room to show. */
export function stands(
  lefts: readonly number[],
  at: number,
  width: number,
  within: { left: number; right: number },
): number {
  const after = lefts.length - 1 - at;
  const least = within.left + MARGIN + at * PEEK;
  const beside = after > 0 ? CLEAR + width + (after - 1) * PEEK : 0;
  const most = within.right - MARGIN - FULL.width - beside;
  const middle = (lefts[at] ?? 0) + (width - FULL.width) / 2;
  return Math.round(Math.max(within.left + MARGIN, Math.min(Math.max(least, middle), most)));
}

/**
 * How far each card of a group moves for the one at `at` to stand full at
 * `from`: clear of it, keeping their own spacing while there is room, and
 * squeezed together where their stretch of the band ends.
 */
export function pushes(
  lefts: readonly number[],
  at: number,
  width: number,
  from: number,
  within: { left: number; right: number },
): number[] {
  const step = lefts.length > 1 ? (lefts[1] ?? 0) - (lefts[0] ?? 0) : 0;
  const after = lefts.length - 1 - at;
  const near = from + FULL.width + CLEAR;
  const end = Math.max(lefts.at(-1) ?? 0, within.right - width - MARGIN);
  const start = Math.min(lefts[0] ?? 0, within.left + MARGIN);
  const far = Math.min(from - PEEK, Math.max(from - width * 0.64, start + (at - 1) * PEEK));
  return lefts.map((x, i) => {
    if (i === at) return 0;
    if (i > at) {
      const gap = after > 1 ? Math.min(step, (end - near) / (after - 1)) : 0;
      return Math.round(Math.max(0, near + (i - at - 1) * gap - x));
    }
    const gap = at > 1 ? Math.min(step, (far - start) / (at - 1)) : 0;
    return Math.round(Math.min(0, far - (at - 1 - i) * gap - x));
  });
}

/** Moves a grown card's neighbours aside, and hides the mini it grew from; null puts every card back. */
export function makeRoom(card: Element | null): void {
  for (const el of document.querySelectorAll<HTMLElement>(".r-band .r-card[data-grown]"))
    if (el !== card) el.removeAttribute("data-grown");
  const group = card?.closest(".r-row-cards") ?? null;
  for (const el of document.querySelectorAll<HTMLElement>(".r-band .r-card[data-uid]"))
    if (el.closest(".r-row-cards") !== group) el.style.removeProperty("--push");
  if (!card || !group) return;
  card.setAttribute("data-grown", "");
  const { cards, lefts, width } = groupOf(card);
  const at = cards.indexOf(card as HTMLElement);
  const within = reach(card);
  const by = pushes(lefts, at, width, stands(lefts, at, width, within), within);
  cards.forEach((el, i) => {
    el.style.setProperty("--push", `${by[i] ?? 0}px`);
  });
}

export interface GrownData {
  uid: Uid;
  defId: string;
  item: ItemMarks | null;
  stopped: string | null;
  /** Why it can't be used now, when that isn't on the card. */
  note: string | null;
  keywords: Keyword[];
  selected: boolean;
  again: AgainData | null;
  refusal: Refusal | null;
}

export function GrownCard({ card, at }: { card: GrownData; at: { left: number; top: number } }) {
  const item = card.item ? { item: card.item } : {};
  return (
    <div
      className="r-grown"
      data-uid={card.uid}
      data-motion={anchor.card(card.uid)}
      data-drag=""
      data-selected={card.selected}
      style={at}
      aria-hidden="true"
    >
      <CardFace defId={card.defId} size="full" stopped={card.stopped} {...item} />
      {(card.note || card.keywords.length > 0) && (
        <span className="r-grown-words">
          {card.note && <span>{card.note}</span>}
          {card.keywords.map((k) => (
            <span key={k.name}>
              <b>{k.name}</b>
              {k.text}
            </span>
          ))}
        </span>
      )}
      <RefusalNote refusal={card.refusal} />
      <Again again={card.again} />
    </div>
  );
}
