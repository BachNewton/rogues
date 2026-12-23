/**
 * A card face, full-art: the card's icon fills the face, the name sits on a
 * darkened top edge and the cost and type (and, when large, the rules) on a
 * darkened bottom edge, with the class colour as the card's edge. One face, in
 * two sizes: "hand" (no rules: in hand, in play and on the "now" box's stage)
 * and "large" (with rules: the card's menu, a pile's list and a details
 * card); plus "thumb", the art alone, for a boost's row in the "now"
 * box.
 */
import {
  type CardDef,
  type EnemyVitals,
  getCardDef,
  type InPlayCard,
  type Uid,
} from "@rogues/engine";
import { CLASS_NAMES } from "../game/describe.ts";
import { type HeldItem, markAt } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { cardIcon } from "./cardArt.ts";
import { Glyph } from "./Glyph.tsx";
import { type RogueBadge, RogueToken } from "./RogueBadge.tsx";

export type CardSize = "hand" | "large";

/**
 * Where the long words in card names may break, with a hyphen, when a name is
 * too narrow for them: a name wraps, it's never cut off. (The browser's own
 * hyphenation isn't there on every system, so the breaks are given.) A test
 * checks every long word in a card name is here.
 */
const BREAKS: Record<string, string> = {
  According: "Ac-cord-ing",
  Chokehold: "Choke-hold",
  Crossbow: "Cross-bow",
  Encumbered: "En-cum-bered",
  Grasping: "Grasp-ing",
  Heightened: "Height-ened",
  Imperial: "Im-pe-ri-al",
  Invisibility: "In-vis-i-bil-i-ty",
  Lockpicks: "Lock-picks",
  Masterstroke: "Master-stroke",
  Official: "Of-fi-cial",
  Pressure: "Pres-sure",
  Security: "Se-cu-ri-ty",
  Servitor: "Ser-vi-tor",
  Skillful: "Skill-ful",
  Sonoscope: "Sono-scope",
  Transmutation: "Trans-mu-ta-tion",
};

/** A card's name with soft hyphens where its long words may break. */
export function breakableName(name: string): string {
  return name.replace(/[A-Za-z']+/g, (word) => BREAKS[word]?.replaceAll("-", "­") ?? word);
}

/** The words in a name too long to fit a card's narrowest name area whole, with no break given. */
export function unbreakableWords(name: string): string[] {
  return (name.match(/[A-Za-z']+/g) ?? []).filter(
    (w) => w.replace("'", "").length >= 9 && !BREAKS[w],
  );
}

function typeLine(def: CardDef, withClass: boolean): string {
  if (def.category === "enemy") return "Enemy";
  if (def.category === "danger") return def.subtype;
  const timing = def.fast ? "Fast" : def.action ? "Action" : null;
  const parts = [
    withClass ? CLASS_NAMES[def.cardClass] : null,
    timing ?? (def.type === "item" ? "Item" : "Ally"),
    def.subtype,
    withClass && def.uses !== null ? `${def.uses} uses` : null,
  ];
  return parts.filter(Boolean).join(" · ");
}

/**
 * What a card's face says. A player card's timing is on its type line, so it
 * isn't said again; an injury is put into play by the engine, so its card says
 * only what it does there.
 */
function rulesText(def: CardDef): string {
  if (def.category === "player") return def.text.replace(/^(Fast|Action)\. /, "");
  return def.text.replace(/^Injury — Put [^.]+ into play\. /, "");
}

function Art({ def }: { def: CardDef }) {
  const icon = cardIcon(def.id);
  const mask = icon ? `url("${icon}")` : undefined;
  return (
    <span className="r-face-art">
      {mask && <span className="r-face-icon" style={{ maskImage: mask, WebkitMaskImage: mask }} />}
    </span>
  );
}

function Uses({ left, held, of }: { left: number; held: number; of: number }) {
  return (
    <span className="r-face-uses">
      {Array.from({ length: Math.max(left + held, of) }, (_, n) => n).map((i) => (
        <span key={i} className="r-face-pip" data-on={markAt(i, left, held)} />
      ))}
    </span>
  );
}

/** A card's art alone, small: a boost in the "now" box. */
export function CardThumb({ defId }: { defId: string }) {
  const def = getCardDef(defId);
  const cardClass = def.category === "player" ? def.cardClass : "neutral";
  return (
    <span className="r-face" data-size="thumb" data-class={cardClass} aria-hidden="true">
      <Art def={def} />
    </span>
  );
}

/** A card in play's marks: its uses left and whether it's exhausted, with what of that is only held (`heldCosts`). */
export type ItemMarks = Pick<InPlayCard, "usesLeft" | "exhausted"> & {
  /** The card, when it is one in play on screen: its marks are named for motion. */
  uid?: Uid;
  held?: HeldItem | null;
};

export function CardFace({
  defId,
  size,
  item,
  enemy,
}: {
  /** The card's definition id (`state.cards[uid].defId`). */
  defId: string;
  size: CardSize;
  /**
   * For a card in play: its uses and whether it's exhausted. A card in play
   * has no cost on its face, since it's paid; its details card still shows it.
   */
  item?: ItemMarks;
  /** For an enemy in play: its health now, shown with its numbers when large. */
  enemy?: EnemyVitals;
}) {
  const def = getCardDef(defId);
  const cardClass = def.category === "player" ? def.cardClass : "neutral";
  const cost = def.category === "player" ? def.cost : null;

  const uses = def.category === "player" ? def.uses : null;
  const showUses = item?.usesLeft != null && uses !== null;

  return (
    <span className="r-face" data-size={size} data-class={cardClass}>
      <Art def={def} />
      <span className="r-face-head">
        <span className="r-face-name">{breakableName(def.name)}</span>
      </span>
      <span className="r-face-foot">
        <span className="r-face-line">
          <span className="r-face-type">{typeLine(def, size === "large")}</span>
        </span>
        {(showUses || item?.exhausted) && (
          <span
            className="r-face-marks"
            data-motion={item?.uid === undefined ? undefined : anchor.uses(item.uid)}
          >
            {showUses && (
              <Uses left={item?.usesLeft ?? 0} held={item?.held?.uses ?? 0} of={uses ?? 0} />
            )}
            {item?.exhausted && (
              <span className="r-face-recharge" data-held={item.held?.exhausts}>
                <Glyph name="recharge" />
              </span>
            )}
          </span>
        )}
        {size === "large" && def.category === "enemy" && (
          <span className="r-face-stats">
            <Stat label="Defense" value={def.defense} />
            <Stat label="Awareness" value={def.awareness} />
            <Stat label="Damage" value={def.damage} />
            <Stat
              label="Health"
              value={enemy ? `${enemy.health}/${enemy.maxHealth}` : null}
              hurt={enemy !== undefined && enemy.health < enemy.maxHealth}
            />
          </span>
        )}
        {size === "large" && rulesText(def) && (
          <span className="r-face-rules">{rulesText(def)}</span>
        )}
      </span>
      {cost !== null && !item && (
        <span className="r-face-cost" role="img" aria-label={`Costs ${cost} gear`}>
          {cost}
        </span>
      )}
    </span>
  );
}

/** One of an enemy's numbers, large, over its name. Health needs the game, so a bare face has none. */
function Stat({
  label,
  value,
  hurt = false,
}: {
  label: string;
  value: number | string | null;
  hurt?: boolean;
}) {
  if (value === null) return null;
  return (
    <span className="r-face-stat" data-hurt={hurt}>
      <span className="r-face-stat-value">{value}</span>
      <span className="r-face-stat-label">{label}</span>
    </span>
  );
}

/** A card's refusal: the reason it just refused to be played, and when (each new one remounts). */
export interface Refusal {
  text: string;
  at: number;
}

/** The reason a card just refused to be played, beside it for a moment. */
export function RefusalNote({ refusal }: { refusal: Refusal | null }) {
  if (!refusal) return null;
  return (
    <span key={refusal.at} className="r-card-refusal" role="status">
      {refusal.text}
    </span>
  );
}

/** A rogue's own ability as a card, in the size of one in play: their token where a card's art would be. */
export function AbilityFace({ who }: { who: RogueBadge }) {
  return (
    <span className="r-face" data-size="hand" data-class={who.classes[0]}>
      <span className="r-face-art r-face-art-rogue">
        <RogueToken who={who} size="stage" />
      </span>
      <span className="r-face-head">
        <span className="r-face-name">{who.name}</span>
      </span>
      <span className="r-face-foot">
        <span className="r-face-line">
          <span className="r-face-type">Ability</span>
        </span>
      </span>
    </span>
  );
}
