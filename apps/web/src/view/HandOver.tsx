/**
 * How a hand-over looks: the cards that were on screen (in play and in hand)
 * slide away down the band, the next rogue's slide in under a label naming
 * them, and that rogue's frame in the round strip lights for a moment
 * (`Party.tsx`). `ui/handOver.ts` decides that one is happening and to whom;
 * this only presents it, from the scene, and says when it has finished
 * (`onDone`). To present it another way, such as a panel the player
 * dismisses, replace these views: nothing else knows how it looks.
 *
 * Pure views: they draw only their props, which `handOverData` derives from a
 * scene. The incoming row is the band's own (`slideOf` tells it to slide in).
 */
import type { RogueId } from "@rogues/engine";
import { type RowData, RowView, rowData } from "./Band.tsx";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

export interface HandOverData {
  /** Which hand-over this is, so each starts its motion afresh. */
  n: number;
  to: RogueBadge;
  /** What the label says: "Lydia's turn", "Lydia to answer", "Lydia". */
  label: string;
  /** The cards that were on screen, to slide away; null if that rogue has none to show. */
  leaving: RowData | null;
}

export function handOverData(scene: Scene): HandOverData | null {
  const handOver = scene.ui.handOver;
  if (!handOver) return null;
  const from = scene.state.rogues.find((r) => r.id === handOver.from);
  const to = scene.state.rogues.find((r) => r.id === handOver.to);
  if (!to) return null;
  const badge = rogueBadge(to);
  return {
    n: handOver.n,
    to: badge,
    label:
      handOver.why === "turn"
        ? `${badge.name}'s turn`
        : handOver.why === "asked"
          ? `${badge.name} to answer`
          : badge.name,
    leaving: from?.status === "active" ? rowData(scene, from) : null,
  };
}

/** How this rogue's own cards move during a hand-over: the incoming ones slide in. */
export function slideOf(scene: Scene, rogue: RogueId): "in" | undefined {
  return scene.ui.handOver?.to === rogue ? "in" : undefined;
}

/** The cards that were on screen, sliding away: drawn in the band, under the row arriving. The plate doesn't slide: it is the next rogue's at once. */
export function LeavingRowView({ data }: { data: HandOverData }) {
  return (
    data.leaving && (
      <RowView key={`out-${data.n}`} row={data.leaving} slide="out" anchored={false} />
    )
  );
}

/** Whose cards are on screen now, across the top of the band as they arrive. */
export function HandOverView({ data, onDone }: { data: HandOverData; onDone?: () => void }) {
  return (
    <div
      key={`label-${data.n}`}
      className="r-handover r-panel"
      role="status"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) onDone?.();
      }}
    >
      <RogueToken who={data.to} />
      {data.label}
    </div>
  );
}
