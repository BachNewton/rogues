/**
 * The band along the bottom, the full width of the screen. From the left: the
 * discard pile, the rogue on screen's cards in play, the basic actions
 * (`Actions.tsx`), their hand, fanned, their plate with what ends the turn
 * (`Plate.tsx`), and their deck. Cards in play and in hand are the game's mini
 * cards (`Card.tsx`), always the same size: a crowded hand overlaps. The one
 * pointed at grows into the full card where it lies (`Details.tsx`).
 *
 * Everything here that a player acts with is picked up the same way, dragged
 * or clicked (`ui/acting.ts`): `data-take` says what it is, and
 * `input/useTaking.ts` does the rest.
 *
 * Pure views: they draw only their props, which `bandData` derives from a scene.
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
import { reasonLine, statesByCard } from "../game/cardStatus.ts";
import { type HeldItem, heldItem } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { oddsOf } from "../game/odds.ts";
import { type Aim, againWords, aimAt, sameSource } from "../ui/acting.ts";
import { cardOption, choiceFor, markOption, sheetOption } from "../ui/menuModel.ts";
import { type ActionData, ActionsView, actionsData } from "./Actions.tsx";
import { Again, type AgainData, againData } from "./Again.tsx";
import { AbilityFace, CardFace, type Refusal, RefusalNote } from "./Card.tsx";
import { MARKED, UNMARKED } from "./cardNote.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph } from "./Glyph.tsx";
import { type PilesData, PilesView, pilesData } from "./Pile.tsx";
import { type PlateData, PlateView, plateData } from "./Plate.tsx";
import { type RogueBadge, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";
import { takeKey } from "./takeKey.ts";

/** How a card looks, in hand or in play. */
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
  /** What in the game stops it being used, when only that does: it is chained. */
  stopped: string | null;
  /** Its description for screen readers: what using it would roll, while it's pointed at, and its reason line. */
  description: string | undefined;
  /** It's held up, by a click or the keyboard. */
  selected: boolean;
  /** It's being dragged. */
  lifted: boolean;
  /** What pressing it again does, while it's held up. */
  again: AgainData | null;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
  /** It just refused to be played. */
  refusal: Refusal | null;
}

export interface HandCard extends CardLook {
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
  selected: boolean;
  lifted: boolean;
  again: AgainData | null;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
}

/** One rogue's cards, as the band's row shows them. */
export interface RowData {
  /** Whose cards these are. */
  owner: RogueBadge;
  /** The rogue's own ability, for a rogue whose ability is used in play; it keeps the first place. */
  ability: AbilityCard | null;
  inPlay: InPlayCard[];
  actions: ActionData[];
  hand: HandCard[];
}

export interface BandData {
  /** The rogue on screen's cards; null for one who is out of the game. */
  row: RowData | null;
  plate: PlateData | null;
  piles: PilesData;
  /** Whether what is picked up can go into play or into the hand, or is over it now. */
  aim: { table: Aim; hand: Aim };
}

/** What the option being weighed would roll, for the description of the thing it is on. */
function weighedRoll({ weighing, previews }: Scene): string | null {
  return weighing ? (oddsOf(previews(weighing))?.label ?? null) : null;
}

/** What in the game stops a card being used, in words; null when nothing does, or when it couldn't be used anyway. */
export function stoppedWords(card: CardState | null | undefined): string | null {
  if (card?.status !== "blocked" || card.reason.kind !== "stopped") return null;
  return reasonLine(card, false);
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
  const weighed = scene.weighing && cardOption(state, uid) === scene.weighing;
  const roll = weighed ? weighedRoll(scene) : null;
  const reason = card ? reasonLine(card, ui.detailMode) : undefined;
  const source = { kind: "card", card: uid } as const;
  const taken = ui.taken && sameSource(ui.taken.source, source) ? ui.taken.how : null;
  return {
    uid,
    defId,
    name: defId ? getCardDef(defId).name : "",
    state: choiceFor(state, uid) || marking ? "ready" : card?.status,
    description: marking ? mark : roll ? `${roll}. ${reason ?? ""}`.trim() : reason,
    stopped: stoppedWords(card),
    selected: taken === "click",
    lifted: taken === "drag",
    again: againData(ui, againWords(ui.taken, source)),
    cursor:
      ui.cursorVisible &&
      ui.cursor.zone === zone &&
      "index" in ui.cursor &&
      ui.cursor.index === index,
    refusal: ui.refusal?.uid === uid ? { text: ui.refusal.text, at: ui.refusal.at } : null,
  };
}

/** The cards a step, or what rests, brought into a hand: the replacements for cards given up. */
function drawnIn(scene: Scene): Set<Uid> {
  const events = (scene.step ?? scene.rest)?.events ?? [];
  if (!events.some((e) => e.type === "handReplaced")) return new Set();
  return new Set(
    events.flatMap((e) =>
      e.type === "cardMoved" && e.from.kind === "deck" && e.to.kind === "hand" ? [e.card] : [],
    ),
  );
}

/** A rogue's cards in play and in hand, with their basic actions between. */
export function rowData(scene: Scene, rogue: RogueState): RowData {
  const { state, ui } = scene;
  const fresh = drawnIn(scene);
  const states = statesByCard(state, rogue.id);
  const def = getRogueDef(rogue.defId);
  const ability = sheetOption(state, rogue.id);
  const roll = ability && ability === scene.weighing ? weighedRoll(scene) : null;
  const source = { kind: "ability", rogue: rogue.id } as const;
  const taken = ui.taken && sameSource(ui.taken.source, source) ? ui.taken.how : null;
  return {
    owner: rogueBadge(rogue),
    ability: def.beforeOwnTest
      ? {
          badge: rogueBadge(rogue),
          ready: ability?.label ?? null,
          description: ability ? [ability.label, roll].filter(Boolean).join(". ") : def.ability,
          selected: taken === "click",
          lifted: taken === "drag",
          again: againData(ui, againWords(ui.taken, source)),
          cursor: ui.cursorVisible && ui.cursor.zone === "sheet",
        }
      : null,
    inPlay: rogue.inPlay.map((item, i) => ({
      ...cardLook(scene, states, item.uid, "table", i),
      usesLeft: item.usesLeft,
      exhausted: item.exhausted,
      held: heldItem(scene.held, item.uid),
    })),
    actions: actionsData(scene, rogue),
    hand: rogue.hand.map((uid, i) => ({
      ...cardLook(scene, states, uid, "hand", i),
      marked: markOption(state, uid) ? ui.marked.includes(uid) : null,
      fresh: fresh.has(uid),
    })),
  };
}

/** The band for the rogue on screen. */
export function bandData(scene: Scene, rogue: RogueState | null): BandData {
  const { taken } = scene.ui;
  const active = rogue?.status === "active" ? rogue : null;
  return {
    row: active && rowData(scene, active),
    plate: active && plateData(scene, active),
    piles: pilesData(scene, rogue),
    aim: {
      table: aimAt(taken, (p) => p.at === "table"),
      hand: aimAt(taken, (p) => p.at === "hand"),
    },
  };
}

/** What the pointer or the focus coming onto a thing in the band does, and Enter on one reached with Tab; none in isolation. */
export type BandEvents = (
  target: Attention["target"],
) => Pick<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "onPointerEnter" | "onPointerLeave" | "onFocus" | "onBlur" | "onKeyDown"
>;

/** How a card lies in the fan of a hand of `n`: how far from the middle, and how much it is turned for each place. */
function fanned(i: number, n: number, lifted: number): React.CSSProperties {
  return {
    "--t": i - (n - 1) / 2,
    "--turn": `${Math.min(2, 9 / n)}deg`,
    // A card picked up leaves its place, and its neighbours close it.
    "--close": lifted < 0 ? 0 : Math.sign(lifted - i),
  } as React.CSSProperties;
}

/**
 * A rogue's cards: those in play, the basic actions, then their hand, as one
 * row. Each card has its place from its index (`--i`), so the row's layout
 * comes from the window's width and the number of cards alone.
 */
export function RowView({
  row,
  aim = { table: null, hand: null },
  slide,
  events,
  anchored = true,
}: {
  row: RowData;
  /** Whether the cards in play or the hand are where what is picked up can go. */
  aim?: BandData["aim"];
  /** A hand-over is moving it (`HandOver.tsx`): sliding in, or sliding away, when it can't be used. */
  slide?: "in" | "out" | undefined;
  events?: BandEvents | undefined;
  /** Whether its cards say what they are, for motion: not a row on its way off screen. */
  anchored?: boolean;
}) {
  const ability = row.ability;
  const motion = (name: string) => (anchored ? name : undefined);
  const first = ability ? 1 : 0;
  // The cards in play always have a place, empty or not: it's where an item goes.
  const places = Math.max(1, first + row.inPlay.length);
  const place = (i: number) => ({ "--i": i }) as React.CSSProperties;
  const lifted = row.hand.findIndex((c) => c.lifted);
  return (
    <div
      className="r-row"
      data-slide={slide}
      inert={slide === "out"}
      style={{ "--k": places, "--n": places + row.hand.length } as React.CSSProperties}
    >
      <section
        className="r-inplay"
        data-motion={motion(anchor.inPlay(row.owner.id))}
        data-aim={aim.table}
        aria-label={`${row.owner.name}'s cards in play`}
      >
        <div className="r-row-cards">
          {places > first + row.inPlay.length && <span className="r-inplay-empty">In play</span>}
          {ability && (
            <button
              type="button"
              className="r-card"
              style={place(0)}
              data-take={takeKey.key({ kind: "ability", rogue: ability.badge.id })}
              data-state={ability.ready ? "ready" : "blocked"}
              data-selected={ability.selected}
              data-lifted={ability.lifted}
              data-cursor={ability.cursor}
              aria-disabled={!ability.ready}
              aria-label={`${ability.badge.name}'s ability`}
              aria-description={ability.description}
              data-details={detailsKey.rogue(ability.badge.id)}
              {...events?.({ kind: "ability" })}
            >
              <AbilityFace who={ability.badge} />
              <Again again={ability.again} />
            </button>
          )}
          {row.inPlay.map((card, i) => (
            <button
              type="button"
              key={card.uid}
              className="r-card"
              style={place(first + i)}
              data-uid={card.uid}
              data-take={takeKey.key({ kind: "card", card: card.uid })}
              data-details={detailsKey.card(card.uid)}
              data-motion={motion(anchor.card(card.uid))}
              data-state={card.state}
              data-exhausted={card.exhausted && !card.held?.exhausts}
              data-held={card.held !== null}
              data-selected={card.selected}
              data-lifted={card.lifted}
              data-cursor={card.cursor}
              data-stopped={card.stopped !== null}
              aria-label={card.name}
              aria-description={card.description}
              {...events?.({ kind: "card", card: card.uid })}
            >
              <CardFace defId={card.defId} size="mini" item={card} stopped={card.stopped} />
              <RefusalNote refusal={card.refusal} />
              <Again again={card.again} />
            </button>
          ))}
        </div>
      </section>
      <ActionsView actions={row.actions} events={events} />
      <section
        className="r-hand"
        data-motion={motion(anchor.hand(row.owner.id))}
        data-aim={aim.hand}
        aria-label={`${row.owner.name}'s hand`}
      >
        <div className="r-row-cards">
          {row.hand.map((card, i) => (
            <button
              type="button"
              key={card.uid}
              className="r-card"
              style={{ ...place(places + i), ...fanned(i, row.hand.length, lifted) }}
              data-uid={card.uid}
              data-take={takeKey.key({ kind: "card", card: card.uid })}
              data-details={detailsKey.card(card.uid)}
              data-motion={motion(anchor.card(card.uid))}
              data-state={card.state}
              data-lifted={card.lifted}
              data-selected={card.selected}
              data-cursor={card.cursor}
              data-stopped={card.stopped !== null}
              data-marked={card.marked ?? undefined}
              data-fresh={card.fresh || undefined}
              aria-label={card.name}
              aria-description={card.description}
              aria-pressed={card.marked ?? undefined}
              {...events?.({ kind: "card", card: card.uid })}
            >
              <CardFace defId={card.defId} size="mini" stopped={card.stopped} />
              {card.marked && (
                <span className="r-card-mark" aria-hidden="true">
                  <Glyph name="swap" />
                </span>
              )}
              <RefusalNote refusal={card.refusal} />
              <Again again={card.again} />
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
  events,
  onPile,
  onEnd,
  onHold,
  onOverEnd,
}: {
  band: BandData;
  slide?: "in" | undefined;
  /** During a hand-over, the row that was on screen, sliding away under the new one. */
  leaving?: React.ReactNode;
  events?: BandEvents;
  /** A pile's list was asked for: the discard pile itself, or the deck's Look tab. */
  onPile?: (pile: "discard" | "deck") => void;
  onEnd?: () => void;
  onHold?: () => void;
  /** The pointer came onto End turn, or left it. */
  onOverEnd?: (on: boolean) => void;
}) {
  return (
    <div className="r-band">
      <PilesView piles={band.piles} events={events} onPile={onPile} />
      {leaving}
      {band.row && (
        <RowView
          key={band.row.owner.id}
          row={band.row}
          aim={band.aim}
          slide={slide}
          events={events}
        />
      )}
      {band.plate && (
        <PlateView plate={band.plate} onEnd={onEnd} onHold={onHold} onOverEnd={onOverEnd} />
      )}
    </div>
  );
}
