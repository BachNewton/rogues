/**
 * A card face, full-art: the card's icon fills the face, the name sits on a
 * darkened top edge and the cost and type (and, when large, the rules) on a
 * darkened bottom edge, with the class colour as the card's edge. One face, in
 * two sizes: "hand" (no rules: in hand, in play and on the "now" box's stage)
 * and "large" (with rules: the card's menu, a pile's list and the peek over a
 * hovered card); plus "thumb", the art alone, for a boost's row in the "now"
 * box.
 */
import { type CardDef, getCardDef, type InPlayCard } from "@rogues/engine";
import { CLASS_NAMES } from "../game/describe.ts";
import type { Odds } from "../game/odds.ts";
import { cardIcon } from "./cardArt.ts";
import { Glyph } from "./Glyph.tsx";
import type { Area } from "./geometry.ts";
import { OddsMark } from "./Odds.tsx";
import type { EnemyMarks } from "./Room.tsx";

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
  Lockpicks: "Lock-picks",
  Masterstroke: "Master-stroke",
  Official: "Of-fi-cial",
  Pressure: "Pres-sure",
  Security: "Se-cu-ri-ty",
  Servitor: "Ser-vi-tor",
  Skillful: "Skill-ful",
  Sonoscope: "Sono-scope",
  Spycraft: "Spy-craft",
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

function rulesText(def: CardDef): string {
  return def.category === "player" ? def.text.replace(/^(Fast|Action)\. /, "") : def.text;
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

function Uses({ left, of }: { left: number; of: number }) {
  return (
    <span className="r-face-uses" title={`${left} of ${of} uses left`}>
      {Array.from({ length: Math.max(left, of) }, (_, n) => n).map((i) => (
        <span key={i} className="r-face-pip" data-on={i < left} />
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

/** A card in play's marks: its uses left and whether it's exhausted. */
export type ItemMarks = Pick<InPlayCard, "usesLeft" | "exhausted">;

export function CardFace({
  defId,
  size,
  item,
  enemy,
  odds = null,
}: {
  /** The card's definition id (`state.cards[uid].defId`). */
  defId: string;
  size: CardSize;
  /**
   * For a card in play: its uses and whether it's exhausted. A card in play
   * has no cost on its face, since it's paid; its peek still shows it.
   */
  item?: ItemMarks;
  /** For an enemy in play: its health now, shown with its numbers when large. */
  enemy?: EnemyMarks;
  /** What using it now would do to a roll, along its foot. */
  odds?: Odds | null;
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
          <span className="r-face-marks">
            {showUses && <Uses left={item?.usesLeft ?? 0} of={uses ?? 0} />}
            {item?.exhausted && (
              <span className="r-face-recharge" title="Exhausted: readies at the next Refresh">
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
        <OddsMark odds={odds} />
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

/**
 * An enemy's card shown large beside its token on the map, while the token is
 * hovered: its numbers, its health now and its rules. Drawn on screen, not on
 * the map, so it reads the same at any zoom, and kept inside the map's free
 * area where it fits there.
 */
export function EnemyPeek({
  enemy,
  count,
  at,
  within,
}: {
  enemy: EnemyMarks;
  /** How many identical enemies the token stands for. */
  count: number;
  /** The token's place on screen. */
  at: { left: number; top: number; right: number; bottom: number };
  /** The part of the screen to keep inside: the map's free area. */
  within: Area;
}) {
  // The large face's size (190 × 266), as the stylesheet sets it.
  const w = 190;
  const h = 266;
  const gap = 10;
  // Beside the token, on whichever side has room, and kept inside the area.
  const right = within.x + within.width;
  const bottom = within.y + within.height;
  const left = at.right + gap + w <= right - 8 ? at.right + gap : at.left - gap - w;
  const top = Math.max(
    within.y + 8,
    Math.min(at.top + (at.bottom - at.top) / 2 - h / 2, bottom - h - 8),
  );
  return (
    <span
      className="r-enemy-peek"
      style={{ left: Math.max(within.x + 8, left), top }}
      aria-hidden="true"
    >
      <CardFace defId={enemy.defId} size="large" enemy={enemy} />
      {count > 1 && <span className="r-card-note">{count} of these here</span>}
    </span>
  );
}

/** The card shown large over a hovered or focused card, with the rules and its state's reason. */
export function Peek({ defId, note }: { defId: string; note: string | null }) {
  return (
    <span className="r-card-peek" aria-hidden="true">
      <CardFace defId={defId} size="large" />
      {note && <span className="r-card-note">{note}</span>}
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
