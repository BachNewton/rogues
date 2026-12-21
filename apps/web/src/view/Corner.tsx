/**
 * The foot of the left column: the rogue on screen's cards in play (the
 * table). A pure view: it draws only its props, which `tableData` derives from
 * a scene.
 */
import { getRogueDef, type RogueState } from "@rogues/engine";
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

/** A rogue's own ability that can be used in play (Falo's), as a tile in the table's first slot. */
export interface AbilityTile {
  badge: RogueBadge;
  /** What it does, in the rogue's words. */
  text: string;
  /** Its option's label when it can be used now; null otherwise. */
  ready: string | null;
  /** The keyboard or gamepad cursor is on it. */
  cursor: boolean;
}

export interface TableData {
  owner: string;
  /** The rogue's own ability, for a rogue whose ability is used in play; it keeps the first slot. */
  ability: AbilityTile | null;
  tiles: TableTile[];
}

export function tableData(scene: Scene, rogue: RogueState): TableData {
  const { state, ui } = scene;
  const states = statesByCard(state, rogue.id);
  const def = getRogueDef(rogue.defId);
  return {
    owner: rogueName(rogue),
    ability: def.beforeOwnTest
      ? {
          badge: rogueBadge(rogue),
          text: def.ability,
          ready: sheetOption(state, rogue.id)?.label ?? null,
          cursor: ui.cursorVisible && ui.cursor.zone === "sheet",
        }
      : null,
    tiles: rogue.inPlay.map((item, i) => ({
      ...cardLook(scene, states, item.uid, "table", i),
      usesLeft: item.usesLeft,
      exhausted: item.exhausted,
    })),
  };
}

/**
 * The rogue's cards in play, as tiles on the table at the foot of the left
 * column. The table has a fixed size: each tile has a slot from its place in
 * the row, filled from the bottom left, so a card arriving or leaving moves no
 * other. A rogue whose own ability is used in play (Falo) has it as a tile in
 * the first slot, lit like a ready item when it can be used. With more tiles
 * than fit full size, they show as their art alone, five to a row; rows past
 * what fits overlap upwards.
 */
export function TableView({
  table,
  cardEvents,
  onUseAbility,
}: {
  table: TableData;
  cardEvents?: CardEvents;
  onUseAbility?: () => void;
}) {
  const first = table.ability ? 1 : 0;
  const count = first + table.tiles.length;
  const dense = count > FULL_TILES;
  const cols = dense ? 5 : 2;
  const slot = (i: number) =>
    ({ "--col": i % cols, "--row": Math.floor(i / cols) }) as React.CSSProperties;
  const ability = table.ability;
  return (
    <section
      className="r-table"
      data-dense={dense}
      aria-label={`${table.owner}'s cards in play`}
      style={{ "--rows": Math.ceil(count / cols) } as React.CSSProperties}
    >
      {ability && (
        <button
          type="button"
          className="r-card r-ability-tile"
          style={slot(0)}
          data-size="tile"
          data-state={ability.ready ? "ready" : "blocked"}
          data-cursor={ability.cursor}
          aria-disabled={!ability.ready}
          aria-label={`${ability.badge.name}'s ability`}
          aria-description={ability.ready ?? ability.text}
          title={ability.text}
          onClick={() => ability.ready && onUseAbility?.()}
        >
          <span className="r-face" data-size="tile" data-class={ability.badge.classes[0]}>
            <span className="r-face-art r-face-art-rogue">
              <RogueToken who={ability.badge} size="thumb" />
            </span>
            <span className="r-face-body">
              <span className="r-face-name">Ability</span>
            </span>
          </span>
        </button>
      )}
      {table.tiles.map((tile, i) => (
        <button
          type="button"
          key={tile.uid}
          className="r-card"
          style={slot(first + i)}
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

/** Bottom left: the rogue on screen's table; where a dragged item is dropped. */
export function CornerView({
  table,
  drop = "none",
  cardEvents,
  onUseAbility,
}: {
  table: TableData;
  drop?: "none" | "drop" | "over";
  cardEvents?: CardEvents;
  onUseAbility?: () => void;
}) {
  return (
    <div className="r-corner" data-drop={drop !== "none"} data-over={drop === "over"}>
      <TableView
        table={table}
        {...(cardEvents ? { cardEvents } : {})}
        {...(onUseAbility ? { onUseAbility } : {})}
      />
    </div>
  );
}
