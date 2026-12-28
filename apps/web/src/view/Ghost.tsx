/**
 * What is being dragged, at the pointer: a card, a basic action, the rogue's
 * piece or the deck's top card, face down. It is held by its lower edge, trails
 * the pointer a little and leans into its movement, and never leaves the
 * screen, however near the edge the pointer goes.
 *
 * `GhostView` draws it; `useTrail` moves it, a frame at a time, without
 * rendering anything.
 */
import { type RefObject, useLayoutEffect } from "react";
import cardBackUrl from "../assets/branding/card-back.svg";
import { heldItem } from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import type { Taken } from "../ui/acting.ts";
import type { BasicAction } from "../ui/basicActions.ts";
import { ActionFace } from "./Actions.tsx";
import { AbilityFace, CardFace, type ItemMarks } from "./Card.tsx";
import type { PilesData } from "./Pile.tsx";
import { type RogueBadge, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";
import { takeKey } from "./takeKey.ts";

export type GhostData = {
  /** What it is, for motion: what lands somewhere starts from here. */
  anchor: string | undefined;
  /** What it was picked up from (`data-take`). */
  from: string;
  /** What letting go of it here does, where it covers the words that say so: the discard pile, the hand. */
  label: string | null;
} & (
  | { kind: "card"; defId: string; item: ItemMarks | null }
  | { kind: "ability" | "rogue"; who: RogueBadge }
  | { kind: "action"; action: BasicAction }
  | { kind: "deck" }
);

/** What is being dragged; null while nothing is. `label` is what the place it is over says. */
export function ghostData(scene: Scene, label: string | null): GhostData | null {
  const { state, ui, held } = scene;
  if (ui.taken?.how !== "drag") return null;
  const { source } = ui.taken;
  const base = { from: takeKey.key(source), label, anchor: undefined };
  switch (source.kind) {
    case "card": {
      const item = state.rogues.flatMap((r) => r.inPlay).find((c) => c.uid === source.card);
      return {
        ...base,
        kind: "card",
        anchor: anchor.card(source.card),
        defId: state.cards[source.card]?.defId ?? "",
        item: item
          ? { usesLeft: item.usesLeft, exhausted: item.exhausted, held: heldItem(held, item.uid) }
          : null,
      };
    }
    case "ability":
    case "rogue": {
      const rogue = state.rogues.find((r) => r.id === source.rogue);
      return rogue ? { ...base, kind: source.kind, who: rogueBadge(rogue) } : null;
    }
    case "action":
      return { ...base, kind: "action", action: source.action };
    case "deck": {
      const drawer = state.pending?.players[0];
      return { ...base, kind: "deck", anchor: drawer ? anchor.deck(drawer) : undefined };
    }
  }
}

/** What a pile says that the dragged thing covers: over the discard pile what scrapping gives, over the hand what drawing costs. */
export function labelOver(piles: PilesData, taken: Taken | null): string | null {
  const over = taken?.targets.find((t) => t.key === taken.over)?.place.at;
  return over === "discard" ? piles.discard.scrap : over === "hand" ? piles.deck.draw : null;
}

function Shown({ ghost }: { ghost: GhostData }) {
  switch (ghost.kind) {
    case "card":
      return (
        <CardFace defId={ghost.defId} size="mini" {...(ghost.item ? { item: ghost.item } : {})} />
      );
    case "ability":
      return <AbilityFace who={ghost.who} />;
    case "rogue":
      return <RogueToken who={ghost.who} size="stage" />;
    case "action":
      return <ActionFace action={ghost.action} />;
    case "deck":
      return <img className="r-ghost-back" src={cardBackUrl} alt="" draggable={false} />;
  }
}

export function GhostView({
  ghost,
  at,
  ref,
}: {
  ghost: GhostData;
  /** Where its lower edge is held, on screen; the live game moves it itself. */
  at?: { x: number; y: number } | undefined;
  ref?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={ref}
      className="r-ghost"
      data-kind={ghost.kind}
      data-motion={ghost.anchor}
      data-drag=""
      data-back={ghost.kind === "deck" ? "" : undefined}
      style={at && { left: at.x, top: at.y }}
    >
      <Shown ghost={ghost} />
      {ghost.label && <span className="r-ghost-label">{ghost.label}</span>}
    </div>
  );
}

/** How long it takes to come most of the way to the pointer, and to lean into a change of direction. */
const TRAIL_MS = 55;
const LEAN_MS = 80;
/** How far it leans at most, and for how fast. */
const MOST_LEAN = 18;
const LEAN_PER_SPEED = 14;
/** How near the edge of the screen it goes. */
const EDGE = 6;

/** Moves a ghost after the pointer (`at`), from where it was picked up, while `from` is being dragged. */
export function useTrail(
  ref: RefObject<HTMLElement | null>,
  from: string | null,
  at: Readonly<{ x: number; y: number }>,
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || from === null) return;
    const home = document
      .querySelector(`[data-take="${CSS.escape(from)}"]`)
      ?.getBoundingClientRect();
    let x = home ? (home.left + home.right) / 2 : at.x;
    let y = home?.bottom ?? at.y;
    let lean = 0;
    let last = performance.now();
    const { offsetWidth: width, offsetHeight: height } = el;
    const put = () => {
      const half = width / 2 + EDGE;
      el.style.left = `${Math.max(half, Math.min(window.innerWidth - half, x))}px`;
      el.style.top = `${Math.max(height + EDGE, Math.min(window.innerHeight - EDGE, y))}px`;
      el.style.setProperty("--lean", `${lean}deg`);
    };
    put();
    let frame = requestAnimationFrame(function step(now) {
      const dt = Math.min(50, Math.max(0, now - last));
      last = now;
      if (dt > 0) {
        const near = 1 - Math.exp(-dt / TRAIL_MS);
        const dx = (at.x - x) * near;
        x += dx;
        y += (at.y - y) * near;
        const want = Math.max(-MOST_LEAN, Math.min(MOST_LEAN, (dx / dt) * LEAN_PER_SPEED));
        lean += (want - lean) * (1 - Math.exp(-dt / LEAN_MS));
        put();
      }
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [ref, from, at]);
}
