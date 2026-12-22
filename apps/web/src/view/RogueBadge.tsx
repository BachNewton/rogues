/** A rogue as the HUD names them: their name, initial and their own colour. */
import { type CardClass, getRogueDef, type RogueId, type RogueState } from "@rogues/engine";

export interface RogueBadge {
  id: RogueId;
  /** Their rogue card: it picks their own colour. */
  defId: string;
  name: string;
  /** Their two classes: their cards' colours, not their token's. */
  classes: readonly [CardClass, CardClass];
}

export function rogueBadge(rogue: RogueState): RogueBadge {
  const def = getRogueDef(rogue.defId);
  return { id: rogue.id, defId: def.id, name: def.name, classes: def.classes };
}

/**
 * A rogue's own colour as the token `--r-own`, for anything drawn in it: their
 * token, a ring of theirs, a mark naming them. Each rogue's is set in the look
 * (`--r-rogue-<card>`).
 */
export function ownColour(defId: string): React.CSSProperties {
  return { "--r-own": `var(--r-rogue-${defId})` } as React.CSSProperties;
}

/**
 * A rogue's token: their initial on a disc of their own colour. `inline` sits
 * in a line of text; `thumb` takes a card thumbnail's place; `pick` heads their
 * tile when choosing the team; `stage` stands on the "now" box's stage, and in
 * for a card's art. On the map the token carries more (`view/Piece.tsx`).
 */
export function RogueToken({
  who,
  size = "inline",
}: {
  who: Pick<RogueBadge, "defId" | "name">;
  size?: "inline" | "thumb" | "pick" | "stage";
}) {
  return (
    <span
      className="r-rogue-token"
      data-size={size}
      aria-hidden="true"
      style={ownColour(who.defId)}
    >
      {who.name[0]}
    </span>
  );
}

/** A rogue wherever the HUD names them: their token, then their name. */
export function RogueName({ who }: { who: RogueBadge }) {
  return (
    <span className="r-rogue-name">
      <RogueToken who={who} />
      {who.name}
    </span>
  );
}
