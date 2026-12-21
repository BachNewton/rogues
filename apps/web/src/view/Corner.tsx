/**
 * The left column's views: the rogue on screen's cards in play (the table)
 * on their character sheet. Pure views: they draw only their props, which
 * `tableData` and `sheetData` derive from a scene.
 */
import { getRogueDef, type RogueState, type Stat } from "@rogues/engine";
import { statesByCard } from "../game/cardStatus.ts";
import { rogueName } from "../game/describe.ts";
import { sheetOption } from "../ui/menuModel.ts";
import { CardFace, Peek, RefusalNote } from "./Card.tsx";
import { type CardEvents, type CardLook, cardLook } from "./Hand.tsx";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** Up to this many cards in play show as full tiles, two to a row; more show as their art alone. */
const FULL_TILES = 4;

export interface TableTile extends CardLook {
  usesLeft: number | null;
  exhausted: boolean;
}

export interface TableData {
  owner: string;
  tiles: TableTile[];
}

export function tableData(scene: Scene, rogue: RogueState): TableData {
  const states = statesByCard(scene.state, rogue.id);
  return {
    owner: rogueName(rogue),
    tiles: rogue.inPlay.map((item, i) => ({
      ...cardLook(scene, states, item.uid, "table", i),
      usesLeft: item.usesLeft,
      exhausted: item.exhausted,
    })),
  };
}

/**
 * The rogue's cards in play, as tiles on the table above the character sheet.
 * The table has a fixed size: each tile has a slot from its place in the row,
 * filled from the bottom left, so a card arriving or leaving moves no other.
 * With more cards than fit as full tiles, they show as their art alone, five
 * to a row; rows past what fits overlap upwards.
 */
export function TableView({ table, cardEvents }: { table: TableData; cardEvents?: CardEvents }) {
  const dense = table.tiles.length > FULL_TILES;
  const cols = dense ? 5 : 2;
  return (
    <section
      className="r-table"
      data-dense={dense}
      aria-label={`${table.owner}'s cards in play`}
      style={{ "--rows": Math.ceil(table.tiles.length / cols) } as React.CSSProperties}
    >
      {table.tiles.map((tile, i) => (
        <button
          type="button"
          key={tile.uid}
          className="r-card"
          style={{ "--col": i % cols, "--row": Math.floor(i / cols) } as React.CSSProperties}
          data-uid={tile.uid}
          data-size="tile"
          data-state={tile.state}
          data-exhausted={tile.exhausted}
          data-selected={tile.selected}
          data-cursor={tile.cursor}
          aria-label={tile.name}
          aria-description={tile.description}
          {...cardEvents?.(tile.uid)}
        >
          <CardFace defId={tile.defId} size="tile" item={tile} />
          <Peek defId={tile.defId} note={tile.note} />
          <RefusalNote refusal={tile.refusal} />
        </button>
      ))}
    </section>
  );
}

/** A class's name for people: "mastermind" → "Mastermind". */
function className(c: string): string {
  return c[0]?.toUpperCase() + c.slice(1);
}

export interface SheetData {
  /** The rogue as the HUD names them: token, then name. */
  badge: RogueBadge;
  name: string;
  title: string;
  classes: ReturnType<typeof getRogueDef>["classes"];
  health: number;
  maxHealth: number;
  gear: number;
  hidden: boolean;
  stats: Record<Stat, number>;
  ability: string;
  /** The rogue's own ability, when it can be used now: the label of its option. */
  ready: string | null;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
}

export function sheetData({ state, ui }: Scene, rogue: RogueState): SheetData {
  const def = getRogueDef(rogue.defId);
  return {
    badge: rogueBadge(rogue),
    name: def.name,
    title: def.title,
    classes: def.classes,
    health: rogue.health,
    maxHealth: rogue.maxHealth,
    gear: rogue.gear,
    hidden: rogue.hidden,
    stats: def.stats,
    ability: def.ability,
    ready: sheetOption(state, rogue.id)?.label ?? null,
    cursor: ui.cursorVisible && ui.cursor.zone === "sheet",
  };
}

/**
 * The character sheet. When the rogue's own ability can be used now (Falo's,
 * before a test), the sheet lights up like a ready card, and clicking it uses it.
 */
export function SheetView({ sheet, onUse }: { sheet: SheetData; onUse?: () => void }) {
  return (
    <button
      type="button"
      className="r-sheet r-panel"
      data-state={sheet.ready ? "ready" : undefined}
      data-cursor={sheet.cursor}
      aria-disabled={!sheet.ready}
      aria-description={sheet.ready ?? undefined}
      title={sheet.ready ?? undefined}
      onClick={() => sheet.ready && onUse?.()}
    >
      <span className="r-sheet-name" title={sheet.classes.map(className).join(" / ")}>
        <span className="r-rogue-name">
          <RogueToken who={sheet.badge} />
          {`${sheet.name}, ${sheet.title}`}
        </span>
      </span>
      <span>
        Health {sheet.health}/{sheet.maxHealth} · Gear {sheet.gear}
        {sheet.hidden ? " · hidden" : ""}
      </span>
      <span className="r-muted r-stats">
        {`Might ${sheet.stats.might} · Dex ${sheet.stats.dexterity} · Agility ${sheet.stats.agility} · Will ${sheet.stats.will}`}
      </span>
      <span className="r-muted r-ability">{sheet.ability}</span>
    </button>
  );
}

/** Bottom left: the rogue on screen's table and character sheet; where a dragged item is dropped. */
export function CornerView({
  table,
  sheet,
  drop = "none",
  cardEvents,
  onUseSheet,
}: {
  table: TableData;
  sheet: SheetData;
  drop?: "none" | "drop" | "over";
  cardEvents?: CardEvents;
  onUseSheet?: () => void;
}) {
  return (
    <div className="r-corner" data-drop={drop !== "none"} data-over={drop === "over"}>
      <TableView table={table} {...(cardEvents ? { cardEvents } : {})} />
      <SheetView sheet={sheet} {...(onUseSheet ? { onUse: onUseSheet } : {})} />
    </div>
  );
}
