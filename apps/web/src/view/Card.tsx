/** A player card face: class band with name and cost, type line, rules text. */
import type { GameState, Uid } from "@rogues/engine";
import { CLASS_NAMES, cardDef } from "../game/describe.ts";

export function CardFace({ state, uid }: { state: GameState; uid: Uid }) {
  const def = cardDef(state, uid);
  if (def.category !== "player") {
    return (
      <>
        <span className="r-card-head" data-class="neutral">
          <span>{def.name}</span>
        </span>
        <span className="r-card-body">{def.text}</span>
      </>
    );
  }
  const timing = def.fast ? "Fast" : def.action ? "Action" : def.type === "item" ? "Item" : "Ally";
  return (
    <>
      <span className="r-card-head" data-class={def.cardClass}>
        <span>{def.name}</span>
        <span>{def.cost}</span>
      </span>
      <span className="r-card-type">
        {CLASS_NAMES[def.cardClass]} ·{" "}
        {timing === "Item" || timing === "Ally" ? def.subtype : `${timing} · ${def.subtype}`}
        {def.uses !== null ? ` · ${def.uses} uses` : ""}
      </span>
      <span className="r-card-body">{def.text.replace(/^(Fast|Action)\. /, "")}</span>
    </>
  );
}
