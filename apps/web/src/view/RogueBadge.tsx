/** A rogue as the HUD names them: their name, initial and two class colours. */
import { type CardClass, getRogueDef, type RogueId, type RogueState } from "@rogues/engine";

export interface RogueBadge {
  id: RogueId;
  name: string;
  classes: readonly [CardClass, CardClass];
}

export function rogueBadge(rogue: RogueState): RogueBadge {
  const def = getRogueDef(rogue.defId);
  return { id: rogue.id, name: def.name, classes: def.classes };
}

/** The two class colours as the tokens' `--r-k1` and `--r-k2`, for a rogue's token or mark. */
export function classColours(classes: readonly [CardClass, CardClass]): React.CSSProperties {
  return {
    "--r-k1": `var(--r-class-${classes[0]})`,
    "--r-k2": `var(--r-class-${classes[1]})`,
  } as React.CSSProperties;
}

/**
 * A rogue's token, as on the map: a circle split in their two class colours,
 * with their initial. `inline` sits in a line of text; `thumb` takes a card
 * thumbnail's place; `pick` heads their tile when choosing the team; `stage`
 * stands on the "now" box's stage, and in for a card's art.
 */
export function RogueToken({
  who,
  size = "inline",
}: {
  who: RogueBadge;
  size?: "inline" | "thumb" | "pick" | "stage";
}) {
  return (
    <span
      className="r-token r-rogue-token"
      data-kind="rogue"
      data-size={size}
      aria-hidden="true"
      style={classColours(who.classes)}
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
