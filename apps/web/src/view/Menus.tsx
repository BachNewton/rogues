/** The menu for a selected location or card: what it is, and what can be done with it now. */
import { defenseAt, getCardDef, type Option, previewOption } from "@rogues/engine";
import { CLASS_NAMES, cardDef, location, percent, shownSide } from "../game/describe.ts";
import { useGame } from "../game/store.ts";
import { openOptions } from "../ui/menuModel.ts";
import { useUi } from "../ui/store.ts";
import { CELL_W, cellPos, toScreen } from "./geometry.ts";

export function OptionRow({ option, index }: { option: Option; index: number }) {
  const state = useGame((s) => s.state);
  const focused = useUi((s) => s.menuIndex === index && s.cursorVisible);
  const preview = previewOption(state, option);
  const side = preview
    ? `${preview.target} vs 2d6+${preview.modifier} · ${percent(preview.chance)}`
    : option.costsAction === false
      ? "free"
      : option.costsAction
        ? "1 action"
        : "";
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

function place(x: number, y: number, viewport: { width: number; height: number }) {
  return {
    left: Math.max(8, Math.min(x, viewport.width - 288)),
    top: Math.max(8, Math.min(y, viewport.height - 320)),
  };
}

export function ContextMenu() {
  const state = useGame((s) => s.state);
  const menu = useUi((s) => s.menu);
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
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

  const def = cardDef(state, menu.uid);
  const inPlay = state.rogues.flatMap((r) => r.inPlay).find((c) => c.uid === menu.uid);
  return (
    <div
      className="r-menu r-panel"
      style={{
        left: Math.max(8, viewport.width / 2 - 140),
        top: Math.max(8, viewport.height - 520),
      }}
      role="menu"
    >
      <div className="r-menu-head">
        {def.category === "player" ? (
          <>
            <span className="r-menu-title" data-class={def.cardClass}>
              <span className="r-swatch" /> {def.name} · {def.cost} gear
            </span>
            <span className="r-muted">
              {CLASS_NAMES[def.cardClass]} · {def.type} · {def.subtype}
              {inPlay?.usesLeft != null ? ` · ${inPlay.usesLeft} uses left` : ""}
              {inPlay?.exhausted ? " · exhausted" : ""}
            </span>
          </>
        ) : (
          <span className="r-menu-title">{def.name}</span>
        )}
        <span className="r-menu-text">{def.text}</span>
      </div>
      {options.length === 0 ? (
        <span className="r-menu-empty">Can't be used right now.</span>
      ) : (
        options.map((o, i) => <OptionRow key={o.id} option={o} index={i} />)
      )}
    </div>
  );
}
