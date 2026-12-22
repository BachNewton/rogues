/**
 * The menu for a selected location or card: what it is, and what can be done
 * with it now. A rogue's menu is `RogueMenu.tsx`. A pure view
 * (`ContextMenuView`), drawn from a scene by `contextMenuData`.
 */
import { getCardDef, locationText, type Option, previewOption } from "@rogues/engine";
import type { CSSProperties } from "react";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { cardDef, location, percent, shownSide } from "../game/describe.ts";
import { openOptions } from "../ui/menuModel.ts";
import { CardFace } from "./Card.tsx";
import { MenuItem } from "./kit.tsx";
import type { Scene } from "./scene.ts";

/** One thing a menu can do: its words, and at its side what it costs or its odds. */
export interface OptionRowData {
  option: Option;
  label: string;
  /** "8 vs 2d6+2 · 72%", "1 action", "free"; "" for nothing. */
  side: string;
}

export function optionRow(state: Scene["state"], option: Option): OptionRowData {
  const preview = previewOption(state, option);
  const side = preview
    ? `${preview.target} vs 2d6+${preview.modifier} · ${percent(preview.chance)}`
    : option.actionCost === undefined
      ? ""
      : option.actionCost === 0
        ? "free"
        : `${option.actionCost} action${option.actionCost === 1 ? "" : "s"}`;
  return { option, label: option.label, side };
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
  onHover?: () => void;
}) {
  return (
    <MenuItem
      focused={focused}
      detail={row.side}
      onPress={() => onChoose?.(row.option)}
      onPointerEnter={() => onHover?.()}
    >
      {row.label}
    </MenuItem>
  );
}

/** A room's menu or a card's: what its head shows, and its options. */
export type ContextMenuData =
  | {
      kind: "cell";
      title: string;
      /** The room's text, as its card says it; null while it's face down. */
      text: string | null;
      /** Each enemy there, with its numbers: "Imperial Guard: Defense 7, …". */
      enemies: { uid: number; line: string }[];
      options: OptionRowData[];
    }
  | {
      kind: "card";
      defId: string;
      /** The card's name, the menu's name for screen readers. */
      name: string;
      /** Why it can't be played or used now; in detail mode, also why it can. */
      reason: string | null;
      options: OptionRowData[];
    };

/** The open room's or card's menu; null when none is open, or it has nothing to say. */
export function contextMenuData(scene: Scene): ContextMenuData | null {
  const { state, ui } = scene;
  const menu = ui.menu;
  // A rogue's menu sits under their step in the round strip, drawn with it (`Hud.tsx`).
  if (!menu || menu.kind === "rogue") return null;
  if (state.pending && state.pending.kind !== "action") return null;
  const options = openOptions(state, menu).map((o) => optionRow(state, o));
  if (menu.kind === "cell") {
    const l = location(state, menu.cell);
    const side = shownSide(l);
    const faceDown = !(l.revealed || l.back === null);
    // The room itself shows its locks, Defense and whether it's explored, so
    // the menu doesn't repeat them: it adds the rules at a readable size, the
    // enemies' numbers and what can be done. With none of those, it doesn't open.
    const text = faceDown ? null : locationText(side);
    const enemies = state.enemies
      .filter((e) => e.location === menu.cell)
      .flatMap((e) => {
        const def = getCardDef(e.defId);
        if (def.category !== "enemy") return [];
        const health = def.health(state);
        return [
          {
            uid: e.uid,
            line: `${def.name}: Defense ${def.defense}, Awareness ${def.awareness}, damage ${def.damage}, health ${health - e.damage}/${health}${def.text ? `. ${def.text}` : ""}`,
          },
        ];
      });
    if (!text && enemies.length === 0 && options.length === 0) return null;
    return { kind: "cell", title: side.name, text, enemies, options };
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
  style,
  onChoose,
  onHover,
}: {
  menu: ContextMenuData;
  /** The option the keyboard or gamepad cursor is on; null when hidden. */
  focused: number | null;
  /** Where it sits on screen, in the live game. */
  style?: CSSProperties;
  onChoose?: (option: Option) => void;
  onHover?: (index: number) => void;
}) {
  const rows = menu.options.map((row, i) => (
    <OptionRow
      key={row.option.id}
      row={row}
      focused={focused === i}
      onChoose={onChoose}
      onHover={() => onHover?.(i)}
    />
  ));
  if (menu.kind === "card") {
    // The card stands on its own, large, with its menu beside it: never a card inside a panel.
    return (
      <div className="r-card-menu" style={style}>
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
    <div className="r-menu r-panel" style={style} role="menu" aria-label={menu.title}>
      <div className="r-menu-head">
        <span className="r-menu-title">{menu.title}</span>
        {menu.text && <span className="r-menu-text">{menu.text}</span>}
        {menu.enemies.map((e) => (
          <span key={e.uid} className="r-menu-text">
            {e.line}
          </span>
        ))}
      </div>
      {rows}
    </div>
  );
}
