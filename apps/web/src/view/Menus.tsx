/** The menu for a selected location or card: what it is, and what can be done with it now. A rogue's menu is `RogueMenu.tsx`. */
import { getCardDef, type Option, previewOption } from "@rogues/engine";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { cardDef, location, percent, shownSide } from "../game/describe.ts";
import { useGame } from "../game/store.ts";
import { openOptions } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { CardFace } from "./Card.tsx";
import { CELL_W, cellPos, toScreen } from "./geometry.ts";

export function OptionRow({ option, index }: { option: Option; index: number }) {
  const state = useGame((s) => s.state);
  const focused = useUi((s) => s.menuIndex === index && s.cursorVisible);
  const preview = previewOption(state, option);
  const side = preview
    ? `${preview.target} vs 2d6+${preview.modifier} · ${percent(preview.chance)}`
    : option.actionCost === undefined
      ? ""
      : option.actionCost === 0
        ? "free"
        : `${option.actionCost} action${option.actionCost === 1 ? "" : "s"}`;
  return (
    <button
      type="button"
      className="r-option"
      data-focused={focused}
      onClick={() => {
        useUi.getState().closeMenu();
        useGame.getState().choose(option);
      }}
      onPointerEnter={() => useUi.getState().setMenuIndex(index)}
    >
      <span>{option.label}</span>
      {side && <span className="r-option-side">{side}</span>}
    </button>
  );
}

/** Beside the location, kept on screen: a menu taller than the room below it scrolls. */
/** A menu's width, as `.r-menu` sets it in the stylesheets. */
const MENU_W = 340;

function place(x: number, y: number, viewport: { width: number; height: number }) {
  const top = Math.max(8, Math.min(y, viewport.height - 320));
  return {
    left: Math.max(8, Math.min(x, viewport.width - MENU_W - 8)),
    top,
    maxHeight: viewport.height - top - 8,
  };
}

export function ContextMenu() {
  const state = useGame((s) => s.state);
  const menu = useUi((s) => s.menu);
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
  const detailMode = useUi((s) => s.detailMode);
  // A rogue's menu sits beside their party frame, drawn with the party (`Hud.tsx`).
  if (!menu || menu.kind === "rogue") return null;
  if (!camera || (state.pending && state.pending.kind !== "action")) return null;
  const options = openOptions(state, menu);

  if (menu.kind === "cell") {
    const l = location(state, menu.cell);
    const side = shownSide(l);
    const p = cellPos(menu.cell);
    const at = toScreen(camera, viewport, { x: p.x + CELL_W + 12, y: p.y - 10 });
    const enemies = state.enemies.filter((e) => e.location === menu.cell);
    const faceDown = !(l.revealed || l.back === null);
    // The room itself shows its locks, Defense and whether it's explored, so
    // the menu doesn't repeat them: it adds the rules at a readable size, the
    // enemies' numbers and what can be done. With none of those, it doesn't open.
    const text = faceDown ? null : side.text;
    if (!text && enemies.length === 0 && options.length === 0) return null;
    return (
      <div className="r-menu r-panel" style={place(at.x, at.y, viewport)} role="menu">
        <div className="r-menu-head">
          <span className="r-menu-title">{side.name}</span>
          {text && <span className="r-menu-text">{text}</span>}
          {enemies.map((e) => {
            const def = getCardDef(e.defId);
            return def.category === "enemy" ? (
              <span key={e.uid} className="r-menu-text">
                {def.name}: Defense {def.defense}, Awareness {def.awareness}, damage {def.damage},
                health {def.health(state) - e.damage}/{def.health(state)}
                {def.text ? `. ${def.text}` : ""}
              </span>
            ) : null;
          })}
        </div>
        {options.map((o, i) => (
          <OptionRow key={o.id} option={o} index={i} />
        ))}
      </div>
    );
  }

  // Its uses and whether it's exhausted show on its tile, so they aren't repeated here.
  const card = stateOfCard(state, menu.uid);
  // Why it can't be played or used now; in detail mode, also why it can.
  const reason =
    card && (card.status !== "ready" || detailMode) ? reasonLine(card, detailMode) : null;
  return (
    <div
      className="r-menu r-panel"
      data-kind="card"
      style={{ left: Math.max(8, viewport.width / 2 - MENU_W / 2) }}
      role="menu"
    >
      <div className="r-menu-head">
        <CardFace defId={cardDef(state, menu.uid).id} size="large" />
        {reason && <span className="r-menu-text">{reason}</span>}
      </div>
      {options.map((o, i) => (
        <OptionRow key={o.id} option={o} index={i} />
      ))}
    </div>
  );
}
