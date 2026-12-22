/**
 * More about anything in the game: its card, shown large beside it while it's
 * hovered, focused or under the cursor (`DetailsCard` in the kit, which places
 * it). A view says what a thing is with one attribute, `data-details`, holding
 * a key (`detailsKey.ts`); `DetailsLayer` finds the key under the pointer, the
 * focus or the cursor and draws what `detailsData` makes of it.
 *
 * What changes during play and matters now is on the thing itself (health,
 * locks, hidden, uses); what is fixed is on its card (stats, ability, rules,
 * Defense, Awareness and Damage). `DetailsView` draws only its props, which
 * `detailsData` derives from a scene; `DetailsLayer` reads no store either, only
 * the page, so the isolation route can draw it beside a view.
 */
import { getCardDef, injuriesOf, type Uid } from "@rogues/engine";
import { useEffect, useLayoutEffect, useState } from "react";
import { freeArea } from "../ui/freeArea.ts";
import { cardNote } from "./Band.tsx";
import { CardFace } from "./Card.tsx";
import { Glyph } from "./Glyph.tsx";
import type { Bounds } from "./geometry.ts";
import { type Box, DetailsCard } from "./kit.tsx";
import { type RogueDetails, RogueDetailsView, rogueDetails } from "./RogueMenu.tsx";
import { type EnemyMarks, roomData } from "./Room.tsx";
import type { Scene } from "./scene.ts";

export interface RogueCardData extends RogueDetails {
  gear: number;
  withBarlo: boolean;
  /** Their items in play: what each is, its uses left and whether it's exhausted. */
  items: {
    uid: Uid;
    name: string;
    usesLeft: number | null;
    uses: number | null;
    exhausted: boolean;
  }[];
}

export type DetailsData =
  | {
      kind: "card";
      defId: string;
      enemy?: EnemyMarks | undefined;
      note: string | null;
    }
  | { kind: "rogue"; rogue: RogueCardData };

function rogueCard(scene: Scene, id: string): DetailsData | null {
  const { state } = scene;
  const r = state.rogues.find((x) => x.id === id);
  if (!r) return null;
  const injuries = new Set(injuriesOf(state, r.id).map((c) => c.uid));
  return {
    kind: "rogue",
    rogue: {
      ...rogueDetails(state, r),
      gear: r.gear,
      withBarlo: r.withBarlo,
      items: r.inPlay
        .filter((c) => !injuries.has(c.uid))
        .map((c) => {
          const def = getCardDef(state.cards[c.uid]?.defId ?? "");
          return {
            uid: c.uid,
            name: def.name,
            usesLeft: c.usesLeft,
            uses: def.category === "player" ? def.uses : null,
            exhausted: c.exhausted,
          };
        }),
    },
  };
}

/** What a key's details card shows, from the game as it stands; null for a key that names nothing now. */
export function detailsData(scene: Scene, key: string): DetailsData | null {
  const { state } = scene;
  const [kind, a = ""] = key.split(":");
  switch (kind) {
    case "card": {
      const uid = Number(a);
      const defId = state.cards[uid]?.defId;
      if (!defId) return null;
      // Its uses and whether it's exhausted are on the card where it lies: this shows its cost and rules.
      return { kind: "card", defId, note: cardNote(scene, uid) };
    }
    case "def":
      return { kind: "card", defId: a, note: null };
    case "rogue":
      return rogueCard(scene, a);
    case "piece": {
      const piece = roomData(scene, a).pieces.find(
        (p) => p.key === key.slice(`piece:${a}:`.length),
      );
      if (piece?.rogue) return rogueCard(scene, piece.rogue);
      if (piece?.enemy) {
        return {
          kind: "card",
          defId: piece.enemy.defId,
          enemy: piece.enemy,
          note: piece.count > 1 ? `${piece.count} of these here` : null,
        };
      }
      return null;
    }
    default:
      return null;
  }
}

/** A rogue's card: who they are, and what they carry that their token doesn't show. */
export function RogueCardView({ rogue }: { rogue: RogueCardData }) {
  return (
    <div className="r-panel r-details-face" data-status={rogue.status}>
      <RogueDetailsView rogue={rogue}>
        <span className="r-details-line">
          <Glyph name="gear" />
          {rogue.gear} gear
          {rogue.withBarlo && (
            <>
              <span className="r-details-sep" />
              <Glyph name="ally" />
              With Barlo
            </>
          )}
        </span>
      </RogueDetailsView>
      {rogue.items.length > 0 && (
        <ul className="r-details-items">
          {rogue.items.map((item) => (
            <li key={item.uid}>
              <span>{item.name}</span>
              <span className="r-details-side">
                {item.usesLeft !== null &&
                  item.uses !== null &&
                  `${item.usesLeft}/${item.uses} uses`}
                {item.exhausted && (
                  <>
                    {" "}
                    <Glyph name="recharge" />
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The face a details card shows. */
export function DetailsView({ data }: { data: DetailsData }) {
  switch (data.kind) {
    case "card":
      return data.enemy ? (
        <CardFace defId={data.defId} size="large" enemy={data.enemy} />
      ) : (
        <CardFace defId={data.defId} size="large" />
      );
    case "rogue":
      return <RogueCardView rogue={data.rogue} />;
  }
}

/** The line under a details card: what is true of the thing now. */
export function detailsNote(data: DetailsData): string | null {
  return data.kind === "card" ? data.note : null;
}

/** What a details card is about: the key on the thing, and the thing on screen. */
interface DetailsOn {
  key: string;
  el: Element;
}

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

/** The thing a `data-details` element is part of, for placing: a room's whole card for anything in it. */
function anchorOf(el: Element): Element {
  return el.closest(".r-room") ?? el;
}

/** The thing with details under the keyboard's or gamepad's cursor, if any. */
function underCursor(): DetailsOn | null {
  const el = document.querySelector('[data-cursor="true"][data-details]');
  const key = el?.getAttribute("data-details");
  return el && key ? { key, el } : null;
}

/**
 * The one details card on screen: for the innermost thing with
 * `data-details` under the pointer, else the one focused from the keyboard,
 * else the one under the cursor. It goes when the pointer leaves, anything is
 * pressed, a card is dragged, or the map moves.
 */
export function DetailsLayer({
  scene,
  viewport,
  onMove,
}: {
  scene: Scene;
  viewport: Bounds;
  /** Subscribes to the map starting to move, which puts the card away; returns the unsubscribe. */
  onMove?: (fn: () => void) => () => void;
}) {
  const [pointed, setPointed] = useState<DetailsOn | null>(null);
  const [shown, setShown] = useState<{ on: DetailsOn; at: Box; avoid: Box[] } | null>(null);

  useEffect(() => {
    const on = (target: EventTarget | null): DetailsOn | null => {
      const el = target instanceof Element ? target.closest("[data-details]") : null;
      const key = el?.getAttribute("data-details");
      return el && key ? { key, el } : null;
    };
    const keep = (next: DetailsOn | null) =>
      setPointed((was) => (was?.el === next?.el && was?.key === next?.key ? was : next));
    const over = (e: PointerEvent) => keep(on(e.target));
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) keep(null);
    };
    const down = () => keep(null);
    const focus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) keep(on(e.target));
    };
    const blur = () => keep(null);
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    const stop = onMove?.(() => keep(null));
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      stop?.();
    };
  }, [onMove]);

  const { ui } = scene;
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again after every change on screen
  useLayoutEffect(() => {
    const on = pointed?.el.isConnected ? pointed : ui.cursorVisible ? underCursor() : null;
    if (!on || ui.dragging) {
      setShown(null);
      return;
    }
    const anchor = anchorOf(on.el);
    // Never over what the game is asking the player to click, or a menu that's open.
    const avoid = [...document.querySelectorAll('[data-target="true"], .r-menu, .r-card-menu')]
      .filter((el) => !el.contains(anchor) && !anchor.contains(el))
      .map(boxOf);
    const next = { on, at: boxOf(anchor), avoid };
    setShown((was) =>
      was?.on.el === on.el &&
      was.on.key === on.key &&
      JSON.stringify([was.at, was.avoid]) === JSON.stringify([next.at, next.avoid])
        ? was
        : next,
    );
  }, [pointed, scene, viewport]);

  if (!shown) return null;
  const data = detailsData(scene, shown.on.key);
  if (!data) return null;
  // A card whose menu is open already shows large there; one that just refused says why instead.
  const uid = shown.on.key.startsWith("card:") ? Number(shown.on.key.slice(5)) : null;
  if (
    uid !== null &&
    (ui.refusal?.uid === uid || (ui.menu?.kind === "card" && ui.menu.uid === uid))
  )
    return null;
  return (
    <DetailsCard
      at={shown.at}
      within={freeArea(viewport)}
      avoid={shown.avoid}
      note={detailsNote(data)}
      kind={data.kind}
    >
      <DetailsView data={data} />
    </DetailsCard>
  );
}
