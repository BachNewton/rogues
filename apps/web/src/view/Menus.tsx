/** The menu for a selected location or card: what it is, and what can be done with it now. */
import { defenseAt, getCardDef, type Option, previewOption } from "@rogues/engine";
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
function place(x: number, y: number, viewport: { width: number; height: number }) {
  const top = Math.max(8, Math.min(y, viewport.height - 320));
  return {
    left: Math.max(8, Math.min(x, viewport.width - 288)),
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
  if (!menu || !camera || (state.pending && state.pending.kind !== "action")) return null;
  const options = openOptions(state, menu);

  if (menu.kind === "cell") {
    const l = location(state, menu.cell);
    const side = shownSide(l);
    const p = cellPos(menu.cell);
    const at = toScreen(camera, viewport, { x: p.x + CELL_W + 12, y: p.y - 10 });
    const enemies = state.enemies.filter((e) => e.location === menu.cell);
    const faceDown = !(l.revealed || l.back === null);
    return (
      <div className="r-menu r-panel" style={place(at.x, at.y, viewport)} role="menu">
        <div className="r-menu-head">
          <span className="r-menu-title">{side.name}</span>
          <span className="r-muted">
            {side.type}
            {` · Defense ${defenseAt(state, menu.cell)}`}
            {l.locks > 0 ? ` · ${l.locks} lock${l.locks === 1 ? "" : "s"}` : ""}
          </span>
          {faceDown ? (
            <span className="r-menu-text r-muted">Not yet explored.</span>
          ) : (
            side.text && <span className="r-menu-text">{side.text}</span>
          )}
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
        {options.length === 0 ? (
          <span className="r-menu-empty">Nothing to do here right now.</span>
        ) : (
          options.map((o, i) => <OptionRow key={o.id} option={o} index={i} />)
        )}
      </div>
    );
  }

  const inPlay = state.rogues.flatMap((r) => r.inPlay).find((c) => c.uid === menu.uid);
  const card = stateOfCard(state, menu.uid);
  const facts = [
    inPlay?.usesLeft != null ? `${inPlay.usesLeft} uses left` : null,
    inPlay?.exhausted ? "Exhausted" : null,
  ].filter(Boolean);
  // Why it can't be played or used now; in detail mode, also why it can.
  const reason =
    card && (card.status !== "ready" || detailMode) ? reasonLine(card, detailMode) : null;
  return (
    <div
      className="r-menu r-panel"
      data-kind="card"
      style={{ left: Math.max(8, viewport.width / 2 - 140) }}
      role="menu"
    >
      <div className="r-menu-head">
        <CardFace defId={cardDef(state, menu.uid).id} size="large" />
        {facts.length > 0 && <span className="r-muted">{facts.join(" · ")}</span>}
        {reason && <span className="r-menu-text">{reason}</span>}
      </div>
      {options.length === 0
        ? !reason && (
            <span className="r-menu-empty">
              {card?.status === "ready"
                ? "Nothing else to do with it now."
                : "Can't be used right now."}
            </span>
          )
        : options.map((o, i) => <OptionRow key={o.id} option={o} index={i} />)}
    </div>
  );
}
