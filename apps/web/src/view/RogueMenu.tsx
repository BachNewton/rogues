/**
 * A rogue's menu, opened from their frame in the round strip: what can be done
 * from it (bringing them on screen, finding them on the map). Who they are
 * (`RogueDetailsView`) is on their details card (`Details.tsx`), shown while
 * their frame or token is hovered. A pure view: it draws only its props, which
 * `rogueMenuData` derives from a scene.
 */
import {
  type GameState,
  getCardDef,
  getRogueDef,
  injuriesOf,
  type RogueId,
  type RogueState,
  STATS,
  type Stat,
} from "@rogues/engine";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { canView } from "../game/describe.ts";
import { freeArea } from "../ui/freeArea.ts";
import { Glyph } from "./Glyph.tsx";
import type { Bounds } from "./geometry.ts";
import { MenuItem } from "./kit.tsx";
import { hangWithin } from "./placing.ts";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene, SceneUi } from "./scene.ts";

/** A stat's name for people. */
export const STAT_NAMES: Record<Stat, string> = {
  might: "Might",
  dexterity: "Dexterity",
  agility: "Agility",
  mind: "Mind",
};
/** Pips under each stat's icon: stats run 1 to 3 today, and a pip more fits. */
const STAT_PIPS = 4;

/** A class's name for people: "mastermind" → "Mastermind". */
export function classLabel(c: string): string {
  return c[0]?.toUpperCase() + c.slice(1);
}

/** The four stats, each its icon over its name and a pip per point. */
export function StatsView({ stats }: { stats: Record<Stat, number> }) {
  return (
    <span className="r-stats">
      {STATS.map((stat) => {
        const value = stats[stat];
        const label = `${STAT_NAMES[stat]} ${value}`;
        return (
          <span key={stat} className="r-stat" role="img" aria-label={label}>
            <Glyph name={stat} />
            <span className="r-stat-name">{STAT_NAMES[stat]}</span>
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

/** Who a rogue is: the head of their details card. */
export interface RogueDetails {
  badge: RogueBadge;
  /** Dead or escaped rogues are greyed, as on their frame. */
  status: "active" | "dead" | "escaped";
  title: string;
  /** "Mastermind / Brute". */
  classes: string;
  stats: Record<Stat, number>;
  ability: string;
  /** Each injury in play, with what it does now that it's in play. */
  injuries: { name: string; text: string }[];
}

export function rogueDetails(state: GameState, r: RogueState): RogueDetails {
  const def = getRogueDef(r.defId);
  return {
    badge: rogueBadge(r),
    status: r.status,
    title: def.title,
    classes: def.classes.map(classLabel).join(" / "),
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
  };
}

export interface RogueMenuData extends Pick<RogueDetails, "badge" | "status"> {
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
  { state, seats, ui }: Pick<Scene, "state" | "seats"> & { ui: Pick<SceneUi, "device"> },
  rogue: RogueId,
  viewed: RogueId | null,
): RogueMenuData | null {
  const r = state.rogues.find((x) => x.id === rogue);
  if (!r) return null;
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
  return { badge: rogueBadge(r), status: r.status, switchTo, showOnMap: r.location !== null };
}

/**
 * Who a rogue is: their token, name and title, their classes, their four
 * stats, their ability and what each injury in play does. `children` sit under
 * the classes, for what their details card adds.
 */
export function RogueDetailsView({
  rogue,
  children,
}: {
  rogue: RogueDetails;
  children?: ReactNode;
}) {
  return (
    <div className="r-menu-head">
      <span className="r-menu-title">
        <RogueName who={rogue.badge} />
        <span className="r-rogue-menu-title">{rogue.title}</span>
      </span>
      <span className="r-muted">{rogue.classes}</span>
      {children}
      <StatsView stats={rogue.stats} />
      <span className="r-menu-text">{rogue.ability}</span>
      {rogue.injuries.map((injury, i) => (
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
  );
}

/**
 * Under the rogue's frame, in the round strip: from the step's left edge, or
 * further left where that would take it out of the map's free area and under
 * the "now" column.
 */
export function RogueMenuView({
  menu,
  focused = null,
  viewport,
  onSwitch,
  onShowOnMap,
}: {
  menu: RogueMenuData;
  /** The action the keyboard or gamepad cursor is on, when it's on one. */
  focused?: RogueMenuAction | null;
  /** The window, in the live game: the menu keeps to the free area in it. Unset, it stays at its step's edge. */
  viewport?: Bounds;
  onSwitch?: () => void;
  onShowOnMap?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(0);
  // Measured on every render: the step moves with the window and with the strip's other steps.
  useLayoutEffect(() => {
    const step = ref.current?.offsetParent?.getBoundingClientRect();
    if (!ref.current || !step || !viewport) return;
    setLeft(hangWithin(step.left, ref.current.offsetWidth, freeArea(viewport)) - step.left);
  });
  return (
    <div
      ref={ref}
      className="r-menu r-panel r-rogue-menu"
      style={{ left }}
      data-kind="rogue"
      data-status={menu.status}
      role="menu"
      aria-label={menu.badge.name}
    >
      <div className="r-menu-head">
        <span className="r-menu-title">
          <RogueName who={menu.badge} />
        </span>
      </div>
      {menu.switchTo && (
        <MenuItem
          focused={focused === "switch"}
          hint={menu.switchTo.key}
          onPress={() => onSwitch?.()}
        >
          Switch to {menu.badge.name}
        </MenuItem>
      )}
      {menu.showOnMap && (
        <MenuItem focused={focused === "showOnMap"} onPress={() => onShowOnMap?.()}>
          Show on map
        </MenuItem>
      )}
    </div>
  );
}
