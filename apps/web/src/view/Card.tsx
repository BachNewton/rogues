/**
 * A card: anything in the game that is one (events, items, allies, enemies,
 * dangers, rooms, rogues, a rogue's ability), in the game's two card layouts and no
 * others. "mini" is a card as it lies in play: its art, its name, what it is,
 * and the numbers you play by. "full" is the same card to be read: its words,
 * its rules and everything else about it. Each part keeps its place from one
 * to the other: what it costs over the top left corner, its Defense over the
 * top right, its art, its name under that, then a line with what it is at the
 * left and what it asks for or has left at the right.
 *
 * Neither size ever changes: a crowded row overlaps its cards. A card's art
 * alone, small, is a picture and not a card (`CardThumb`).
 */
import {
  type CardDef,
  type EnemyVitals,
  getCardDef,
  getRogueDef,
  type InPlayCard,
  type LocationDef,
  onRevealText,
  type RogueId,
  STATS,
  type Uid,
} from "@rogues/engine";
import type { ReactNode } from "react";
import { type HeldItem, heldItem, markAt } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { Chains } from "./Chains.tsx";
import { cardIcon, locationArt } from "./cardArt.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { type RogueBadge, RogueToken } from "./RogueBadge.tsx";
import { classLabel, STAT_NAMES } from "./RogueMenu.tsx";
import type { Scene } from "./scene.ts";

export type CardSize = "mini" | "full";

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

/**
 * What a card's rules say. That it's an event that costs an action is what
 * every card says by saying nothing, and that it's fast is on its edge; an
 * injury is put into play by the engine, so its card says only what it does
 * there.
 */
function rulesText(def: CardDef): string {
  if (def.category === "player") return def.text.replace(/^(Fast|Action)\. /, "");
  return def.text.replace(/^Injury — Put [^.]+ into play\. /, "");
}

/**
 * An ability's printed words as its card says them: what it costs first and in
 * short ("Action, 1 use"), then what it does. One with no cost has only words.
 */
export function abilityWords(text: string): { cost: string | null; does: string } {
  const opening =
    /^(?:Action: |As an action[,:]? (?:spend [^:.]{0,40}: |exhaust [^:.]{0,40}: )?|(?:spend|exhaust) [^:.]{0,40}: )/i.exec(
      text,
    )?.[0];
  if (!opening) return { cost: null, does: text };
  const said = opening.toLowerCase();
  const gear = /spend (\d+) gear/.exec(said)?.[1];
  const cost = [
    said.includes("action") && "Action",
    /spend a (use|charge)/.test(said) && "1 use",
    said.includes("exhaust") && "Exhaust",
    gear && `${gear} gear`,
  ].filter(Boolean);
  const rest = text.slice(opening.length);
  return { cost: cost.join(", "), does: rest.charAt(0).toUpperCase() + rest.slice(1) };
}

/** One paragraph of a card's rules: what it costs in bold, and any limit on it in small type under it. */
function Ability({ text }: { text: string }) {
  const { cost, does } = abilityWords(text);
  const lead = /^(On Reveal:|Ranged\.|Hunter, Retaliate\.)/.exec(does)?.[0] ?? "";
  const limit = /\([^)]*limit[^)]*\)$/i.exec(does)?.[0] ?? "";
  return (
    <span>
      {cost && <b>{cost}: </b>}
      {lead && <b>{lead}</b>}
      {does.slice(lead.length, does.length - limit.length)}
      {limit && <small>{limit.replace(/[()]/g, "")}</small>}
    </span>
  );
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

/** What a card's frame is coloured by: a player card's class, or what else it is. */
function toneOf(def: CardDef): string {
  return def.category === "player" ? def.cardClass : def.category;
}

/** A card in play's marks: its uses left and whether it's exhausted, with what of that is only held (`heldCosts`). */
export type ItemMarks = Pick<InPlayCard, "usesLeft" | "exhausted"> & {
  /** The card, when it is one in play on screen: its marks are named for motion. */
  uid?: Uid;
  held?: HeldItem | null;
};

/** A card in play's uses and whether it's exhausted; null for a card anywhere else. */
export function itemMarks(
  { state, held }: Pick<Scene, "state" | "held">,
  uid: Uid,
): ItemMarks | null {
  const item = state.rogues.flatMap((r) => r.inPlay).find((c) => c.uid === uid);
  return item
    ? { usesLeft: item.usesLeft, exhausted: item.exhausted, held: heldItem(held, uid) }
    : null;
}

/** What each kind of card puts in the layout's places. */
interface Face {
  name: string;
  tone: string;
  /** A second colour, for the right half of it: a rogue is of two classes. */
  tone2?: string;
  art: ReactNode;
  /** What it is, at the left of its type line: its icon, the word, and on a full card what kind of that. */
  kind: GlyphName;
  type: string;
  sub: string | null;
  cost: number | null;
  /** Costs no action. */
  fast: boolean;
  defense: number | null;
  /** What it asks for or has left, at the right of its type line. `word` is said only where there is room. */
  has: { glyph: GlyphName; text?: string; word?: string } | null;
  /** An enemy's or a rogue's numbers, by name, on a full card. */
  stats: { glyph: GlyphName; label: string; value: string | number; hurt?: boolean }[];
  /** Its rules, a paragraph each. */
  rules: string[];
}

const PLAIN: Pick<Face, "sub" | "cost" | "fast" | "defense" | "has" | "stats"> = {
  sub: null,
  cost: null,
  fast: false,
  defense: null,
  has: null,
  stats: [],
};

const PLAYER_TYPES = { event: "Event", item: "Item", ally: "Ally" } as const;

function cardFace(def: CardDef, inPlay: boolean, enemy: EnemyVitals | undefined): Face {
  const base = { ...PLAIN, name: def.name, tone: toneOf(def), art: <Art def={def} /> };
  if (def.category === "enemy") {
    const hurt = enemy !== undefined && enemy.health < enemy.maxHealth;
    const health = enemy && (hurt ? `${enemy.health}/${enemy.maxHealth}` : String(enemy.health));
    return {
      ...base,
      kind: "enemy",
      type: "Enemy",
      sub:
        [def.unique && "Unique", ...def.traits.filter((t) => t !== "Unique")]
          .filter(Boolean)
          .join(" ") || null,
      defense: def.defense,
      has: health ? { glyph: "damage", text: health } : null,
      stats: [
        { glyph: "awareness", label: "Awareness", value: def.awareness },
        { glyph: "attack", label: "Damage", value: def.damage },
        ...(health ? [{ glyph: "damage" as const, label: "Health", value: health, hurt }] : []),
      ],
      rules: [def.text],
    };
  }
  if (def.category === "danger") {
    return {
      ...base,
      kind: "danger",
      type: "Danger",
      sub: def.subtype,
      has: /test/i.test(def.text) ? { glyph: "test", word: "Test" } : null,
      rules: [rulesText(def)],
    };
  }
  const text = rulesText(def);
  return {
    ...base,
    kind: def.type,
    type: PLAYER_TYPES[def.type],
    // An ally's subtype is that it's an ally.
    sub: def.type === "ally" ? null : def.subtype,
    // One in play is paid for, and what it takes to use is in its rules.
    cost: inPlay ? null : def.cost,
    fast: !inPlay && def.fast !== undefined,
    // What it does, then its keyword.
    rules: def.ranged ? [text.replace(/^Ranged\. /, ""), "Ranged."] : [text],
  };
}

/** What a room's card says that changes in play: the locks left on it, and its Defense. */
export interface RoomNow {
  locks: number;
  defense: number;
}

function roomFace(def: LocationDef, now: RoomNow | undefined): Face {
  const art = locationArt(def.id);
  const printed = def.locks?.count ? def.locks : null;
  const locks = now ? (now.locks > 0 ? { count: now.locks, perRogue: false } : null) : printed;
  return {
    ...PLAIN,
    name: def.name,
    tone: "room",
    art: (
      <span className="r-face-art">
        {art && <img className="r-face-picture" src={art} alt="" draggable={false} />}
      </span>
    ),
    kind: "room",
    type: "Room",
    sub: def.type.replace(/ — Unrevealed$/, ""),
    defense: now?.defense ?? def.defense,
    has: locks && {
      glyph: "lock",
      text: String(locks.count),
      ...(locks.perRogue ? { word: "each" } : {}),
    },
    rules: [onRevealText(def) ?? "", def.text],
  };
}

function rogueFace(rogue: RogueId): Face {
  const def = getRogueDef(rogue);
  const [tone, tone2] = def.classes;
  const health = String(def.health);
  return {
    ...PLAIN,
    name: `${def.name}, ${def.title}`,
    tone,
    tone2,
    art: (
      <span className="r-face-art">
        <span className="r-face-art2" data-class={tone2} />
        <RogueToken who={{ defId: def.id, name: def.name }} size="stage" />
      </span>
    ),
    kind: "player",
    type: "Rogue",
    sub: def.classes.map(classLabel).join(" / "),
    has: { glyph: "damage", text: health },
    stats: [
      ...STATS.map((stat) => ({ glyph: stat, label: STAT_NAMES[stat], value: def.stats[stat] })),
      { glyph: "damage", label: "Health", value: health },
    ],
    rules: [def.ability],
  };
}

/** A rogue's uses of an item, a segment each, always as wide: a longer bar is more uses. */
function Uses({ left, held, of }: { left: number; held: number; of: number }) {
  return Array.from({ length: Math.max(left + held, of) }, (_, i) => i).map((i) => (
    <span key={i} className="r-face-use" data-on={markAt(i, left, held)} />
  ));
}

/** A card's art alone, small: a boost in the "now" box, a partner's card. One in play keeps its bar of uses. */
export function CardThumb({ defId, item }: { defId: string; item?: ItemMarks }) {
  const def = getCardDef(defId);
  const of = def.category === "player" ? def.uses : null;
  const left = item?.usesLeft ?? null;
  return (
    <span className="r-face" data-size="thumb" data-class={toneOf(def)} aria-hidden="true">
      <Art def={def} />
      {of !== null && left !== null && (
        <span
          className="r-face-uses"
          data-motion={item?.uid === undefined ? undefined : anchor.uses(item.uid)}
        >
          <Uses left={left} held={item?.held?.uses ?? 0} of={of} />
        </span>
      )}
    </span>
  );
}

/** A rogue's own ability, small: their token. */
export function AbilityThumb({ who }: { who: RogueBadge }) {
  return (
    <span
      className="r-face"
      data-size="thumb"
      data-class={who.classes[0] ?? "neutral"}
      aria-hidden="true"
    >
      <span className="r-face-art">
        <RogueToken who={who} size="thumb" />
      </span>
    </span>
  );
}

/** A card, by its definition id (`state.cards[uid].defId`). */
export function CardFace({
  defId,
  size,
  item,
  enemy,
  stopped = null,
}: {
  defId: string;
  size: CardSize;
  /** For a card in play: its uses and whether it's exhausted. */
  item?: ItemMarks;
  /** An enemy's health, which depends on the game. */
  enemy?: EnemyVitals;
  /** What in the game stops it being used, in words, when only that does: it is chained. */
  stopped?: string | null;
}) {
  const def = getCardDef(defId);
  const of = def.category === "player" ? def.uses : null;
  return (
    <Layout
      face={cardFace(def, item !== undefined, enemy)}
      size={size}
      uses={
        of === null || (item && item.usesLeft === null)
          ? null
          : { left: item?.usesLeft ?? of, held: item?.held?.uses ?? 0, of }
      }
      item={item}
      stopped={stopped}
    />
  );
}

/** A room as the card it is (on the map it's drawn as a room: `Room.tsx`). */
export function RoomFace({
  def,
  size,
  now,
}: {
  def: LocationDef;
  size: CardSize;
  /** For a room on the map: how it stands now. */
  now?: RoomNow;
}) {
  return <Layout face={roomFace(def, now)} size={size} />;
}

/** A rogue as a card, to be chosen by: all the engine's content has on them. */
export function RogueFace({ rogue, size }: { rogue: RogueId; size: CardSize }) {
  return <Layout face={rogueFace(rogue)} size={size} />;
}

/** A rogue's own ability as a card among their cards in play: their token where a card's art would be. */
export function AbilityFace({ who }: { who: RogueBadge }) {
  return (
    <Layout
      face={{
        ...PLAIN,
        name: who.name,
        tone: who.classes[0] ?? "neutral",
        art: (
          <span className="r-face-art">
            <RogueToken who={who} size="stage" />
          </span>
        ),
        kind: "player",
        type: "Ability",
        rules: [],
      }}
      size="mini"
    />
  );
}

function Layout({
  face,
  size,
  uses = null,
  item,
  stopped = null,
}: {
  face: Face;
  size: CardSize;
  uses?: { left: number; held: number; of: number } | null;
  item?: ItemMarks | undefined;
  stopped?: string | null;
}) {
  const full = size === "full";
  const { has } = face;
  // A mini has room for a name, not for a title ("Varick, the Prison Warden").
  const name = full ? face.name : (face.name.split(", ")[0] ?? face.name);
  const rules = face.rules.filter(Boolean);
  const inPlay = item?.uid !== undefined ? anchor.uses(item.uid) : undefined;
  return (
    <span
      className="r-face"
      data-size={size}
      data-class={face.tone}
      data-stopped={stopped !== null || undefined}
    >
      {face.art}
      {face.tone2 && <span className="r-face-edge2" data-class={face.tone2} />}
      {stopped !== null && <Chains on={size} />}
      <span className="r-face-head">
        <span className="r-face-name">{breakableName(name)}</span>
      </span>
      {face.fast && (
        <span className="r-face-fast" role="img" aria-label="Fast">
          <Glyph name="fast" />
          {full && "Fast"}
        </span>
      )}
      <span className="r-face-foot">
        <span className="r-face-line">
          <Glyph name={face.kind} />
          <span className="r-face-type">
            {full && face.sub ? `${face.type} · ${face.sub}` : face.type}
          </span>
          {item?.exhausted && (
            <span className="r-face-has" data-motion={inPlay}>
              <span className="r-face-recharge" data-on={item.held?.exhausts ? "held" : true}>
                <Glyph name="recharge" />
              </span>
              {full && "Exhausted"}
            </span>
          )}
          {has && !(full && face.stats.length > 0) && (
            <span className="r-face-has">
              <Glyph name={has.glyph} />
              {has.text}
              {full && has.word && ` ${has.word}`}
            </span>
          )}
        </span>
        {full && face.stats.length > 0 && (
          <span className="r-face-stats">
            {face.stats.map((s) => (
              <span key={s.label} className="r-face-stat" data-hurt={s.hurt ?? false}>
                <span className="r-face-stat-value">
                  <Glyph name={s.glyph} />
                  {s.value}
                </span>
                {s.label}
              </span>
            ))}
          </span>
        )}
        {full && stopped !== null && <span className="r-face-stopped">{stopped}</span>}
        {full && rules.length > 0 && (
          <span className="r-face-rules">
            {rules.map((text) => (
              <Ability key={text} text={text} />
            ))}
          </span>
        )}
        {full && uses && (
          <span className="r-face-left">
            {item ? `${uses.left + uses.held} of ${uses.of} uses` : `${uses.of} uses`}
          </span>
        )}
      </span>
      {uses && item && (
        <span className="r-face-uses" data-motion={inPlay}>
          <Uses {...uses} />
        </span>
      )}
      {face.cost !== null && (
        <span className="r-face-cost" role="img" aria-label={`Costs ${face.cost} gear`}>
          {face.cost}
        </span>
      )}
      {face.defense !== null && (
        <span className="r-face-defense" role="img" aria-label={`Defense ${face.defense}`}>
          <Glyph name="defense" />
          <b>{face.defense}</b>
        </span>
      )}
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
