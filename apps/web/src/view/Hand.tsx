/**
 * The hand's view: the rogue on screen's cards, each in its state from the
 * engine (ready, waiting with a marker for what it waits for, or blocked), with
 * the peek over the hovered or focused card. A pure view: it draws only its
 * props, which `handData` derives from a scene; what pressing a card does comes
 * from `cardEvents`.
 */
import {
  type CardState,
  type CardStatus,
  getCardDef,
  type RogueState,
  type Uid,
} from "@rogues/engine";
import { reasonLine, statesByCard } from "../game/cardStatus.ts";
import { rogueName } from "../game/describe.ts";
import { choiceFor } from "../ui/menuModel.ts";
import { CardFace, Peek, type Refusal, RefusalNote } from "./Card.tsx";
import { Glyph, type GlyphName, waitingGlyph } from "./Glyph.tsx";
import type { Scene } from "./scene.ts";

/** A card's look, wherever it is (hand or table): its state, its reason, and the cursor and menu on it. */
export interface CardLook {
  uid: Uid;
  defId: string;
  name: string;
  /** From the engine's card states; ready too when the pending choice picks it. Undefined for a card with no state. */
  state: CardStatus["status"] | undefined;
  /** The card's reason line, its description for screen readers. */
  description: string | undefined;
  /** What its peek says under it: the reason, for waiting and blocked cards (and every card in detail mode). */
  note: string | null;
  /** Its menu is open. */
  selected: boolean;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
  /** It just refused to be played. */
  refusal: Refusal | null;
}

export interface HandCard extends CardLook {
  /** For a waiting card, the icon for what it waits for. */
  waiting: GlyphName | null;
  /** It's being dragged. */
  lifted: boolean;
}

export interface HandData {
  /** Whose hand it is. */
  owner: string;
  cards: HandCard[];
  /** The card being dragged, under the pointer. */
  ghost: { defId: string; x: number; y: number } | null;
}

/** What a card's peek says about its state: the reason, for waiting and blocked cards (and every card in detail mode). */
function noteFor(card: CardState | undefined, detail: boolean): string | null {
  if (!card || (card.status === "ready" && !detail)) return null;
  return reasonLine(card, detail);
}

/** How a card in a rogue's hand or on their table looks in a scene. */
export function cardLook(
  { state, ui }: Scene,
  states: Map<Uid, CardState>,
  uid: Uid,
  zone: "hand" | "table",
  index: number,
): CardLook {
  const card = states.get(uid);
  const defId = state.cards[uid]?.defId ?? "";
  return {
    uid,
    defId,
    name: defId ? getCardDef(defId).name : "",
    state: choiceFor(state, uid) ? "ready" : card?.status,
    description: card ? reasonLine(card, ui.detailMode) : undefined,
    note: noteFor(card, ui.detailMode),
    selected: ui.menu?.kind === "card" && ui.menu.uid === uid,
    cursor:
      ui.cursorVisible &&
      ui.cursor.zone === zone &&
      "index" in ui.cursor &&
      ui.cursor.index === index,
    refusal: ui.refusal?.uid === uid ? { text: ui.refusal.text, at: ui.refusal.at } : null,
  };
}

/** The hand of `rogue` in a scene; `ghost` is the card being dragged, if one is. */
export function handData(
  scene: Scene,
  rogue: RogueState,
  ghost: { uid: Uid; x: number; y: number } | null = null,
): HandData {
  const states = statesByCard(scene.state, rogue.id);
  return {
    owner: rogueName(rogue),
    cards: rogue.hand.map((uid, i) => {
      const card = states.get(uid);
      return {
        ...cardLook(scene, states, uid, "hand", i),
        waiting: card?.status === "waiting" ? waitingGlyph(card.waitingFor) : null,
        lifted: ghost?.uid === uid,
      };
    }),
    ghost: ghost ? { defId: scene.state.cards[ghost.uid]?.defId ?? "", ...ghost } : null,
  };
}

/** What pressing, dragging or opening a card does, for the live game; none in isolation. */
export type CardEvents = (
  uid: Uid,
) => Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "type" | "className" | "style">;

export function HandView({ hand, cardEvents }: { hand: HandData; cardEvents?: CardEvents }) {
  return (
    <>
      <section
        className="r-hand"
        data-dragging={hand.ghost !== null}
        aria-label={`${hand.owner}'s hand`}
        style={{ "--n": Math.max(1, hand.cards.length) } as React.CSSProperties}
      >
        {hand.cards.map((card, i) => (
          <button
            type="button"
            key={card.uid}
            className="r-card"
            style={{ "--i": i } as React.CSSProperties}
            data-uid={card.uid}
            data-size="hand"
            data-state={card.state}
            data-lifted={card.lifted}
            data-selected={card.selected}
            data-cursor={card.cursor}
            aria-label={card.name}
            aria-description={card.description}
            {...cardEvents?.(card.uid)}
          >
            <CardFace defId={card.defId} size="hand" />
            {card.waiting && (
              // The full sentence is the card's description, and its peek's note.
              <span className="r-card-wait" aria-hidden="true">
                <Glyph name={card.waiting} />
              </span>
            )}
            <Peek defId={card.defId} note={card.note} />
            <RefusalNote refusal={card.refusal} />
          </button>
        ))}
      </section>
      {hand.ghost && (
        <div className="r-ghost" style={{ left: hand.ghost.x, top: hand.ghost.y }}>
          <CardFace defId={hand.ghost.defId} size="hand" />
        </div>
      )}
    </>
  );
}
