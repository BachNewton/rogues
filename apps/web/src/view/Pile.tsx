/**
 * The rogue on screen's two piles, at the ends of the band: the discard pile
 * at the left, the deck at the right; and the viewer that lists a pile's
 * cards. They are real places on screen, so a card has somewhere to come from
 * and go to.
 *
 * - The deck shows its back and how many cards are left. Pressing it draws,
 *   when the engine offers Draw, and it says so (with what it costs) while
 *   it's hovered or focused; otherwise pressing it does nothing. Its top card
 *   can also be dragged into the hand, which draws it. A Look tab
 *   beside it, not on it, lists the cards left in it.
 * - The discard pile shows how many cards are in it; pressing it lists them.
 *   While a card the rogue can scrap is dragged, it's where that card can go,
 *   and it says what dropping it there does: "Scrap · +2 gear · 1 action".
 *
 * What's in a pile comes from the engine (`deckContents`, `discardPile`): a
 * deck's cards are never listed in the order they will be drawn in, and a card
 * that is only held isn't in the discard pile yet (`game/held.ts`).
 *
 * Pure views: they draw only their props, which `pilesData` and
 * `pileViewerData` derive from a scene.
 */

import {
  deckContents,
  deckCount,
  getCardDef,
  type RogueState,
  SCRAP_GEAR,
  type Uid,
} from "@rogues/engine";
import cardBackUrl from "../assets/branding/card-back.svg";
import { counted } from "../game/describe.ts";
import { shownDiscard } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { costOf } from "../game/odds.ts";
import { drawOption } from "../game/options.ts";
import { type Aim, againWords, aimAt } from "../ui/acting.ts";
import { canMark, choiceFor, markOption, pileChoice } from "../ui/menuModel.ts";
import type { PileName } from "../ui/store.ts";
import { Again, type AgainData, againData } from "./Again.tsx";
import type { BandEvents } from "./Band.tsx";
import { CardFace } from "./Card.tsx";
import { Glyph } from "./Glyph.tsx";
import { Panel } from "./kit.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";
import { takeKey } from "./takeKey.ts";

export interface PilesData {
  owner: RogueBadge | null;
  discard: {
    count: number;
    /** Its list is open in the viewer. */
    open: boolean;
    /** The keyboard or gamepad cursor is on it. */
    cursor: boolean;
    /** A choice is answered in its list, which is closed. */
    asked: boolean;
    /** Whether the card picked up can be scrapped here, or is over it now. */
    aim: Aim;
    /** What putting the card picked up here does: "Scrap · +2 gear · 1 action". Null unless it can go here. */
    scrap: string | null;
  };
  deck: {
    count: number;
    /** What pressing it does now, as it says on hover and focus: "Draw · 1 action". Null while it can't be drawn from. */
    draw: string | null;
    /** Its top card is held up, by a click or the keyboard. */
    selected: boolean;
    /** Its top card is being dragged. */
    lifted: boolean;
    again: AgainData | null;
    cursor: boolean;
    /** The Look tab: null for a deck this player may not look through (another player's rogue). */
    look: { open: boolean; cursor: boolean; asked: boolean } | null;
  };
}

/** The piles of the rogue on screen; with no rogue, two empty places. */
export function pilesData(scene: Scene, rogue: RogueState | null): PilesData {
  const { state, ui, seats } = scene;
  const at = ui.cursorVisible ? ui.cursor : null;
  // Offered to this player, for the rogue on screen: the deck is theirs to draw from.
  const offered = drawOption(state.pending, rogue?.id);
  const draw = offered && seats.includes(offered.player) ? offered : null;
  const scrap = ui.taken?.targets.find((t) => t.place.at === "discard") ?? null;
  const taken = ui.taken?.source.kind === "deck" ? ui.taken.how : null;
  const choice = pileChoice(state);
  const asked = (pile: PileName) => choice?.pile === pile && ui.pileOpen !== pile;
  return {
    owner: rogue ? rogueBadge(rogue) : null,
    discard: {
      count: rogue ? shownDiscard(scene, rogue.id).length : 0,
      open: ui.pileOpen === "discard",
      cursor: at?.zone === "pile" && at.pile === "discard",
      asked: asked("discard"),
      aim: aimAt(ui.taken, (p) => p.at === "discard"),
      scrap: scrap ? `Scrap · +${SCRAP_GEAR} gear · ${costOf(scrap.option)}` : null,
    },
    deck: {
      count: rogue ? deckCount(state, rogue.id) : 0,
      draw: draw ? `Draw · ${costOf(draw)}` : null,
      selected: taken === "click",
      lifted: taken === "drag",
      again: againData(ui, againWords(ui.taken, { kind: "deck" })),
      cursor: at?.zone === "pile" && at.pile === "deck",
      // A rogue's deck is theirs to look through, and no one else's.
      look:
        rogue && seats.includes(rogue.id)
          ? { open: ui.pileOpen === "deck", cursor: at?.zone === "look", asked: asked("deck") }
          : null,
    },
  };
}

/** Both piles, each at its end of the band. */
export function PilesView({
  piles,
  events,
  onPile,
}: {
  piles: PilesData;
  events?: BandEvents | undefined;
  onPile?: ((pile: PileName) => void) | undefined;
}) {
  const { discard, deck } = piles;
  const whose = piles.owner ? `${piles.owner.name}'s ` : "";
  const owner = piles.owner?.id;
  const over = (pile: PileName) => events?.({ kind: "pile", pile });
  return (
    <>
      <button
        type="button"
        className="r-pile"
        data-pile="discard"
        data-motion={owner && anchor.discard(owner)}
        data-open={discard.open}
        data-cursor={discard.cursor}
        data-asked={discard.asked}
        data-empty={discard.count === 0}
        data-aim={discard.aim}
        aria-expanded={discard.open}
        aria-label={`${whose}discard pile: ${counted(discard.count, "card")}. Show them`}
        onClick={() => onPile?.("discard")}
        onPointerEnter={over("discard")?.onPointerEnter}
        onPointerLeave={over("discard")?.onPointerLeave}
      >
        <span className="r-pile-count" data-pile-count="">
          {discard.count}
        </span>
        <span className="r-pile-name">Discard</span>
        {discard.scrap && (
          <span className="r-pile-tip" data-transient="">
            {discard.scrap}
          </span>
        )}
      </button>
      <div className="r-deck">
        {deck.look && (
          <button
            type="button"
            className="r-pile-look"
            data-open={deck.look.open}
            data-cursor={deck.look.cursor}
            data-asked={deck.look.asked}
            aria-expanded={deck.look.open}
            aria-label={`Look through ${whose}deck`}
            onClick={() => onPile?.("deck")}
          >
            Look
          </button>
        )}
        <button
          type="button"
          className="r-pile"
          data-pile="deck"
          data-motion={owner && anchor.deck(owner)}
          data-cursor={deck.cursor}
          data-empty={deck.count === 0}
          data-ready={deck.draw !== null}
          aria-disabled={deck.draw === null}
          aria-label={`${whose}deck: ${counted(deck.count, "card")}${deck.draw ? `. ${deck.draw}` : ""}`}
          data-take={takeKey.key({ kind: "deck" })}
          data-selected={deck.selected}
          data-lifted={deck.lifted}
          onPointerEnter={over("deck")?.onPointerEnter}
          onPointerLeave={over("deck")?.onPointerLeave}
          onKeyDown={over("deck")?.onKeyDown}
        >
          <img className="r-pile-back" src={cardBackUrl} alt="" draggable={false} />
          <span className="r-pile-count" data-pile-count="">
            {deck.count}
          </span>
          <span className="r-pile-name">Deck</span>
          {deck.draw && !deck.again && (
            <span className="r-pile-tip" data-transient="">
              {deck.draw}
            </span>
          )}
          <Again again={deck.again} />
        </button>
      </div>
    </>
  );
}

export interface PileViewerData {
  pile: PileName;
  owner: RogueBadge;
  /** "deck" or "discard pile", after the owner's name. */
  what: string;
  /** How the cards are listed, and what that leaves out. */
  note: string;
  cards: ListedCard[];
}

export interface ListedCard {
  uid: Uid;
  defId: string;
  /** While a choice is answered in the list: whether this card can be picked, and whether it's marked. Null when the list only shows things. */
  pick: { ready: boolean; marked: boolean } | null;
}

/**
 * The open pile's list, for the rogue on screen; null when none is open, or
 * the pile isn't theirs to look through. While a choice picks from a pile, it
 * is the pile the choice is about, whoever's that is.
 */
export function pileViewerData(scene: Scene, viewed: RogueState | null): PileViewerData | null {
  const { state, ui, seats } = scene;
  const choice = pileChoice(state);
  const asked = choice !== null && choice.pile === ui.pileOpen;
  const rogue = asked ? (state.rogues.find((r) => r.id === choice.rogue) ?? null) : viewed;
  if (!rogue || !ui.pileOpen) return null;
  const pickOf = (uid: Uid): ListedCard["pick"] => {
    if (!asked) return null;
    const marking = markOption(state, uid);
    return {
      ready: marking ? canMark(marking, uid, ui.marked) : choiceFor(state, uid) !== null,
      marked: marking !== null && ui.marked.includes(uid),
    };
  };
  const faces = (uids: Uid[]) =>
    uids.map((uid) => ({ uid, defId: state.cards[uid]?.defId ?? "", pick: pickOf(uid) }));
  if (ui.pileOpen === "discard") {
    return {
      pile: "discard",
      owner: rogueBadge(rogue),
      what: "discard pile",
      note: "Newest first.",
      cards: faces(shownDiscard(scene, rogue.id).reverse()),
    };
  }
  if (!seats.includes(rogue.id)) return null;
  // By name, so the list says nothing about the order the cards will be drawn in.
  const byName = faces(deckContents(state, rogue.id)).sort((a, b) =>
    getCardDef(a.defId).name.localeCompare(getCardDef(b.defId).name),
  );
  return {
    pile: "deck",
    owner: rogueBadge(rogue),
    what: "deck",
    note: "Sorted by name. The order they will be drawn in is hidden.",
    cards: byName,
  };
}

/**
 * A pile's cards, listed over the map's free area, each shown large with its
 * rules. Its header (whose pile, how many, how they're sorted, and Close)
 * never scrolls; the cards do. Close, back, or pressing the pile again closes
 * it. While a choice is answered in it, the cards that can be picked are lit
 * and clicking one picks it.
 */
export function PileViewerView({
  viewer,
  hint = null,
  onClose,
  onPick,
}: {
  viewer: PileViewerData;
  /** The key or button that closes it. */
  hint?: string | null;
  onClose?: () => void;
  /** A card that can be picked was: it answers, or is marked or unmarked. */
  onPick?: (uid: Uid, el: Element) => void;
}) {
  return (
    <Panel
      as="section"
      className="r-viewer"
      label={`${viewer.owner.name}'s ${viewer.what}`}
      title={
        <span className="r-viewer-title">
          <RogueName who={viewer.owner} />
          's {viewer.what}
        </span>
      }
      aside={`${counted(viewer.cards.length, "card")} · ${viewer.note}`}
      leave={{ label: "Close", hint, onPress: onClose }}
      bodyClassName="r-viewer-scroll"
      data={{ "data-pile": viewer.pile }}
    >
      {viewer.cards.length === 0 ? (
        <p className="r-viewer-empty">No cards.</p>
      ) : (
        <ul className="r-viewer-cards">
          {viewer.cards.map((card) => (
            <li key={card.uid}>
              {card.pick ? (
                <PickCard defId={card.defId} uid={card.uid} pick={card.pick} onPick={onPick} />
              ) : (
                <CardFace defId={card.defId} size="full" />
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** A card of the list while a choice is answered in it: lit when it can be picked, dimmed when it can't. */
function PickCard({
  uid,
  defId,
  pick,
  onPick,
}: {
  uid: Uid;
  defId: string;
  pick: NonNullable<ListedCard["pick"]>;
  onPick: ((uid: Uid, el: Element) => void) | undefined;
}) {
  return (
    <button
      type="button"
      className="r-card"
      data-uid={uid}
      data-motion={anchor.card(uid)}
      data-state={pick.ready ? "ready" : "blocked"}
      data-marked={pick.marked}
      aria-label={getCardDef(defId).name}
      aria-pressed={pick.marked}
      aria-disabled={!pick.ready}
      // The pointer leaves the keyboard's focus alone: Enter goes on answering in the "now" box.
      onMouseDown={(e) => e.preventDefault()}
      onClick={(e) => pick.ready && onPick?.(uid, e.currentTarget)}
      onKeyDown={(e) => {
        // Enter on a card reached with Tab picks it, and nothing in the "now" box.
        if (e.key === "Enter") e.stopPropagation();
      }}
    >
      <CardFace defId={defId} size="full" />
      {pick.marked && (
        <span className="r-card-mark" aria-hidden="true">
          <Glyph name="success" />
        </span>
      )}
    </button>
  );
}
