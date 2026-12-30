/** The icon of a danger in front of a rogue: a bandage for an injury, which can be treated, its own card's icon for any other. */
import type { RogueBurden } from "@rogues/engine";
import { CardGlyph } from "./CardGlyph.tsx";
import { Glyph } from "./Glyph.tsx";

export function BurdenIcon({ burden }: { burden: RogueBurden }) {
  return burden.injury ? <Glyph name="injury" /> : <CardGlyph defId={burden.defId} />;
}
