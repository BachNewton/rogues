/**
 * More about anything in the game: its card, shown large beside it while it's
 * hovered, focused or under the cursor (`DetailsCard` in the kit, which places
 * it). A view says what a thing is with one attribute, `data-details`, holding
 * a key (`detailsKey.ts`); `DetailsLayer` finds the key under the pointer, the
 * focus or the cursor and draws what `detailsData` makes of it.
 *
 * What changes during play and matters now is on the thing itself, as a mark
 * (health, locks, hidden, uses); its card says what those marks mean in words,
 * and what is fixed (stats, ability, rules, Defense, Awareness and Damage). A
 * thing that is no card (an objective, a phase of the round, a partner's pile, a
 * button that is only an icon) has a small one. A card also says what follows from the game as
 * it stands and no mark shows: whom an enemy sees and what it does this round. Those
 * are the engine's answers (`enemySight`, `enemyForecast`). `DetailsView` draws only
 * its props, which `detailsData` derives from a scene; `DetailsLayer` reads no
 * store either, only the page, so the isolation route can draw it beside a view.
 */
import {
  ACTION_RULES,
  type CellId,
  cantMoveTo,
  cardKeywords,
  type EnemyVitals,
  enemyForecast,
  enemyKeywords,
  enemySight,
  type GameState,
  getCardDef,
  getRogueDef,
  injuriesOf,
  type Keyword,
  type LocationDef,
  listed,
  PHASE_RULES,
  type RogueId,
  type RogueNote,
  rogueNotes,
  roomNotes,
  type Uid,
} from "@rogues/engine";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { stateOfCard } from "../game/cardStatus.ts";
import { counted, shownSide } from "../game/describe.ts";
import { type HeldItem, heldItem, heldWords, shownDiscard } from "../game/held.ts";
import { type PhaseData, roundPhases } from "../game/round.ts";
import { keyHint } from "../input/keys.ts";
import { againWords, sameSource } from "../ui/acting.ts";
import { BASIC_ACTIONS, type BasicAction } from "../ui/basicActions.ts";
import { freeArea } from "../ui/freeArea.ts";
import { ACTION_NAMES, actionStopped } from "./Actions.tsx";
import { againData } from "./Again.tsx";
import { stoppedWords } from "./Band.tsx";
import { CardFace, type ItemMarks, itemMarks, RoomFace } from "./Card.tsx";
import { cardNote } from "./cardNote.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { GrownCard, growsHere, makeRoom, placeGrown } from "./Grown.tsx";
import type { Bounds } from "./geometry.ts";
import { DetailsCard } from "./kit.tsx";
import { ObjectiveCardView, type ObjectiveData, objectivesData } from "./Objectives.tsx";
import { gearWords, NOTE_GLYPH, partyData, turnWords } from "./Party.tsx";
import type { Box } from "./placing.ts";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import { RogueCard } from "./RogueCard.tsx";
import { type RogueDetails, RogueDetailsView, rogueDetails } from "./RogueMenu.tsx";
import { roomData } from "./Room.tsx";
import { PHASE_GLYPHS } from "./Round.tsx";
import type { Scene } from "./scene.ts";

export interface RogueCardData extends RogueDetails {
  /** Their health, while they're in the game. */
  health: { now: number; max: number } | null;
  /** Their gear in words, with what of it is held. */
  gear: string;
  /** Where their turn stands; null once they're out of the game. */
  turn: { glyph: GlyphName; text: string } | null;
  /** Who plays them, in words, when that tells rogues apart: "you and Sam". */
  playedBy: string | null;
  hidden: boolean;
  /** What is true of them for now, in the engine's words. */
  notes: RogueNote[];
  /** Their items and allies in play: what each is, its uses left and whether it's exhausted. */
  items: {
    uid: Uid;
    name: string;
    usesLeft: number | null;
    uses: number | null;
    exhausted: boolean;
    /** What of it is held for the action being built up to. */
    held: HeldItem | null;
  }[];
}

/** What is true of an enemy in play now, for its card. */
export interface EnemyFacts {
  /** The rogues it can see, by name, in its room and next to it. */
  sees: string[];
  /** Whether it moves and whom it attacks this round, in the engine's words. */
  forecast: string;
  keywords: Keyword[];
}

export type DetailsData =
  | {
      kind: "card";
      defId: string;
      enemy?: EnemyVitals | undefined;
      /** For an enemy in play. */
      facts?: EnemyFacts | null;
      /** A player card's keywords, and what each means. */
      keywords?: Keyword[];
      /** Its uses and whether it's exhausted, for one in play. */
      item?: ItemMarks | null;
      /** What in the game stops it being used, when only that does. */
      stopped?: string | null;
      note: string | null;
    }
  | {
      kind: "room";
      def: LocationDef;
      locks: number;
      defense: number;
      /** What is attached to it, and what keeps pieces in it for now. */
      notes: { name: string; text: string }[];
      /** Why the acting rogue, next to it, can't move here, when it isn't its locks. */
      note: string | null;
    }
  | {
      kind: "action";
      action: BasicAction;
      text: string;
      note: string | null;
      hint: string | null;
    }
  | { kind: "rogue"; rogue: RogueCardData }
  /** A rogue in the lobby, where no game has them yet. */
  | { kind: "pick"; id: RogueId }
  | { kind: "objective"; objective: ObjectiveData }
  | { kind: "phase"; phase: PhaseData }
  /** A partner's pile or hand. */
  | { kind: "pile"; who: RogueBadge; what: string; count: number }
  | { kind: "button"; name: string; hint: string | null };

/** An enemy's facts, while it's in play. */
function enemyFacts(state: GameState, uid: Uid): EnemyFacts | null {
  if (!state.enemies.some((e) => e.uid === uid)) return null;
  const { here, near } = enemySight(state, uid);
  return {
    sees: [...here, ...near].map((id) => getRogueDef(id).name),
    forecast: enemyForecast(state, uid).text,
    keywords: enemyKeywords(state, uid),
  };
}

function rogueCard(scene: Scene, id: string): DetailsData | null {
  const { state } = scene;
  const r = state.rogues.find((x) => x.id === id);
  if (!r) return null;
  const m = partyData(scene, null).find((x) => x.id === id);
  if (!m) return null;
  const players = [...(m.you ? ["you"] : []), ...m.players];
  const injuries = new Set(injuriesOf(state, r.id).map((c) => c.uid));
  return {
    kind: "rogue",
    rogue: {
      ...rogueDetails(state, r),
      health: r.status === "active" ? { now: r.health, max: r.maxHealth } : null,
      gear: gearWords(m),
      turn: turnWords(m),
      playedBy: players.length > 0 ? listed(players) : null,
      hidden: r.status === "active" && r.hidden,
      notes: r.status === "active" ? rogueNotes(state, r.id) : [],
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
            held: heldItem(scene.held, c.uid),
          };
        }),
    },
  };
}

/** What of an item in play the action being built up to has taken, and gives back if it's backed out of. */
function usingNote({ held }: Scene, uid: Uid): string | null {
  const using = heldItem(held, uid);
  if (!using) return null;
  return (
    [
      using.uses > 0 && `${counted(using.uses, "use")} held`,
      using.exhausts && "About to be exhausted",
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}

/** A room's card, with what is true of it now. */
function roomCard(scene: Scene, cell: CellId): DetailsData | null {
  const place = scene.state.locations.find((l) => l.cell === cell);
  if (!place) return null;
  const room = roomData(scene, cell);
  return {
    kind: "room",
    def: shownSide(place),
    locks: room.locks,
    defense: room.defense,
    notes: [
      ...room.attachments.map(({ name, text, count }) => ({
        name: count > 1 ? `${name} ×${count}` : name,
        text,
      })),
      ...room.notes.map(({ name, text }) => ({ name, text })),
    ],
    note: cantMoveTo(scene.state, cell),
  };
}

/** A basic action's card: what it is, and what stops it now. */
function actionCard(scene: Scene, action: string): DetailsData | null {
  const known = BASIC_ACTIONS.find((a) => a === action);
  if (!known) return null;
  return {
    kind: "action",
    action: known,
    text: ACTION_RULES[known],
    note: actionStopped(scene, known),
    hint: keyHint(known, scene.ui.device),
  };
}

const PILE_NAMES = { discard: "discard pile", deck: "deck", hand: "hand" } as const;

/** What a key's details card shows, from the game as it stands; null for a key that names nothing now. */
export function detailsData(scene: Scene, key: string): DetailsData | null {
  const { state } = scene;
  const [kind, a = "", b = ""] = key.split(":");
  // An id or a name after the second part may hold a colon of its own.
  const rest = key.slice(`${kind}:${a}:`.length);
  switch (kind) {
    case "card": {
      const uid = Number(a);
      const defId = state.cards[uid]?.defId;
      if (!defId) return null;
      const stopped = stoppedWords(stateOfCard(state, uid));
      // What stops it is on the card itself.
      const why = stopped === null ? cardNote(scene, uid) : null;
      return {
        kind: "card",
        defId,
        facts: enemyFacts(state, uid),
        keywords: cardKeywords(getCardDef(defId)),
        item: itemMarks(scene, uid),
        stopped,
        note: [usingNote(scene, uid), why].filter(Boolean).join("\n") || null,
      };
    }
    case "def":
      return { kind: "card", defId: a, keywords: cardKeywords(getCardDef(a)), note: null };
    case "kept": {
      const kept = roomNotes(state, a).find((n) => detailsKey.kept(a, n.by) === key);
      if (!kept) return null;
      // A rogue's own card says it: their ability, and that they're hidden.
      if ("rogue" in kept.by) return rogueCard(scene, kept.by.rogue);
      return { kind: "card", defId: state.cards[kept.by.card]?.defId ?? "", note: kept.text };
    }
    case "rogue":
      return rogueCard(scene, a);
    case "room":
      return roomCard(scene, a);
    case "action":
      return actionCard(scene, a);
    case "pick":
      return { kind: "pick", id: a };
    case "piece": {
      const piece = roomData(scene, a).pieces.find((p) => p.key === rest);
      if (!piece) return null;
      if (piece.kind === "rogue") return rogueCard(scene, piece.rogue);
      return {
        kind: "card",
        defId: piece.defId,
        enemy: { health: piece.health, maxHealth: piece.maxHealth },
        facts: enemyFacts(state, piece.uid),
        note: piece.uids.length > 1 ? `${piece.uids.length} of these here` : null,
      };
    }
    case "objective": {
      const objective = objectivesData(state).all.find((o) => o.id === a);
      return objective ? { kind: "objective", objective } : null;
    }
    case "phase": {
      const phase = roundPhases(state).find((p) => p.id === a);
      return phase ? { kind: "phase", phase } : null;
    }
    case "pile": {
      const r = state.rogues.find((x) => x.id === a);
      if (!r || !(b === "discard" || b === "deck" || b === "hand")) return null;
      return {
        kind: "pile",
        who: rogueBadge(r),
        what: PILE_NAMES[b],
        count: b === "discard" ? shownDiscard(scene, a).length : r[b].length,
      };
    }
    case "button":
      return { kind: "button", name: rest, hint: a || null };
    default:
      return null;
  }
}

/** A rogue's card: who they are, what their frame's marks say in words, and what they carry. */
export function RogueCardView({ rogue }: { rogue: RogueCardData }) {
  return (
    <div className="r-panel r-details-face" data-status={rogue.status}>
      <RogueDetailsView rogue={rogue}>
        <span className="r-details-line">
          {rogue.health && (
            <>
              <Glyph name="damage" />
              {rogue.health.now} of {rogue.health.max} health
              <span className="r-details-sep" />
            </>
          )}
          <Glyph name="gear" />
          {rogue.gear}
        </span>
        {rogue.turn && (
          <span className="r-details-line">
            <Glyph name={rogue.turn.glyph} />
            {rogue.turn.text}
          </span>
        )}
        {rogue.playedBy && (
          <span className="r-details-line">
            <Glyph name="player" />
            Played by {rogue.playedBy}
          </span>
        )}
        {rogue.hidden && (
          <span className="r-details-line">
            <Glyph name="hidden" />
            Hidden
          </span>
        )}
        {rogue.notes.map((n) => (
          <span key={n.text} className="r-details-line r-details-sentence">
            <Glyph name={NOTE_GLYPH[n.kind]} />
            <span>{n.text}</span>
          </span>
        ))}
      </RogueDetailsView>
      {rogue.items.length > 0 && (
        <ul className="r-details-items">
          {rogue.items.map((item) => (
            <li key={item.uid}>
              <span>{item.name}</span>
              <span className="r-details-side">
                {item.usesLeft !== null &&
                  item.uses !== null &&
                  `${item.usesLeft + (item.held?.uses ?? 0)}/${item.uses} uses${heldWords(item.held?.uses ?? 0)}`}
                {item.exhausted && !item.held?.exhausts && (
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
        <strong>Threat phase.</strong> {facts.forecast}
      </span>
      <KeywordLines keywords={facts.keywords} />
    </div>
  );
}

/** Keywords, a line each: its name, and what it means. */
function KeywordLines({ keywords }: { keywords: Keyword[] }) {
  return keywords.map((k) => (
    <span key={k.name}>
      <strong>{k.name}.</strong> {k.text}
    </span>
  ));
}

/** A small card, for a thing that is no card: what it is, a line about it, and what is true of it now. */
function SmallCard({
  title,
  now,
  children,
}: {
  title: ReactNode;
  now?: string | null;
  children?: ReactNode;
}) {
  return (
    <div className="r-panel r-details-small">
      <span className="r-details-title">{title}</span>
      {children && <span className="r-details-line">{children}</span>}
      {now && <span className="r-details-now">{now}</span>}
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
            size="full"
            stopped={data.stopped ?? null}
            {...(data.item ? { item: data.item } : {})}
            {...(data.enemy ? { enemy: data.enemy } : {})}
          />
          {data.facts && <EnemyFactsView facts={data.facts} />}
          {data.keywords && data.keywords.length > 0 && (
            <div className="r-details-note r-details-facts">
              <KeywordLines keywords={data.keywords} />
            </div>
          )}
        </>
      );
    case "rogue":
      return <RogueCardView rogue={data.rogue} />;
    case "room":
      return (
        <>
          <RoomFace def={data.def} size="full" now={{ locks: data.locks, defense: data.defense }} />
          {data.notes.length > 0 && (
            <div className="r-details-note r-details-facts">
              <KeywordLines keywords={data.notes} />
            </div>
          )}
        </>
      );
    case "action": {
      const { name, glyph } = ACTION_NAMES[data.action];
      return (
        <SmallCard
          title={
            <>
              <Glyph name={glyph} />
              {name}
              {data.hint && <span className="r-key">{data.hint}</span>}
            </>
          }
          now={data.note}
        >
          {data.text}
        </SmallCard>
      );
    }
    case "pick":
      return <RogueCard rogue={data.id} size="full" />;
    case "objective":
      return <ObjectiveCardView objective={data.objective} />;
    case "phase": {
      const { id, name, text } = data.phase;
      return (
        <SmallCard
          title={
            <>
              <Glyph name={PHASE_GLYPHS[id]} />
              {name}
            </>
          }
          now={text}
        >
          {PHASE_RULES[id]}
        </SmallCard>
      );
    }
    case "pile":
      return (
        <SmallCard
          title={
            <span>
              <RogueName who={data.who} />
              's {data.what}
            </span>
          }
        >
          {counted(data.count, "card")}
        </SmallCard>
      );
    case "button":
      return (
        <SmallCard
          title={
            <>
              {data.name}
              {data.hint && <span className="r-key">{data.hint}</span>}
            </>
          }
        />
      );
  }
}

/** The line under a details card: what is true of the thing now. */
export function detailsNote(data: DetailsData): string | null {
  return data.kind === "card" || data.kind === "room" ? data.note : null;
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

/**
 * The thing a `data-details` element is part of, for placing, so its card never
 * covers the rest of it: a room's whole card for anything in it, the whole
 * summary for an objective's mark, all of a dialog's header controls for one.
 */
function anchorOf(el: Element): Element {
  return el.closest(".r-room, .r-left-button, .r-sheet-tools") ?? el;
}

/**
 * How long the pointer rests on a thing before its card shows, in
 * milliseconds. A card of the band and a room's card are both large, so
 * neither starts for a pointer only on its way past; from one card of the band
 * to the next there is no wait.
 */
function restOn(next: Element, shown: Element | null): number {
  if (growsHere(next)) return shown && growsHere(shown) ? 0 : 90;
  return next.closest(".r-room-top") ? 350 : 0;
}

/** The thing with details under the keyboard's or gamepad's cursor, if any: a button in a menu that's open, then a thing in the game. */
function underCursor(): DetailsOn | null {
  const el =
    document.querySelector('[data-focused="true"][data-details]') ??
    document.querySelector(
      '[data-cursor="true"][data-details], [data-cursor="true"] > [data-details]',
    );
  const key = el?.getAttribute("data-details");
  return el && key ? { key, el } : null;
}

/**
 * The one details card on screen: for the innermost thing with
 * `data-details` under the pointer, else the one focused from the keyboard,
 * else the one under the cursor. It goes when the pointer leaves, anything is
 * pressed, something is picked up, or the map moves. A card of the band grows
 * where it lies instead (`Grown.tsx`), and stays while it's held up.
 */
export function DetailsLayer({
  scene,
  viewport,
  wide = false,
  onMove,
}: {
  scene: Scene;
  viewport: Bounds;
  /** No game is on screen, so a card may go anywhere in the window. */
  wide?: boolean;
  /** Subscribes to the map starting to move, which puts the card away; returns the unsubscribe. */
  onMove?: (fn: () => void) => () => void;
}) {
  const [pointed, setPointed] = useState<DetailsOn | null>(null);
  const [shown, setShown] = useState<{
    on: DetailsOn;
    at: Box;
    avoid: Box[];
    dialog: boolean;
  } | null>(null);
  const grown = shown && growsHere(shown.on.el) ? shown.on.el : null;
  const pointedAt = useRef<Element | null>(null);
  pointedAt.current = pointed?.el ?? null;

  useEffect(() => {
    const on = (target: EventTarget | null): DetailsOn | null => {
      const el = target instanceof Element ? target.closest("[data-details]") : null;
      const key = el?.getAttribute("data-details");
      return el && key ? { key, el } : null;
    };
    let waiting: { el: Element; timer: ReturnType<typeof setTimeout> } | null = null;
    const keep = (next: DetailsOn | null) => {
      if (waiting) clearTimeout(waiting.timer);
      waiting = null;
      setPointed((was) => (was?.el === next?.el && was?.key === next?.key ? was : next));
    };
    /**
     * Where the pointer was last let go, and on what. What comes under it as it
     * rests there isn't what the player points at (a card closing up in the
     * hand, the room something was just put on), until it moves.
     */
    let letGo: { x: number; y: number; key: string | null } | null = null;
    let pressed: { x: number; y: number; key: string | null } | null = null;
    const moved = (e: PointerEvent, from: { x: number; y: number }, by: number) =>
      Math.hypot(e.clientX - from.x, e.clientY - from.y) > by;
    const press = (e: PointerEvent) => {
      letGo = null;
      pressed = { x: e.clientX, y: e.clientY, key: on(e.target)?.key ?? null };
    };
    const release = (e: PointerEvent) => {
      const dragged = !pressed || moved(e, pressed, 8);
      letGo = { x: e.clientX, y: e.clientY, key: dragged ? null : (pressed?.key ?? null) };
      if (dragged) keep(null);
    };
    const move = (e: PointerEvent) => {
      if (!letGo || !moved(e, letGo, 3)) return;
      letGo = null;
      over(e);
    };
    const over = (e: PointerEvent) => {
      const next = on(e.target);
      if (letGo && !moved(e, letGo, 3) && next?.key !== letGo.key) {
        keep(null);
        return;
      }
      if (waiting && waiting.el === next?.el) return;
      const rest = next && next.el !== pointedAt.current ? restOn(next.el, pointedAt.current) : 0;
      keep(rest > 0 ? null : next);
      if (next && rest > 0) waiting = { el: next.el, timer: setTimeout(() => keep(next), rest) };
    };
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) keep(null);
    };
    const down = () => keep(null);
    const focus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches(":focus-visible")) keep(on(e.target));
    };
    const blur = () => keep(null);
    // On the window, before what takes a press for its own (`input/useTaking.ts`).
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointermove", move, true);
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    const stop = onMove?.(() => keep(null));
    return () => {
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      stop?.();
      if (waiting) clearTimeout(waiting.timer);
    };
  }, [onMove]);

  const { ui } = scene;
  // Measured again after every change on screen; it settles, since an unchanged place sets nothing.
  useLayoutEffect(() => {
    const found = pointed?.el.isConnected ? pointed : ui.cursorVisible ? underCursor() : null;
    // What a thing is can change while it's pointed at: a button that opens becomes one that closes.
    const key = found?.el.getAttribute("data-details");
    const on = found && key ? { ...found, key } : null;
    // What is picked up is about where it can go; only a card held up stays to be read.
    if (!on || ui.taken?.how === "drag" || (ui.taken && !growsHere(on.el))) {
      setShown(null);
      return;
    }
    const anchor = anchorOf(on.el);
    // Never over what the game is asking the player to click, or a menu that's open.
    const avoid = [...document.querySelectorAll('[data-target="true"], .r-menu')]
      .filter((el) => !el.contains(anchor) && !anchor.contains(el))
      .map(boxOf);
    const next = {
      on,
      at: boxOf(anchor),
      avoid,
      dialog: anchor.closest('[role="dialog"]') !== null,
    };
    setShown((was) =>
      was?.on.el === on.el &&
      was.on.key === on.key &&
      JSON.stringify([was.at, was.avoid]) === JSON.stringify([next.at, next.avoid])
        ? was
        : next,
    );
  });

  // After every change on screen: where the cards are is the row's to say.
  useLayoutEffect(() => makeRoom(grown?.isConnected ? grown : null));

  if (!shown) return null;
  const data = detailsData(scene, shown.on.key);
  if (!data) return null;
  const uid = shown.on.key.startsWith("card:") ? Number(shown.on.key.slice(5)) : null;
  const refusal = uid !== null && ui.refusal?.uid === uid ? ui.refusal : null;
  if (grown && uid !== null && data.kind === "card") {
    const source = { kind: "card", card: uid } as const;
    return (
      <GrownCard
        key={uid}
        at={placeGrown(grown)}
        card={{
          uid,
          defId: data.defId,
          item: data.item ?? null,
          stopped: data.stopped ?? null,
          note: refusal ? null : data.note,
          keywords: data.keywords ?? [],
          selected: ui.taken !== null && sameSource(ui.taken.source, source),
          again: againData(ui, againWords(ui.taken, source)),
          refusal,
        }}
      />
    );
  }
  // One that just refused says why instead.
  if (refusal) return null;
  return (
    <DetailsCard
      at={shown.at}
      // A dialog is over the whole HUD, so its card has the whole window.
      within={shown.dialog || wide ? { x: 0, y: 0, ...viewport } : freeArea(viewport)}
      overDialog={shown.dialog}
      avoid={shown.avoid}
      note={detailsNote(data)}
      kind={data.kind}
    >
      <DetailsView data={data} />
    </DetailsCard>
  );
}
