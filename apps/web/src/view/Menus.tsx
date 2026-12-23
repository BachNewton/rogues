/**
 * The menu for a selected location or card: what it is, and what can be done
 * with it now. A rogue's menu is `RogueMenu.tsx`. A pure view
 * (`ContextMenuView`), drawn from a scene by `contextMenuData`.
 */
import { type CellId, cantMoveTo, type Option } from "@rogues/engine";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { cardDef, counted } from "../game/describe.ts";
import { optionSide } from "../game/odds.ts";
import { openOptions } from "../ui/menuModel.ts";
import { CardFace } from "./Card.tsx";
import { MenuItem } from "./kit.tsx";
import { roomData } from "./Room.tsx";
import type { Scene } from "./scene.ts";

/** One thing a menu can do: its words, and at its side what it costs and what it rolls. */
export interface OptionRowData {
  option: Option;
  label: string;
  side: string;
}

function optionRow({ previews }: Scene, option: Option): OptionRowData {
  return { option, label: option.label, side: optionSide(option, previews(option)) };
}

export function OptionRow({
  row,
  focused,
  onChoose,
  onHover,
}: {
  row: OptionRowData;
  focused: boolean;
  onChoose?: ((option: Option) => void) | undefined;
  /** The pointer came onto the row, or left it. */
  onHover?: (on: boolean) => void;
}) {
  return (
    <MenuItem
      focused={focused}
      detail={row.side}
      onPress={() => onChoose?.(row.option)}
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
    >
      {row.label}
    </MenuItem>
  );
}

/** A room's menu or a card's: what its head shows, and its options. */
export type ContextMenuData =
  | { kind: "cell"; room: RoomCardData; options: OptionRowData[] }
  | {
      kind: "card";
      defId: string;
      /** The card's name, the menu's name for screen readers. */
      name: string;
      /** Why it can't be played or used now; in detail mode, also why it can. */
      reason: string | null;
      options: OptionRowData[];
    };

/** A room's card, at the head of its menu: what the room is, its Defense and locks, and what its card says. */
export interface RoomCardData {
  name: string;
  /** Its Defense and locks, in words. */
  defense: string;
  /** What its card says: its On Reveal, rules and actions. */
  text: string;
  /** The cards attached to it (Grasping Shadows), with their rules. */
  attachments: { name: string; text: string; count: number }[];
  /** What keeps pieces in it for now (Lure). */
  notes: { name: string; text: string }[];
  /** Why the acting rogue, next to it, can't move here, when it isn't its locks. */
  cantMove: string | null;
}

export function roomCardData(scene: Scene, cell: CellId): RoomCardData {
  const room = roomData(scene, cell);
  const locks = room.locks === 0 ? "no locks" : counted(room.locks, "lock");
  return {
    name: room.name,
    defense: `Defense ${room.defense} · ${locks}`,
    text: room.text,
    attachments: room.attachments.map(({ name, text, count }) => ({ name, text, count })),
    notes: room.notes.map(({ name, text }) => ({ name, text })),
    cantMove: cantMoveTo(scene.state, cell),
  };
}

/** A room's card, as its menu's head. */
export function RoomCardView({ room }: { room: RoomCardData }) {
  return (
    <div className="r-menu-head">
      <span className="r-menu-title">{room.name}</span>
      <span className="r-muted">{room.defense}</span>
      {room.text && <span className="r-menu-text">{room.text}</span>}
      {room.attachments.map((a) => (
        <span key={a.name} className="r-menu-text r-menu-danger">
          <strong>
            {a.name}
            {a.count > 1 ? ` ×${a.count}` : ""}.
          </strong>{" "}
          {a.text}
        </span>
      ))}
      {room.notes.map((n) => (
        <span key={n.name} className="r-menu-text">
          <strong>{n.name}.</strong> {n.text}
        </span>
      ))}
      {room.cantMove && <span className="r-menu-text">{room.cantMove}</span>}
    </div>
  );
}

/** The open room's or card's menu; null when none is open, or it has nothing to say. */
export function contextMenuData(scene: Scene): ContextMenuData | null {
  const { state, ui } = scene;
  const menu = ui.menu;
  // A rogue's menu sits under their frame in the round strip, drawn with it (`Hud.tsx`).
  if (!menu || menu.kind === "rogue") return null;
  if (state.pending && state.pending.kind !== "action") return null;
  const options = openOptions(state, menu).map((o) => optionRow(scene, o));
  if (menu.kind === "cell") {
    // Its card heads it, at a size that reads at any zoom; each enemy's is on its token.
    return { kind: "cell", room: roomCardData(scene, menu.cell), options };
  }
  // Its uses and whether it's exhausted show on the card itself, so they aren't repeated here.
  const card = stateOfCard(state, menu.uid);
  const reason =
    card && (card.status !== "ready" || ui.detailMode) ? reasonLine(card, ui.detailMode) : null;
  const def = cardDef(state, menu.uid);
  return { kind: "card", defId: def.id, name: def.name, reason, options };
}

export function ContextMenuView({
  menu,
  focused,
  place,
  onChoose,
  onHover,
}: {
  menu: ContextMenuData;
  /** The option the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  /** Where it sits on screen, in the live game, for the width it turns out to be. */
  place?: (width: number) => CSSProperties;
  onChoose?: (option: Option) => void;
  /** The pointer came onto an option, or left it (null). */
  onHover?: (on: { index: number; option: Option } | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  // Measured on every render, before it is seen: its width is the stylesheet's.
  useLayoutEffect(() => setWidth(ref.current?.offsetWidth ?? null));
  const style = place && (width === null ? { visibility: "hidden" as const } : place(width));
  const rows = menu.options.map((row, i) => (
    <OptionRow
      key={row.option.id}
      row={row}
      focused={focused === i}
      onChoose={onChoose}
      onHover={(on) => onHover?.(on ? { index: i, option: row.option } : null)}
    />
  ));
  if (menu.kind === "card") {
    // The card stands on its own, large, with its menu beside it: never a card inside a panel.
    return (
      <div ref={ref} className="r-card-menu" style={style}>
        <CardFace defId={menu.defId} size="large" />
        <div className="r-menu r-panel" data-kind="card" role="menu" aria-label={menu.name}>
          {menu.reason && (
            <div className="r-menu-head">
              <span className="r-menu-text">{menu.reason}</span>
            </div>
          )}
          {rows}
        </div>
      </div>
    );
  }
  return (
    <div ref={ref} className="r-menu r-panel" style={style} role="menu" aria-label={menu.room.name}>
      <RoomCardView room={menu.room} />
      {rows}
    </div>
  );
}
