/**
 * The band along the bottom, the full width of the screen: the discard pile at
 * its left end, then the rogue on screen's cards in play, their plate (name,
 * health, gear, actions and status marks), their hand, and their deck at its
 * right end. Nothing is
 * written over the row: the band is only as tall as its cards need. Cards in play and cards in hand are
 * one row of card faces, each in its state from the engine (ready, waiting or
 * blocked); playing an item moves it across the divider.
 *
 * Pure views: they draw only their props, which `bandData` derives from a
 * scene; what pressing a card does comes from `cardEvents`.
 */

import {
  type CardState,
  type CardStatus,
  getCardDef,
  getRogueDef,
  type RogueState,
  type Uid,
} from "@rogues/engine";
import type { Attention } from "@rogues/server/protocol";
import cardBackUrl from "../assets/branding/card-back.svg";
import { reasonLine, stateOfCard, statesByCard } from "../game/cardStatus.ts";
import { type HeldItem, heldItem } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { oddsOf } from "../game/odds.ts";
import { choiceFor, clickedOption, markOption, sheetOption } from "../ui/menuModel.ts";
import { CardFace, type Refusal, RefusalNote } from "./Card.tsx";
import { detailsKey } from "./detailsKey.ts";
import { Glyph } from "./Glyph.tsx";
import {
  ActionPips,
  actionWords,
  GearCount,
  gearWords,
  LOW_HEALTH,
  Marks,
  type PartyMember,
  partyData,
} from "./Party.tsx";
import { type PilesData, PilesView, pilesData } from "./Pile.tsx";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import { type DropState, dropState, type Scene } from "./scene.ts";

/** A card's look, in hand or in play: its state, its reason, and the cursor and menu on it. */
export interface CardLook {
  uid: Uid;
  defId: string;
  name: string;
  /**
   * From the engine's card states; ready too when the pending choice picks it,
   * or when it can be marked (a card of an opening hand). Undefined for a card
   * with no state.
   */
  state: CardStatus["status"] | undefined;
  /** Its description for screen readers: what using it would roll, while it's pointed at, and its reason line. */
  description: string | undefined;
  /** Its menu is open. */
  selected: boolean;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
  /** It just refused to be played. */
  refusal: Refusal | null;
}

export interface HandCard extends CardLook {
  /** It's being dragged. */
  lifted: boolean;
  /**
   * For a card of an opening hand still to be settled: whether it's marked to
   * be replaced. Null for any other card.
   */
  marked: boolean | null;
  /** It just came into the hand, in the step on screen: a replacement for a card given up. */
  fresh: boolean;
}

export interface InPlayCard extends CardLook {
  usesLeft: number | null;
  exhausted: boolean;
  /** What of it is held for the action being built up to; null when it isn't used for it. */
  held: HeldItem | null;
}

/** A rogue's own ability that can be used in play (Falo's), as a card in the first place among their cards in play. */
export interface AbilityCard {
  badge: RogueBadge;
  /** Its option's label when it can be used now; null otherwise. */
  ready: string | null;
  /** What a screen reader says of it: what it does now, with what it would roll while it's pointed at, or the rogue's words. */
  description: string;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
}

/** One rogue's cards, as the band's row shows them. */
export interface RowData {
  /** Whose cards these are, with the numbers and marks their plate shows, as their frame in the round strip has them. */
  owner: PartyMember;
  /** The rogue's own ability, for a rogue whose ability is used in play; it keeps the first place. */
  ability: AbilityCard | null;
  inPlay: InPlayCard[];
  hand: HandCard[];
}

export interface BandData {
  /** The rogue on screen's cards; null for one who is out of the game. */
  row: RowData | null;
  piles: PilesData;
  /** Whether the card being dragged can go into play or into the hand, or is over it now. */
  drop: { table: DropState; hand: DropState };
  /**
   * The card being dragged, under the pointer (`defId` null: the deck's top
   * card, face down), with what dropping it where it is now does when that
   * needs saying: over the discard pile, which it covers, the pile's "Scrap ·
   * +2 gear · 1 action"; over the hand, the deck's "Draw · 1 action".
   */
  ghost: {
    defId: string | null;
    x: number;
    y: number;
    label: string | null;
    /** What it is, for motion (`game/motions.ts`): the card, or the deck its top card is lifted from. */
    anchor: string;
  } | null;
}

/** What a card's peek says about its state: the reason, for waiting and blocked cards (and every card in detail mode). */
function noteFor(card: CardState | undefined, detail: boolean): string | null {
  if (!card || (card.status === "ready" && !detail)) return null;
  return reasonLine(card, detail);
}

/**
 * What a card's details say about its state: the reason, for waiting and
 * blocked cards (and every card in detail mode); for a card of an opening
 * hand, whether it's marked to be replaced.
 */
export function cardNote({ state, ui, held }: Scene, uid: Uid): string | null {
  // What it is being used for now is why it can't be used again.
  if (heldItem(held, uid)) return null;
  if (markOption(state, uid) !== null) return ui.marked.includes(uid) ? MARKED : null;
  return noteFor(stateOfCard(state, uid) ?? undefined, ui.detailMode);
}

/** What the option being weighed would roll, for the description of the thing it is on. */
function weighedRoll({ weighing, previews }: Scene): string | null {
  return weighing ? (oddsOf(previews(weighing))?.label ?? null) : null;
}

/** How a card in a rogue's hand or in play looks in a scene. */
function cardLook(
  scene: Scene,
  states: Map<Uid, CardState>,
  uid: Uid,
  zone: "hand" | "table",
  index: number,
): CardLook {
  const { state, ui } = scene;
  const card = states.get(uid);
  const defId = state.cards[uid]?.defId ?? "";
  // A card that can be marked says that, not why it can't be played yet.
  const marking = markOption(state, uid) !== null;
  const mark = ui.marked.includes(uid) ? MARKED : UNMARKED;
  // Worked out only for the card being pointed at.
  const weighed = scene.weighing && clickedOption(state, uid) === scene.weighing;
  const roll = weighed ? weighedRoll(scene) : null;
  const reason = card ? reasonLine(card, ui.detailMode) : undefined;
  return {
    uid,
    defId,
    name: defId ? getCardDef(defId).name : "",
    state: choiceFor(state, uid) || marking ? "ready" : card?.status,
    description: marking ? mark : roll ? `${roll}. ${reason ?? ""}`.trim() : reason,
    selected: ui.menu?.kind === "card" && ui.menu.uid === uid,
    cursor:
      ui.cursorVisible &&
      ui.cursor.zone === zone &&
      "index" in ui.cursor &&
      ui.cursor.index === index,
    refusal: ui.refusal?.uid === uid ? { text: ui.refusal.text, at: ui.refusal.at } : null,
  };
}

/** What a card of an opening hand says of itself, marked and not. */
const MARKED = "Marked: it will be replaced";
const UNMARKED = "Click to mark it to be replaced";

/** The cards a step brought into a hand: the replacements for cards given up. */
function drawnIn(scene: Scene): Set<Uid> {
  const events = scene.step?.events ?? [];
  if (!events.some((e) => e.type === "handReplaced")) return new Set();
  return new Set(
    events.flatMap((e) =>
      e.type === "cardMoved" && e.from.kind === "deck" && e.to.kind === "hand" ? [e.card] : [],
    ),
  );
}

/** A rogue's cards in play and in hand; `lifted` is the card being dragged, if one is. */
export function rowData(scene: Scene, rogue: RogueState, lifted: Uid | null = null): RowData {
  const { state, ui } = scene;
  const fresh = drawnIn(scene);
  const states = statesByCard(state, rogue.id);
  const def = getRogueDef(rogue.defId);
  const ability = sheetOption(state, rogue.id);
  const roll = ability && ability === scene.weighing ? weighedRoll(scene) : null;
  const owner = partyData(scene, rogue.id).find((m) => m.id === rogue.id);
  if (!owner) throw new Error(`No rogue ${rogue.id}`);
  return {
    owner,
    ability: def.beforeOwnTest
      ? {
          badge: rogueBadge(rogue),
          ready: ability?.label ?? null,
          description: ability ? [ability.label, roll].filter(Boolean).join(". ") : def.ability,
          cursor: ui.cursorVisible && ui.cursor.zone === "sheet",
        }
      : null,
    inPlay: rogue.inPlay.map((item, i) => ({
      ...cardLook(scene, states, item.uid, "table", i),
      usesLeft: item.usesLeft,
      exhausted: item.exhausted,
      held: heldItem(scene.held, item.uid),
    })),
    hand: rogue.hand.map((uid, i) => ({
      ...cardLook(scene, states, uid, "hand", i),
      lifted: lifted === uid,
      marked: markOption(state, uid) ? ui.marked.includes(uid) : null,
      fresh: fresh.has(uid),
    })),
  };
}

/**
 * The band for the rogue on screen; `ghost` is the card being dragged, if one
 * is (`uid` null: the deck's top card).
 */
export function bandData(
  scene: Scene,
  rogue: RogueState | null,
  ghost: { uid: Uid | null; x: number; y: number } | null = null,
): BandData {
  const piles = pilesData(scene, rogue);
  const dragging = scene.ui.dragging;
  const label =
    dragging?.over === "discard"
      ? piles.discard.scrap
      : dragging?.over === "hand"
        ? piles.deck.draw
        : null;
  return {
    row: rogue?.status === "active" ? rowData(scene, rogue, ghost?.uid ?? null) : null,
    piles,
    drop: { table: dropState(dragging, "table"), hand: dropState(dragging, "hand") },
    ghost: ghost
      ? {
          defId: ghost.uid === null ? null : (scene.state.cards[ghost.uid]?.defId ?? ""),
          x: ghost.x,
          y: ghost.y,
          label,
          anchor: ghost.uid === null ? anchor.deck(rogue?.id ?? "") : anchor.card(ghost.uid),
        }
      : null,
  };
}

/** What pressing, dragging or opening a card does, for the live game; none in isolation. */
export type CardEvents = (
  uid: Uid,
) => Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type" | "className" | "style">;

/**
 * A rogue's cards: those in play, a divider, then their hand, as one row. Each
 * card has its place from its index (`--i`), so the row's layout comes from
 * the window's width and the number of cards alone.
 */
export function RowView({
  row,
  drop = { table: "none", hand: "none" },
  dragging = false,
  slide,
  handEvents,
  inPlayEvents,
  onUseAbility,
  onHover,
  anchored = true,
}: {
  row: RowData;
  /** A card is being dragged: whether the cards in play or the hand are where it goes. */
  drop?: BandData["drop"];
  dragging?: boolean;
  /** A hand-over is moving it (`HandOver.tsx`): sliding in, or sliding away, when it can't be used. */
  slide?: "in" | "out" | undefined;
  handEvents?: CardEvents;
  inPlayEvents?: CardEvents;
  onUseAbility?: () => void;
  /** The pointer came onto the rogue's ability, or left it. */
  onHover?: (target: Attention["target"], on: boolean) => void;
  /** Whether its cards say what they are, for motion: not a row on its way off screen. */
  anchored?: boolean;
}) {
  const ability = row.ability;
  const motion = (name: string) => (anchored ? name : undefined);
  const first = ability ? 1 : 0;
  // The cards in play always have a place, empty or not: it's where an item goes.
  const places = Math.max(1, first + row.inPlay.length);
  const place = (i: number) => ({ "--i": i }) as React.CSSProperties;
  return (
    <div
      className="r-row"
      data-dragging={dragging}
      data-slide={slide}
      inert={slide === "out"}
      style={{ "--k": places, "--n": places + row.hand.length } as React.CSSProperties}
    >
      <section
        className="r-inplay"
        data-motion={motion(anchor.inPlay(row.owner.id))}
        data-drop={drop.table !== "none"}
        data-over={drop.table === "over"}
        aria-label={`${row.owner.name}'s cards in play`}
      >
        <div className="r-row-cards">
          {places > first + row.inPlay.length && <span className="r-inplay-empty">In play</span>}
          {ability && (
            <button
              type="button"
              className="r-card r-ability"
              style={place(0)}
              data-size="hand"
              data-state={ability.ready ? "ready" : "blocked"}
              data-cursor={ability.cursor}
              aria-disabled={!ability.ready}
              aria-label={`${ability.badge.name}'s ability`}
              aria-description={ability.description}
              onClick={() => ability.ready && onUseAbility?.()}
              onPointerEnter={() => onHover?.({ kind: "ability" }, true)}
              onPointerLeave={() => onHover?.({ kind: "ability" }, false)}
              onFocus={() => onHover?.({ kind: "ability" }, true)}
              onBlur={() => onHover?.({ kind: "ability" }, false)}
              data-details={detailsKey.rogue(ability.badge.id)}
            >
              <span className="r-face" data-size="hand" data-class={ability.badge.classes[0]}>
                <span className="r-face-art r-face-art-rogue">
                  <RogueToken who={ability.badge} size="stage" />
                </span>
                <span className="r-face-head">
                  <span className="r-face-name">{ability.badge.name}</span>
                </span>
                <span className="r-face-foot">
                  <span className="r-face-line">
                    <span className="r-face-type">Ability</span>
                  </span>
                </span>
              </span>
            </button>
          )}
          {row.inPlay.map((card, i) => (
            <button
              type="button"
              key={card.uid}
              className="r-card"
              style={place(first + i)}
              data-uid={card.uid}
              data-details={detailsKey.card(card.uid)}
              data-motion={motion(anchor.card(card.uid))}
              data-size="hand"
              data-state={card.state}
              data-exhausted={card.exhausted && !card.held?.exhausts}
              data-held={card.held !== null}
              data-selected={card.selected}
              data-cursor={card.cursor}
              aria-label={card.name}
              aria-description={card.description}
              {...inPlayEvents?.(card.uid)}
            >
              <CardFace defId={card.defId} size="hand" item={card} />
              <RefusalNote refusal={card.refusal} />
            </button>
          ))}
        </div>
      </section>
      <PlateView m={row.owner} anchored={anchored} />
      <section
        className="r-hand"
        data-motion={motion(anchor.hand(row.owner.id))}
        data-drop={drop.hand !== "none"}
        data-over={drop.hand === "over"}
        aria-label={`${row.owner.name}'s hand`}
      >
        <div className="r-row-cards">
          {row.hand.map((card, i) => (
            <button
              type="button"
              key={card.uid}
              className="r-card"
              style={place(places + i)}
              data-uid={card.uid}
              data-details={detailsKey.card(card.uid)}
              data-motion={motion(anchor.card(card.uid))}
              data-size="hand"
              data-state={card.state}
              data-lifted={card.lifted}
              data-selected={card.selected}
              data-cursor={card.cursor}
              data-marked={card.marked ?? undefined}
              data-fresh={card.fresh || undefined}
              aria-label={card.name}
              aria-description={card.description}
              aria-pressed={card.marked ?? undefined}
              {...handEvents?.(card.uid)}
            >
              <CardFace defId={card.defId} size="hand" />
              {card.marked && (
                <span className="r-card-mark" aria-hidden="true">
                  <Glyph name="swap" />
                </span>
              )}
              <RefusalNote refusal={card.refusal} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function BandView({
  band,
  slide,
  leaving,
  handEvents,
  inPlayEvents,
  onUseAbility,
  deckEvents,
  onDraw,
  onPile,
  onHover,
}: {
  band: BandData;
  slide?: "in" | undefined;
  /** During a hand-over, the row that was on screen, sliding away under the new one. */
  leaving?: React.ReactNode;
  handEvents?: CardEvents;
  inPlayEvents?: CardEvents;
  onUseAbility?: () => void;
  /** Picking up the deck's top card, to drag it into the hand. */
  deckEvents?: React.ComponentProps<typeof PilesView>["deckEvents"];
  /** The deck was pressed while it can be drawn from. */
  onDraw?: () => void;
  /** A pile's list was asked for: the discard pile itself, or the deck's Look tab. */
  onPile?: (pile: "discard" | "deck") => void;
  /** The pointer came onto the ability or a pile, or left it: for the other players to see. */
  onHover?: (target: Attention["target"], on: boolean) => void;
}) {
  return (
    <>
      <div className="r-band">
        <PilesView
          piles={band.piles}
          deckEvents={deckEvents}
          onDraw={onDraw}
          onPile={onPile}
          onHover={onHover}
        />
        {leaving}
        {band.row && (
          <RowView
            key={band.row.owner.id}
            row={band.row}
            drop={band.drop}
            dragging={band.ghost !== null}
            slide={slide}
            {...(handEvents ? { handEvents } : {})}
            {...(inPlayEvents ? { inPlayEvents } : {})}
            {...(onUseAbility ? { onUseAbility } : {})}
            {...(onHover ? { onHover } : {})}
          />
        )}
      </div>
      {band.ghost && (
        <div
          className="r-ghost"
          data-motion={band.ghost.anchor}
          data-drag=""
          data-back={band.ghost.defId === null ? "" : undefined}
          style={{ left: band.ghost.x, top: band.ghost.y }}
        >
          {band.ghost.label && <span className="r-ghost-label">{band.ghost.label}</span>}
          {band.ghost.defId === null ? (
            <img className="r-ghost-back" src={cardBackUrl} alt="" draggable={false} />
          ) : (
            <CardFace defId={band.ghost.defId} size="hand" />
          )}
        </div>
      )}
    </>
  );
}

/** No action left, nor any held. */
const NONE = { left: 0, held: 0 };

/**
 * The rogue's plate, between their cards in play and their hand: their name,
 * health, gear, a pip per action (lit while they act) and their status marks.
 * It's set into the band, the row's full height and narrower than a card, with
 * no number at a corner, so it divides the row without reading as a card.
 */
function PlateView({ m, anchored }: { m: PartyMember; anchored: boolean }) {
  const motion = (name: string) => (anchored ? name : undefined);
  // The turn is theirs whether or not they have done anything with it yet.
  const acting = m.turn === "offered" || m.turn === "acting";
  return (
    <section
      className="r-plate"
      data-details={detailsKey.rogue(m.id)}
      data-motion={motion(anchor.plate(m.id))}
      data-low={m.health <= LOW_HEALTH}
      data-acting={acting}
      aria-label={`${m.name}: ${m.health} of ${m.maxHealth} health, ${gearWords(m)}${
        acting ? `, ${actionWords(m.actions)}` : ""
      }`}
    >
      <span className="r-plate-name">{m.name}</span>
      <span className="r-plate-health" data-motion={motion(anchor.health(m.id))}>
        <span className="r-plate-heart">
          <Glyph name="damage" />
        </span>
        <span className="r-plate-bar">
          {Array.from({ length: m.maxHealth }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
            <span key={i} className="r-plate-seg" data-on={i < m.health} />
          ))}
        </span>
        <span className="r-plate-n">{m.health}</span>
      </span>
      <span className="r-plate-gear" data-motion={motion(anchor.gear(m.id))}>
        <Glyph name="gear" />
        <GearCount gear={m.gear} held={m.heldGear} />
      </span>
      <span className="r-plate-pips" data-motion={motion(anchor.actions(m.id))}>
        <ActionPips
          className="r-plate-pip"
          actions={acting ? m.actions : { ...m.actions, left: 0, event: m.actions.event && NONE }}
        />
      </span>
      <span className="r-plate-marks">
        <Marks m={m} />
      </span>
    </section>
  );
}
