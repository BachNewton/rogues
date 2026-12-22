/** The menu for a selected location or card: what it is, and what can be done with it now. A rogue's menu is `RogueMenu.tsx`. */
import { getCardDef, locationText, type Option, previewOption } from "@rogues/engine";
import { reasonLine, stateOfCard } from "../game/cardStatus.ts";
import { cardDef, location, percent, shownSide } from "../game/describe.ts";
import { useGame } from "../game/store.ts";
import { freeArea } from "../ui/freeArea.ts";
import { openOptions } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { CardFace } from "./Card.tsx";
import { type Area, CELL_W, cellPos, toScreen } from "./geometry.ts";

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

/** A menu's width, as `.r-menu` sets it in the stylesheets. */
const MENU_W = 340;
/** The least height a room's menu is given before it gives up keeping clear of the band. */
const MENU_MIN_H = 220;

/**
 * A room's menu: beside the room, on whichever side the map's free area has
 * room, and inside that area, so it covers neither the "now" box nor the
 * band. A menu taller than the room left for it scrolls.
 */
function place(room: { left: number; right: number; top: number }, free: Area) {
  const right = free.x + free.width;
  const bottom = free.y + free.height;
  const beside = room.right + 12 + MENU_W <= right - 8 ? room.right + 12 : room.left - 12 - MENU_W;
  const top = Math.max(free.y + 8, Math.min(room.top - 10, bottom - MENU_MIN_H));
  return {
    left: Math.max(free.x + 8, Math.min(beside, right - MENU_W - 8)),
    top,
    maxHeight: Math.max(MENU_MIN_H, bottom - top - 8),
  };
}

export function ContextMenu() {
  const state = useGame((s) => s.state);
  const menu = useUi((s) => s.menu);
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
  const detailMode = useUi((s) => s.detailMode);
  // A rogue's menu sits under their step in the round strip, drawn with it (`Hud.tsx`).
  if (!menu || menu.kind === "rogue") return null;
  if (!camera || (state.pending && state.pending.kind !== "action")) return null;
  const options = openOptions(state, menu);

  if (menu.kind === "cell") {
    const l = location(state, menu.cell);
    const side = shownSide(l);
    const p = cellPos(menu.cell);
    const corner = toScreen(camera, viewport, p);
    const room = {
      left: corner.x,
      right: toScreen(camera, viewport, { x: p.x + CELL_W, y: p.y }).x,
      top: corner.y,
    };
    const enemies = state.enemies.filter((e) => e.location === menu.cell);
    const faceDown = !(l.revealed || l.back === null);
    // The room itself shows its locks, Defense and whether it's explored, so
    // the menu doesn't repeat them: it adds the rules at a readable size, the
    // enemies' numbers and what can be done. With none of those, it doesn't open.
    const text = faceDown ? null : locationText(side);
    if (!text && enemies.length === 0 && options.length === 0) return null;
    return (
      <div className="r-menu r-panel" style={place(room, freeArea(viewport))} role="menu">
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

  // Its uses and whether it's exhausted show on the card itself, so they aren't repeated here.
  const card = stateOfCard(state, menu.uid);
  // Why it can't be played or used now; in detail mode, also why it can.
  const reason =
    card && (card.status !== "ready" || detailMode) ? reasonLine(card, detailMode) : null;
  // Above the band, in the middle of the map's free area.
  const free = freeArea(viewport);
  return (
    <div
      className="r-menu r-panel"
      data-kind="card"
      style={{
        left: Math.max(8, free.x + free.width / 2 - MENU_W / 2),
        maxHeight: Math.max(MENU_MIN_H, free.height - 16),
      }}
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
