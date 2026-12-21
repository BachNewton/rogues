/**
 * How a hand-over looks: the hand that was on screen slides away, and the next
 * rogue's slides in under a label naming them. `ui/handOver.ts` decides that
 * one is happening and to whom; this only presents it, from the scene, and
 * says when it has finished (`onDone`). To present it another way, such as a
 * panel the player dismisses, replace this view: nothing else knows how it
 * looks.
 *
 * A pure view: it draws only its props, which `handOverData` derives from a
 * scene. The incoming hand is the HUD's own (`slideOf` tells it to slide in).
 */
import type { RogueId } from "@rogues/engine";
import { type HandData, HandView, handData } from "./Hand.tsx";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

export interface HandOverData {
  /** Which hand-over this is, so each starts its motion afresh. */
  n: number;
  to: RogueBadge;
  /** What the label says: "Lydia's turn", "Lydia to answer", "Lydia". */
  label: string;
  /** The hand that was on screen, to slide away; null if that rogue has none to show. */
  leaving: HandData | null;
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
    leaving: from?.status === "active" ? handData(scene, from) : null,
  };
}

/** How this rogue's own hand moves during a hand-over: the incoming one slides in. */
export function slideOf(scene: Scene, rogue: RogueId): "in" | undefined {
  return scene.ui.handOver?.to === rogue ? "in" : undefined;
}

export function HandOverView({ data, onDone }: { data: HandOverData; onDone?: () => void }) {
  return (
    <>
      {data.leaving && <HandView key={`out-${data.n}`} hand={data.leaving} slide="out" />}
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
    </>
  );
}
