/**
 * A partner's side of the table, in the "now" box: while the game is on a
 * rogue this player doesn't hold (their turn, or a window or choice that asks
 * them), the box shows their discard, their cards in play, their hand as
 * backs and their deck, with their gear and actions, so whoever is watching
 * can follow what they do. What they're on (`net/attention.ts`) shows here
 * too: a card they lift rises, and what they're reading on the map (a room's
 * options, an enemy's card) takes the box's lower part. Nothing of theirs
 * opens over the map; there it is only a ring.
 *
 * Pure views: they draw only their props, which `tableData` and `readingData`
 * derive from a scene.
 */
import { getCardDef, getRogueDef, type RogueId } from "@rogues/engine";
import cardBackUrl from "../assets/branding/card-back.svg";
import { shownSide } from "../game/describe.ts";
import {
  type HeldItem,
  type HeldTally,
  heldItem,
  heldOf,
  heldWords,
  shownDiscard,
} from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { type OptionSide, optionSide } from "../game/odds.ts";
import { cellOptions } from "../game/options.ts";
import { CardFace } from "./Card.tsx";
import { detailsKey } from "./detailsKey.ts";
import { OptionSideView } from "./Menus.tsx";
import { ActionPips, GearCount, gearWords } from "./Party.tsx";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** Actions in a turn: one pip each. */
const ACTIONS = 4;

export interface SeatCard {
  key: string;
  /** The card's uid; null for the rogue's own ability. */
  uid: number | null;
  /** The card's definition; null for the rogue's own ability. */
  defId: string | null;
  usesLeft: number | null;
  exhausted: boolean;
  /** What of it is held for the action being built up to. */
  held: HeldItem | null;
  /** Its player is on it. */
  lifted: boolean;
}

export interface SeatBack {
  key: string;
  uid: number;
  lifted: boolean;
  /** Its player has its menu open. */
  menu: boolean;
}

export interface TableSeat {
  who: RogueBadge;
  /** A window, test or choice asks them: the game is waiting on them. */
  asked: boolean;
  gear: number;
  /** What is held of their gear and actions. */
  held: HeldTally;
  /** Their actions left, while it's their turn. */
  actionsLeft: number | null;
  discard: { count: number; top: string | null; lifted: boolean };
  deck: { count: number; lifted: boolean };
  inPlay: SeatCard[];
  hand: SeatBack[];
}

/** What a partner is reading, in their box: a room's options with their odds, or an enemy's card. */
export interface Reading {
  kind: "location" | "enemy";
  /** The room's cell, or the enemy's card, for the stage. */
  cell: string;
  defId: string | null;
  name: string;
  rows: { label: string; side: OptionSide }[];
}

/**
 * The rogues the game is on that this player doesn't hold, in seat order: the
 * ones the prompt asks, or while the rules play a step of their own, the rogue
 * whose roll or whose turn it is. None during the opening hands, which everyone settles at
 * once.
 */
export function tableRogues(scene: Scene): RogueId[] {
  const { state, seats } = scene;
  const prompt = state.pending;
  if (prompt?.kind === "mulligan") return [];
  // Dice being watched are the tester's, whoever's turn it is.
  const rolled = scene.step?.events.find((e) => e.type === "rolled");
  const acting = rolled?.type === "rolled" ? rolled.test.rogue : state.activeRogue;
  const on = prompt ? prompt.players : acting ? [acting] : [];
  return state.rogues
    .filter((r) => on.includes(r.id) && !seats.includes(r.id) && r.status === "active")
    .map((r) => r.id);
}

export function tableData(scene: Scene): TableSeat[] {
  const { state } = scene;
  const prompt = state.pending;
  return tableRogues(scene).map((id) => {
    const r = state.rogues.find((x) => x.id === id);
    if (!r) throw new Error(`No rogue ${id}`);
    const on = scene.attention?.[id]?.on;
    const target = on?.target;
    const onCard = (uid: number) => target?.kind === "card" && target.card === uid;
    const discard = shownDiscard(scene, id);
    const top = discard.at(-1);
    const ability: SeatCard[] = getRogueDef(r.defId).beforeOwnTest
      ? [
          {
            key: "ability",
            uid: null,
            defId: null,
            usesLeft: null,
            exhausted: false,
            held: null,
            lifted: target?.kind === "ability",
          },
        ]
      : [];
    return {
      who: rogueBadge(r),
      asked: prompt !== null && prompt.kind !== "action" && prompt.players.includes(id),
      gear: r.gear,
      held: heldOf(scene.held, id),
      actionsLeft: state.activeRogue === id ? r.actionsLeft : null,
      discard: {
        count: discard.length,
        top: top === undefined ? null : (state.cards[top]?.defId ?? null),
        lifted: target?.kind === "pile" && target.pile === "discard",
      },
      deck: { count: r.deck.length, lifted: target?.kind === "pile" && target.pile === "deck" },
      inPlay: [
        ...ability,
        ...r.inPlay.map((c) => ({
          key: String(c.uid),
          uid: c.uid,
          defId: state.cards[c.uid]?.defId ?? null,
          usesLeft: c.usesLeft,
          exhausted: c.exhausted,
          held: heldItem(scene.held, c.uid),
          lifted: onCard(c.uid),
        })),
      ],
      hand: r.hand.map((uid) => ({
        key: String(uid),
        uid,
        lifted: onCard(uid),
        menu: onCard(uid) && on?.how === "menu",
      })),
    };
  });
}

/**
 * What the one partner the game is on is reading: the room whose menu they
 * have open, with what it offers them, or the enemy they're pointing at.
 * Null while anything else is being resolved, or they're on nothing to read.
 */
export function readingData(scene: Scene, table: TableSeat[]): Reading | null {
  const { state } = scene;
  const seat = table[0];
  if (table.length !== 1 || !seat || state.pending?.kind !== "action") return null;
  const on = scene.attention?.[seat.who.id]?.on;
  if (!on) return null;
  const target = on.target;
  if (target.kind === "location" && on.how === "menu") {
    const room = state.locations.find((l) => l.cell === target.cell);
    if (!room) return null;
    const prompt = { ...state.pending, options: [...(scene.others ?? [])] };
    const options = cellOptions(state, prompt, target.cell).filter((o) => o.player === seat.who.id);
    return {
      kind: "location",
      cell: target.cell,
      defId: null,
      name: shownSide(room).name,
      rows: options.map((o) => ({ label: o.label, side: optionSide(o, scene.previews(o)) })),
    };
  }
  if (target.kind === "enemy") {
    const def = getCardDef(target.defId);
    if (def.category !== "enemy") return null;
    const enemy = state.enemies.find((e) => e.location === target.cell && e.defId === target.defId);
    return {
      kind: "enemy",
      cell: target.cell,
      defId: target.defId,
      name: def.name,
      rows: [
        { label: "Defense", side: plain(String(def.defense)) },
        { label: "Awareness", side: plain(String(def.awareness)) },
        { label: "Damage", side: plain(String(def.damage)) },
        {
          label: "Health",
          side: plain(enemy ? `${def.health(state) - enemy.damage} of ${def.health(state)}` : ""),
        },
      ],
    };
  }
  return null;
}

/** A row's side that is only words. */
function plain(text: string): OptionSide {
  return { text, odds: null };
}

function AbilityFace({ who }: { who: RogueBadge }) {
  return (
    <span className="r-face" data-size="hand" data-class={who.classes[0]}>
      <span className="r-face-art r-face-art-rogue">
        <RogueToken who={who} size="stage" />
      </span>
    </span>
  );
}

/** One partner's side of the table, small: the band's order, left to right. */
export function SeatView({ seat, compact }: { seat: TableSeat; compact: boolean }) {
  const name = seat.who.name;
  return (
    <section
      className="r-seat"
      data-asked={seat.asked}
      data-compact={compact}
      aria-label={`${name}'s side of the table`}
    >
      <span className="r-seat-who" data-details={detailsKey.rogue(seat.who.id)}>
        <RogueToken who={seat.who} size="thumb" />
        <span
          className="r-seat-gear"
          data-motion={anchor.gear(seat.who.id)}
          role="img"
          aria-label={gearWords(seat)}
        >
          <GearCount gear={seat.gear} held={seat.held.gear} />
        </span>
        {seat.actionsLeft !== null && (
          <span
            className="r-seat-pips"
            data-motion={anchor.actions(seat.who.id)}
            role="img"
            aria-label={`${seat.actionsLeft + seat.held.actions} of ${ACTIONS} actions left${heldWords(seat.held.actions)}`}
          >
            <ActionPips
              className="r-frame-pip"
              left={seat.actionsLeft ?? 0}
              held={seat.held.actions}
            />
          </span>
        )}
      </span>
      {!compact && (
        <span
          className="r-seat-pile"
          data-pile="discard"
          data-motion={anchor.discard(seat.who.id)}
          data-empty={seat.discard.count === 0}
          data-lifted={seat.discard.lifted}
          data-details={detailsKey.pile(seat.who.id, "discard")}
          role="img"
          aria-label={`${name}'s discard pile: ${seat.discard.count}`}
        >
          {seat.discard.top && <CardFace defId={seat.discard.top} size="hand" />}
          <span className="r-seat-count">{seat.discard.count}</span>
        </span>
      )}
      <span className="r-seat-cards">
        {seat.inPlay.map((c) => (
          <span
            key={c.key}
            className="r-seat-card"
            data-details={c.defId === null ? detailsKey.rogue(seat.who.id) : detailsKey.card(c.key)}
            data-motion={c.uid === null ? undefined : anchor.card(c.uid)}
            data-lifted={c.lifted}
            data-exhausted={c.exhausted && !c.held?.exhausts}
            data-held={c.held !== null}
          >
            {c.defId === null ? (
              <AbilityFace who={seat.who} />
            ) : (
              <CardFace
                defId={c.defId}
                size="hand"
                item={{
                  ...(c.uid !== null && { uid: c.uid }),
                  usesLeft: c.usesLeft,
                  exhausted: c.exhausted,
                  held: c.held,
                }}
              />
            )}
          </span>
        ))}
      </span>
      <span className="r-seat-divider" aria-hidden="true" />
      <span
        className="r-seat-hand"
        data-details={detailsKey.pile(seat.who.id, "hand")}
        role="img"
        aria-label={`${name}'s hand: ${seat.hand.length}`}
      >
        {seat.hand.map((h) => (
          <span
            key={h.key}
            className="r-seat-back"
            data-motion={anchor.card(h.uid)}
            data-back=""
            data-lifted={h.lifted}
            data-menu={h.menu}
          >
            <img src={cardBackUrl} alt="" draggable={false} />
          </span>
        ))}
      </span>
      {!compact && (
        <span
          className="r-seat-pile"
          data-pile="deck"
          data-motion={anchor.deck(seat.who.id)}
          data-empty={seat.deck.count === 0}
          data-lifted={seat.deck.lifted}
          data-details={detailsKey.pile(seat.who.id, "deck")}
          role="img"
          aria-label={`${name}'s deck: ${seat.deck.count}`}
        >
          <img src={cardBackUrl} alt="" draggable={false} />
          <span className="r-seat-count">{seat.deck.count}</span>
        </span>
      )}
    </section>
  );
}

/** The partners the game is on, side by side across the box. */
export function TableView({ table }: { table: TableSeat[] }) {
  return (
    <div className="r-now-table" data-count={table.length}>
      {table.map((seat) => (
        <SeatView key={seat.who.id} seat={seat} compact={table.length > 1} />
      ))}
    </div>
  );
}

/** What a partner is reading, in the box's lower part: a heading, then each row and its side. */
export function ReadingView({ reading }: { reading: Reading }) {
  return (
    <div className="r-reading">
      <div className="r-reading-name">{reading.name}</div>
      {reading.rows.map((row) => (
        <div key={row.label} className="r-reading-row">
          <span>{row.label}</span>
          <span className="r-reading-side">
            <OptionSideView side={row.side} />
          </span>
        </div>
      ))}
    </div>
  );
}
