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

/** A rogue's two class swatches; `titled` names each class on hover. */
export function Swatches({
  classes,
  titled = false,
}: {
  classes: readonly [CardClass, CardClass];
  titled?: boolean;
}) {
  return (
    <>
      <span className="r-swatch" data-class={classes[0]} title={titled ? classes[0] : undefined} />
      <span className="r-swatch" data-class={classes[1]} title={titled ? classes[1] : undefined} />
    </>
  );
}
