/**
 * A rogue's menu, opened from their party frame: what the frame doesn't show
 * (their classes, stats and ability, and what each injury does), and what can
 * be done from it. Health, gear, status and turn stay on the frame alone. A pure view: it
 * draws only its props, which `rogueMenuData` derives from a scene.
 */
import {
  getCardDef,
  getRogueDef,
  injuriesOf,
  type RogueId,
  STATS,
  type Stat,
} from "@rogues/engine";
import { canView } from "../game/describe.ts";
import { Glyph } from "./Glyph.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** A stat's name for people. */
const STAT_NAMES: Record<Stat, string> = {
  might: "Might",
  dexterity: "Dexterity",
  agility: "Agility",
  will: "Will",
};
/** Pips under each stat's icon: stats run 1 to 3 today, and a pip more fits. */
const STAT_PIPS = 4;

/** A class's name for people: "mastermind" → "Mastermind". */
function className(c: string): string {
  return c[0]?.toUpperCase() + c.slice(1);
}

/** The four stats, each its icon over a pip per point; the number in its tooltip and its name for screen readers. */
export function StatsView({ stats }: { stats: Record<Stat, number> }) {
  return (
    <span className="r-stats">
      {STATS.map((stat) => {
        const value = stats[stat];
        const label = `${STAT_NAMES[stat]} ${value}`;
        return (
          <span key={stat} className="r-stat" role="img" title={label} aria-label={label}>
            <Glyph name={stat} />
            <span className="r-stat-pips" aria-hidden="true">
              {Array.from({ length: Math.max(STAT_PIPS, value) }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
                <span key={i} className="r-stat-pip" data-on={i < value} />
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

export interface RogueMenuData {
  badge: RogueBadge;
  /** Dead or escaped rogues are greyed, as on their frame. */
  status: "active" | "dead" | "escaped";
  title: string;
  /** "Mastermind / Brute". */
  classes: string;
  /** Its frame's place in the party, so the menu sits beside it. */
  slot: number;
  stats: Record<Stat, number>;
  ability: string;
  /** Each injury in play, with what it does now that it's in play. */
  injuries: { name: string; text: string }[];
  /** Bringing this rogue on screen, for one the player holds: with the key that does it in one press ([ or ]), if one does. */
  switchTo: { key: string | null } | null;
  /** Centring the map on the rogue: they're on it. */
  showOnMap: boolean;
}

/** What a rogue's menu can do, in its order: the arrow keys and the d-pad step through these. */
export type RogueMenuAction = "switch" | "showOnMap";

export function rogueMenuActions(menu: RogueMenuData): RogueMenuAction[] {
  return [
    ...(menu.switchTo ? (["switch"] as const) : []),
    ...(menu.showOnMap ? (["showOnMap"] as const) : []),
  ];
}

export function rogueMenuData(
  { state, ui, seats }: Scene,
  rogue: RogueId,
  viewed: RogueId | null,
): RogueMenuData | null {
  const slot = state.rogues.findIndex((r) => r.id === rogue);
  const r = state.rogues[slot];
  if (!r) return null;
  const def = getRogueDef(r.defId);
  let switchTo: RogueMenuData["switchTo"] = null;
  if (r.id !== viewed && canView(state, seats, r.id)) {
    // As [ and ] step: through the rogues that can come on screen, in seat order.
    const ids = state.rogues
      .filter((x) => x.id === viewed || canView(state, seats, x.id))
      .map((x) => x.id);
    const from = viewed ? ids.indexOf(viewed) : -1;
    const keyboard = ui.device === "keyboard" || ui.device === "mouse";
    const at = (step: number) => ids[(from + step + ids.length) % ids.length];
    const key = !keyboard || from < 0 ? null : at(1) === r.id ? "]" : at(-1) === r.id ? "[" : null;
    switchTo = { key };
  }
  return {
    badge: rogueBadge(r),
    status: r.status,
    title: def.title,
    classes: def.classes.map(className).join(" / "),
    slot,
    stats: def.stats,
    ability: def.ability,
    injuries:
      r.status === "active"
        ? injuriesOf(state, r.id).map((c) => {
            const card = state.cards[c.uid];
            const cardDef = card ? getCardDef(card.defId) : null;
            // The engine already put it into play: say only what it does now.
            const text = (cardDef?.text ?? "").replace(/^Injury — Put [^.]+ into play\. /, "");
            return { name: cardDef?.name ?? "Injury", text };
          })
        : [],
    switchTo,
    showOnMap: r.location !== null,
  };
}

/** Beside the rogue's frame, in the party. */
export function RogueMenuView({
  menu,
  focused = null,
  onSwitch,
  onShowOnMap,
}: {
  menu: RogueMenuData;
  /** The action the keyboard or gamepad cursor is on, when it's on one. */
  focused?: RogueMenuAction | null;
  onSwitch?: () => void;
  onShowOnMap?: () => void;
}) {
  return (
    <div
      className="r-menu r-panel r-rogue-menu"
      data-kind="rogue"
      data-status={menu.status}
      role="menu"
      aria-label={menu.badge.name}
      style={{ "--slot": menu.slot } as React.CSSProperties}
    >
      <div className="r-menu-head">
        <span className="r-menu-title">
          <RogueName who={menu.badge} />
          <span className="r-rogue-menu-title">{menu.title}</span>
        </span>
        <span className="r-muted">{menu.classes}</span>
        <StatsView stats={menu.stats} />
        <span className="r-menu-text">{menu.ability}</span>
        {menu.injuries.map((injury, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two copies of one injury share a name
          <span key={i} className="r-menu-text r-rogue-menu-mark" data-kind="injury">
            <span className="r-rogue-menu-icon">
              <Glyph name="injury" />
            </span>
            <span>
              <strong>{injury.name}.</strong> {injury.text}
            </span>
          </span>
        ))}
      </div>
      {menu.switchTo && (
        <button
          type="button"
          className="r-option"
          data-focused={focused === "switch"}
          onClick={() => onSwitch?.()}
        >
          <span>Switch to {menu.badge.name}</span>
          {menu.switchTo.key && <span className="r-key">{menu.switchTo.key}</span>}
        </button>
      )}
      {menu.showOnMap && (
        <button
          type="button"
          className="r-option"
          data-focused={focused === "showOnMap"}
          onClick={() => onShowOnMap?.()}
        >
          <span>Show on map</span>
        </button>
      )}
    </div>
  );
}
