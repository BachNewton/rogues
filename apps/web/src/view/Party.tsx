/**
 * A rogue's frame: who they are, who plays them, their health, gear and
 * status, and their actions while they act. The round strip (`Round.tsx`) has one for each. A pure view: it draws only its props, which
 * `partyData` derives from a scene.
 */
import {
  type GameState,
  getCardDef,
  injuriesOf,
  nextRogue,
  type RogueId,
  type RogueNote,
  type RogueState,
  rogueNotes,
  type TurnState,
  turnState,
} from "@rogues/engine";
import {
  type HeldActions,
  heldGear,
  heldWords,
  markAt,
  type TurnActions,
  turnActions,
} from "../game/held.ts";
import { anchor } from "../game/motions.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** Health at or under this shows in the danger colour. */
export const LOW_HEALTH = 2;
/** Barlo's card: what his mark on a rogue who brings him along shows. */
const BARLO = "barlo";
/** Players' names show beside the rogue's while they fit in this many characters; past it, a count. */
const NAMES_FIT = 10;

export interface PartyMember extends RogueBadge {
  status: RogueState["status"];
  health: number;
  maxHealth: number;
  gear: number;
  /** What is held of their gear, on top of what is left (`heldCosts`). */
  heldGear: number;
  hidden: boolean;
  /** The injuries in front of this rogue: each card's uid and name. */
  injuries: { uid: number; name: string }[];
  withBarlo: boolean;
  /** What is true of them for now: a free move waiting, something keeping them in their room, a test their turn ends with. */
  notes: RogueNote[];
  turn: TurnState;
  /**
   * While the opening hands are being settled: whether this rogue is still
   * choosing cards to replace, or has settled theirs. Null at any other time.
   */
  opening: "choosing" | "ready" | null;
  actions: TurnActions;
  /** This rogue's hand and cards in play are on screen. */
  viewing: boolean;
  /** A hand-over just brought this rogue on screen: their frame says so for a moment. */
  arriving: boolean;
  /** This player holds this rogue. Not said on a game they play alone, where it tells nothing apart. */
  you: boolean;
  /** Who else holds this rogue, by name: seats are shared, so it can be someone on a seat that is also `you`. */
  players: string[];
  /** Nobody holds this rogue: no one can act for them until someone takes the seat. */
  vacant: boolean;
  /** Their menu is open. */
  open: boolean;
  /** Their turn comes when the acting rogue's ends. */
  upNext: boolean;
  /** A window, test or choice asks them while someone else acts, or nobody does: the game waits on them. */
  asked: boolean;
}

/** Who holds a rogue's seat, for their frame; nothing when who is in the room isn't known. */
function seatOf(
  { state, seats, online }: Scene,
  rogue: RogueId,
): Pick<PartyMember, "you" | "players" | "vacant"> {
  if (!online) return { you: false, players: [], vacant: false };
  const mine = seats.includes(rogue);
  const players = online.players
    .filter((p) => p.seats.includes(rogue))
    .map((p) => p.name.trim() || "Someone");
  const alone =
    seats.length === state.rogues.length && online.players.every((p) => p.seats.length === 0);
  return { you: mine && !alone, players, vacant: !mine && players.length === 0 };
}

/** The rogues who have settled their opening hand, while the opening hands are what the round is at; null at any other time. */
function settledHands(state: GameState): Set<RogueId> | null {
  if (state.phase !== "openingHands") return null;
  return new Set(state.log.flatMap((e) => (e.type === "handReplaced" ? [e.rogue] : [])));
}

/** Every rogue, in seat order. */
export function partyData(scene: Scene, viewed: RogueId | null): PartyMember[] {
  const { state } = scene;
  const settled = settledHands(state);
  const next = nextRogue(state);
  const prompt = state.pending;
  return state.rogues.map((r) => ({
    ...rogueBadge(r),
    status: r.status,
    health: r.health,
    maxHealth: r.maxHealth,
    gear: r.gear,
    heldGear: heldGear(scene.held, r.id),
    hidden: r.hidden,
    injuries: injuriesOf(state, r.id).map((c) => {
      const card = state.cards[c.uid];
      return { uid: c.uid, name: card ? getCardDef(card.defId).name : "Injury" };
    }),
    withBarlo: r.withBarlo,
    notes: r.status === "active" ? rogueNotes(state, r.id) : [],
    turn: turnState(state, r.id),
    opening: settled === null ? null : settled.has(r.id) ? "ready" : "choosing",
    actions: turnActions(r, scene.held),
    viewing: r.id === viewed,
    arriving: scene.ui.handOver?.to === r.id,
    ...seatOf(scene, r.id),
    open: scene.ui.menu?.kind === "rogue" && scene.ui.menu.rogue === r.id,
    upNext: r.id === next,
    asked:
      prompt !== null &&
      prompt.kind !== "action" &&
      prompt.kind !== "mulligan" &&
      prompt.players.includes(r.id) &&
      state.activeRogue !== r.id,
  }));
}

/** A rogue's gear in words, with what of it is held: "5 gear, 2 held". */
export function gearWords(m: Pick<PartyMember, "gear" | "heldGear">): string {
  return `${m.gear + m.heldGear} gear${heldWords(m.heldGear)}`;
}

/** The acting rogue's actions in words, with what of them is held: "4 of 4 actions left, 1 held", "4 of 4 actions left, and 1 for an event". */
export function actionWords({ any, event }: TurnActions): string {
  const own = `${any.left + any.held} of ${any.each} actions left${heldWords(any.held)}`;
  if (!event) return own;
  const forEvent = event.left + event.held;
  return `${own}, and ${forEvent || "none"} for an event${heldWords(event.held)}`;
}

/**
 * The pips of a turn's actions: each one left, held for the action being built
 * up to, or spent. One that only an event can spend comes last, a diamond
 * where the rest are round.
 */
export function ActionPips({ className, actions }: { className: string; actions: TurnActions }) {
  const { any, event } = actions;
  const pips = (of: HeldActions) =>
    Array.from({ length: of.each }, (_, i) => markAt(i, of.left, of.held));
  return (
    <>
      {pips(any).map((on, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a pip is its place in the row
        <span key={i} className={className} data-on={on} />
      ))}
      {event &&
        pips(event).map((on, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a pip is its place in the row
          <span key={i} className={className} data-for="event" data-on={on} />
        ))}
    </>
  );
}

/** A rogue's gear: what they have, and how much of it is held for the action being built up to. */
export function GearCount({ gear, held }: { gear: number; held: number }) {
  return (
    <>
      <b>{gear + held}</b>
      {held > 0 && <span className="r-held">−{held}</span>}
    </>
  );
}

/** Everything a frame shows, in words: its name for screen readers. */
function describe(m: PartyMember): string {
  const bits: string[] = [];
  if (m.status === "dead") bits.push("dead");
  else if (m.status === "escaped") bits.push("escaped");
  else {
    if (m.opening) bits.push(OPENING[m.opening]);
    else if (m.turn === "offered" || m.turn === "acting") {
      bits.push(`acting, ${actionWords(m.actions)}`);
    } else if (m.turn === "held") bits.push(HELD.said);
    else bits.push(m.turn === "done" ? "turn done" : "waiting");
    bits.push(`${m.health} of ${m.maxHealth} health`, gearWords(m));
    if (m.hidden) bits.push("hidden");
    bits.push(...m.injuries.map((i) => i.name));
    if (m.withBarlo) bits.push("with Barlo");
    bits.push(...m.notes.map((n) => n.text));
  }
  if (m.you) bits.push("your seat");
  if (m.players.length > 0) bits.push(`played by ${m.players.join(", ")}`);
  if (m.vacant) bits.push(OPEN_SEAT);
  return `${m.name}: ${bits.join(", ")}`;
}

/** A rogue's health and gear, as their frame shows them: a heart and a segment per point of health, then the gear. */
export function VitalsView({
  m,
  who,
}: {
  m: Pick<PartyMember, "health" | "maxHealth" | "gear" | "heldGear">;
  /** Whose they are, on their frame: what changes them moves to them (`game/motions.ts`). */
  who?: RogueId;
}) {
  return (
    <>
      <span className="r-frame-health" data-motion={who && anchor.health(who)}>
        <span className="r-frame-heart">
          <Glyph name="damage" />
        </span>
        <span className="r-frame-bar">
          {Array.from({ length: m.maxHealth }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are positional
            <span key={i} className="r-frame-seg" data-on={i < m.health} />
          ))}
        </span>
        <span className="r-frame-n">
          {m.health}/{m.maxHealth}
        </span>
      </span>
      <span className="r-frame-gear" data-motion={who && anchor.gear(who)}>
        <Glyph name="gear" />
        <GearCount gear={m.gear} held={m.heldGear} />
      </span>
    </>
  );
}
/** What a rogue's card says of their opening hand. */
const OPENING = {
  choosing: "choosing cards to replace",
  ready: "opening hand settled",
} as const;

/** What a frame's hourglass means, for a rogue who has held their turn: on their card, and in full. */
const HELD = {
  label: "Held their turn: still to act this round",
  said: "held their turn, still to act",
} as const;

/** Where a rogue's turn stands, in words, for their card: what their frame's pips, hourglass and tick mean. Null once they're out of the game. */
export function turnWords(
  m: Pick<PartyMember, "turn" | "opening" | "actions">,
): { glyph: GlyphName; text: string } | null {
  if (m.turn === "out") return null;
  if (m.opening) {
    const said = OPENING[m.opening];
    return { glyph: "round", text: said.charAt(0).toUpperCase() + said.slice(1) };
  }
  switch (m.turn) {
    case "offered":
    case "acting":
      return { glyph: "round", text: `Acting: ${actionWords(m.actions)}` };
    case "held":
      return { glyph: "held", text: HELD.label };
    case "done":
      return { glyph: "success", text: "Turn done" };
    case "waiting":
      return { glyph: "round", text: "Still to act this round" };
  }
}

/** What an open seat's frame says in full. */
const OPEN_SEAT = "no player: nobody can act for them until someone takes this seat";

/**
 * A status mark: its icon. One that is a card (an injury, Barlo) shows that
 * card when hovered; one that isn't (hidden, a free move, being kept in their
 * room, a test their turn ends with) is on the rogue's own card.
 */
export function Mark({
  glyph,
  label,
  kind,
  details,
}: {
  glyph: GlyphName;
  label: string;
  kind: string;
  /** The card it stands for (`detailsKey`). */
  details?: string;
}) {
  return (
    <span
      className="r-frame-mark"
      data-kind={kind}
      data-details={details}
      aria-label={label}
      role="img"
    >
      <Glyph name={glyph} />
    </span>
  );
}

/** What each of the engine's notes on a rogue is drawn as. */
export const NOTE_GLYPH: Record<RogueNote["kind"], GlyphName> = {
  freeMove: "move",
  kept: "kept",
  owed: "owed",
};

/** A rogue's status marks, as their frame and their plate show them. */
export function Marks({
  m,
}: {
  m: Pick<PartyMember, "hidden" | "injuries" | "withBarlo" | "notes">;
}) {
  return (
    <>
      {m.notes.map((n) => (
        <Mark key={n.text} glyph={NOTE_GLYPH[n.kind]} kind={n.kind} label={n.text} />
      ))}
      {m.hidden && <Mark glyph="hidden" kind="hidden" label="Hidden" />}
      {m.injuries.map((injury) => (
        <Mark
          key={injury.uid}
          glyph="injury"
          kind="injury"
          label={injury.name}
          details={detailsKey.card(injury.uid)}
        />
      ))}
      {m.withBarlo && (
        <Mark glyph="ally" kind="ally" label="With Barlo" details={detailsKey.def(BARLO)} />
      )}
    </>
  );
}

/** Whether a frame's marks need the room of who plays them, which is on the rogue's card too: the pips of a turn leave room for fewer. */
function crowded(m: PartyMember): boolean {
  const marks = m.notes.length + m.injuries.length + (m.hidden ? 1 : 0) + (m.withBarlo ? 1 : 0);
  return marks > (m.turn === "offered" || m.turn === "acting" ? 2 : 3);
}

/** Where a rogue's turn stands, as a step of the round: finished, now, or still to come. */
const STEP: Record<TurnState, "done" | "now" | "next"> = {
  offered: "now",
  acting: "now",
  waiting: "next",
  held: "next",
  done: "done",
  out: "done",
};

/**
 * A rogue's frame. Pressing it opens their menu
 * (`RogueMenu.tsx`). A rogue who dies or escapes keeps their frame, faded.
 */
export function FrameView({
  m,
  onSelect,
}: {
  m: PartyMember;
  onSelect?: (rogue: RogueId) => void;
}) {
  const label = describe(m);
  const out = m.status !== "active";
  const names = m.players.join(", ");
  const seat = out || !crowded(m);
  return (
    <button
      type="button"
      className="r-step r-frame"
      data-step={STEP[m.turn]}
      data-status={m.status}
      data-viewing={m.viewing}
      data-arriving={m.arriving}
      data-low={m.status === "active" && m.health <= LOW_HEALTH}
      data-open={m.open}
      data-up-next={m.upNext || undefined}
      data-asked={m.asked || undefined}
      aria-haspopup="menu"
      aria-expanded={m.open}
      aria-label={label}
      data-details={detailsKey.rogue(m.id)}
      onClick={() => onSelect?.(m.id)}
    >
      <span className="r-frame-head">
        <RogueName who={m} />
        {seat && m.you && <span className="r-frame-you">You</span>}
        {seat &&
          m.players.length > 0 &&
          (m.players.length === 1 && names.length <= NAMES_FIT ? (
            <span className="r-frame-player">{names}</span>
          ) : (
            <span className="r-frame-players">
              <Glyph name="player" />
              {m.players.length}
            </span>
          ))}
        {m.vacant && <span className="r-frame-open">No player</span>}
        <span className="r-frame-marks">{!out && <Marks m={m} />}</span>
        <span className="r-frame-turn">
          {(m.turn === "offered" || m.turn === "acting") && (
            <span className="r-frame-pips" data-motion={anchor.actions(m.id)}>
              <ActionPips className="r-frame-pip" actions={m.actions} />
            </span>
          )}
          {m.turn === "held" && (
            <span className="r-frame-held">
              <Glyph name="held" />
            </span>
          )}
          {m.turn === "done" && (
            <span className="r-frame-done">
              <Glyph name="success" />
            </span>
          )}
        </span>
      </span>
      <span className="r-frame-foot">
        {out ? (
          <span className="r-frame-out">
            <Glyph name={m.status === "dead" ? "dead" : "escaped"} />
            {m.status === "dead" ? "Dead" : "Escaped"}
          </span>
        ) : (
          <VitalsView m={m} who={m.id} />
        )}
      </span>
    </button>
  );
}
