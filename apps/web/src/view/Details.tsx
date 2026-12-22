/**
 * More about anything in the game: its card, shown large beside it while it's
 * hovered, focused or under the cursor (`DetailsCard` in the kit, which places
 * it). A view says what a thing is with one attribute, `data-details`, holding
 * a key (`detailsKey.ts`); `DetailsLayer` finds the key under the pointer, the
 * focus or the cursor and draws what `detailsData` makes of it.
 *
 * What changes during play and matters now is on the thing itself (health,
 * locks, hidden, uses); what is fixed is on its card (stats, ability, rules,
 * Defense, Awareness and Damage). A card also says what follows from the game as
 * it stands and no mark shows: whom a rogue is hidden from when only some
 * enemies there can't see them, whom an enemy sees and what it does next. Those
 * are the engine's answers (`hidingOf`, `enemySight`, `enemyMove`). `DetailsView` draws only its props, which
 * `detailsData` derives from a scene; `DetailsLayer` reads no store either, only
 * the page, so the isolation route can draw it beside a view.
 */
import {
  enemyKeywords,
  enemyMove,
  enemySight,
  type GameState,
  getCardDef,
  getRogueDef,
  hidingOf,
  injuriesOf,
  type Keyword,
  type RogueId,
  type Uid,
} from "@rogues/engine";
import { useEffect, useLayoutEffect, useState } from "react";
import { freeArea } from "../ui/freeArea.ts";
import { cardNote } from "./Band.tsx";
import { CardFace } from "./Card.tsx";
import { Glyph } from "./Glyph.tsx";
import type { Bounds } from "./geometry.ts";
import { type Box, DetailsCard } from "./kit.tsx";
import { listed } from "./Now.tsx";
import { type RogueDetails, RogueDetailsView, rogueDetails } from "./RogueMenu.tsx";
import { type EnemyMarks, roomData } from "./Room.tsx";
import type { Scene } from "./scene.ts";

export interface RogueCardData extends RogueDetails {
  gear: number;
  withBarlo: boolean;
  /** The enemies in their room they are hidden from, in words, when others there see them; null otherwise: their token and frame say it. */
  hiddenFrom: string | null;
  /** Their items in play: what each is, its uses left and whether it's exhausted. */
  items: {
    uid: Uid;
    name: string;
    usesLeft: number | null;
    uses: number | null;
    exhausted: boolean;
  }[];
}

/** What is true of an enemy in play now, for its card. */
export interface EnemyFacts {
  /** The rogues it can see, by name, in its room and next to it. */
  sees: string[];
  /** What it does when enemies next move, in the engine's words. */
  move: string;
  keywords: Keyword[];
}

export type DetailsData =
  | {
      kind: "card";
      defId: string;
      enemy?: EnemyMarks | undefined;
      /** For an enemy in play. */
      facts?: EnemyFacts | null;
      note: string | null;
    }
  | { kind: "rogue"; rogue: RogueCardData };

/** The enemies in a rogue's room they are hidden from, when others there see them: "Varick and 1 of 2 Imperial Guards". */
function hiddenFrom(state: GameState, id: RogueId): string | null {
  const { from, all } = hidingOf(state, id);
  if (all || from.length === 0) return null;
  const cell = state.rogues.find((r) => r.id === id)?.location;
  const here = state.enemies.filter((e) => e.location === cell);
  const names = [...new Set(here.filter((e) => from.includes(e.uid)).map((e) => e.defId))].map(
    (defId) => {
      // "Varick, the Prison Warden" is Varick in a list of names.
      const name = getCardDef(defId).name.split(",")[0] ?? "";
      const same = here.filter((e) => e.defId === defId);
      const unseen = same.filter((e) => from.includes(e.uid)).length;
      if (same.length === 1) return name;
      return unseen === same.length ? `${unseen} ${name}s` : `${unseen} of ${same.length} ${name}s`;
    },
  );
  return listed(names);
}

/** An enemy's facts, while it's in play. */
function enemyFacts(state: GameState, uid: Uid): EnemyFacts | null {
  if (!state.enemies.some((e) => e.uid === uid)) return null;
  const { here, near } = enemySight(state, uid);
  return {
    sees: [...here, ...near].map((id) => getRogueDef(id).name),
    move: enemyMove(state, uid).text,
    keywords: enemyKeywords(state, uid),
  };
}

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
      hiddenFrom: hiddenFrom(state, r.id),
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
      return { kind: "card", defId, facts: enemyFacts(state, uid), note: cardNote(scene, uid) };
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
          facts: enemyFacts(state, Number(piece.key.slice("enemy:".length))),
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
        {rogue.hiddenFrom && (
          <span className="r-details-line">
            <Glyph name="hidden" />
            Hidden from {rogue.hiddenFrom}
          </span>
        )}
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

/** Under an enemy's face: whom it sees, what it does in the threat phase, and its keywords. */
export function EnemyFactsView({ facts }: { facts: EnemyFacts }) {
  return (
    <div className="r-details-note r-details-facts">
      <span>
        <strong>Sees</strong>{" "}
        {facts.sees.length > 0 ? listed(facts.sees) : "no rogue in its room or next to it"}
      </span>
      <span>
        <strong>Threat phase.</strong> {facts.move}
      </span>
      {facts.keywords.map((k) => (
        <span key={k.name}>
          <strong>{k.name}.</strong> {k.text}
        </span>
      ))}
    </div>
  );
}

/** The face a details card shows. */
export function DetailsView({ data }: { data: DetailsData }) {
  switch (data.kind) {
    case "card":
      return (
        <>
          <CardFace
            defId={data.defId}
            size="large"
            {...(data.enemy ? { enemy: data.enemy } : {})}
          />
          {data.facts && <EnemyFactsView facts={data.facts} />}
        </>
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
