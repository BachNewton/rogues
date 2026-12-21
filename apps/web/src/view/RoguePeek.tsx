/**
 * A rogue's card, shown beside their token on the map while the token is
 * hovered: who they are, as their party-frame menu shows it (`RogueDetailsView`),
 * with their health, gear and status, as their frame shows them (`VitalsView`).
 * Drawn on screen, not on the map, so it reads the same at any zoom. It only
 * shows things: keyboard, gamepad and touch reach the same through the party
 * frame and its menu. A pure view: it draws only its props, which
 * `roguePeekData` derives from a scene.
 */
import type { RogueId } from "@rogues/engine";
import { Glyph } from "./Glyph.tsx";
import { LOW_HEALTH, VitalsView } from "./Party.tsx";
import { type RogueDetails, RogueDetailsView, rogueDetails } from "./RogueMenu.tsx";
import type { Scene } from "./scene.ts";

export interface RoguePeekData extends RogueDetails {
  health: number;
  maxHealth: number;
  gear: number;
  hidden: boolean;
  withBarlo: boolean;
}

export function roguePeekData({ state }: Scene, rogue: RogueId): RoguePeekData | null {
  const r = state.rogues.find((x) => x.id === rogue);
  if (!r) return null;
  return {
    ...rogueDetails(state, r),
    health: r.health,
    maxHealth: r.maxHealth,
    gear: r.gear,
    hidden: r.hidden,
    withBarlo: r.withBarlo,
  };
}

/** The card's width, as `.r-rogue-peek` sets it in the stylesheets. */
const PEEK_W = 300;
const GAP = 10;

/**
 * Beside the token, on whichever side has room. It hangs down from the token's
 * top in the upper half of the screen and stands up from its bottom in the
 * lower half, so it stays on screen whatever its height.
 */
function place(
  at: { left: number; top: number; right: number; bottom: number },
  viewport: { width: number; height: number },
): React.CSSProperties {
  const left =
    at.right + GAP + PEEK_W <= viewport.width - 8 ? at.right + GAP : at.left - GAP - PEEK_W;
  const upper = (at.top + at.bottom) / 2 < viewport.height / 2;
  return {
    left: Math.max(8, left),
    ...(upper
      ? { top: Math.max(8, at.top) }
      : { bottom: Math.max(8, viewport.height - at.bottom) }),
  };
}

export function RoguePeekView({
  peek,
  at,
  viewport,
}: {
  peek: RoguePeekData | null;
  /** The token's place on screen; without it, the card sits where it's put. */
  at?: { left: number; top: number; right: number; bottom: number };
  viewport?: { width: number; height: number };
}) {
  if (!peek) return null;
  return (
    <div
      className="r-menu r-panel r-rogue-peek"
      data-status={peek.status}
      data-low={peek.status === "active" && peek.health <= LOW_HEALTH}
      style={at && viewport ? place(at, viewport) : undefined}
      aria-hidden="true"
    >
      <RogueDetailsView rogue={peek}>
        <span className="r-rogue-peek-vitals">
          <VitalsView m={peek} />
          {peek.hidden && (
            <span className="r-rogue-peek-mark">
              <Glyph name="hidden" />
              Hidden
            </span>
          )}
          {peek.withBarlo && (
            <span className="r-rogue-peek-mark">
              <Glyph name="ally" />
              With Barlo
            </span>
          )}
        </span>
      </RogueDetailsView>
    </div>
  );
}
