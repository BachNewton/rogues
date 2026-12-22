/**
 * A rogue's frame: who they are, who plays them, their health, gear and
 * status, and their actions while they act. It is the rogue's step in the
 * round strip (`Round.tsx`). A pure view: it draws only its props, which
 * `partyData` derives from a scene.
 */
import {
  type GameState,
  getCardDef,
  injuriesOf,
  nextRogue,
  type RogueId,
  type RogueState,
  type TurnState,
  turnState,
} from "@rogues/engine";
import { anchor } from "../game/motions.ts";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** Health at or under this shows in the danger colour. */
export const LOW_HEALTH = 2;
/** Actions in a turn: one pip each on the acting rogue's frame and plate. */
export const ACTIONS = 4;
/** Barlo's card: what his mark on a rogue who brings him along shows. */
const BARLO = "barlo";
/** Players' names show beside the rogue's while they fit in this many characters; past it, a count. */
const NAMES_FIT = 10;

export interface PartyMember extends RogueBadge {
  status: RogueState["status"];
  health: number;
  maxHealth: number;
  gear: number;
  hidden: boolean;
  /** The injuries in front of this rogue: each card's uid and name. */
  injuries: { uid: number; name: string }[];
  withBarlo: boolean;
  turn: TurnState;
  /**
   * While the opening hands are being settled: whether this rogue is still
   * choosing cards to replace, or has settled theirs. Null at any other time.
   */
  opening: "choosing" | "ready" | null;
  actionsLeft: number;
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
    hidden: r.hidden,
    injuries: injuriesOf(state, r.id).map((c) => {
      const card = state.cards[c.uid];
      return { uid: c.uid, name: card ? getCardDef(card.defId).name : "Injury" };
    }),
    withBarlo: r.withBarlo,
    turn: turnState(state, r.id),
    opening: settled === null ? null : settled.has(r.id) ? "ready" : "choosing",
    actionsLeft: r.actionsLeft,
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

/** Everything a frame shows, in words: its name for screen readers. */
export function describe(m: PartyMember): string {
  const bits: string[] = [];
  if (m.status === "dead") bits.push("dead");
  else if (m.status === "escaped") bits.push("escaped");
  else {
    if (m.opening) bits.push(OPENING[m.opening].said);
    else if (m.turn === "offered" || m.turn === "acting") {
      bits.push(`acting, ${m.actionsLeft} of ${ACTIONS} actions left`);
    } else if (m.turn === "held") bits.push(HELD.said);
    else bits.push(m.turn === "done" ? "turn done" : "waiting");
    bits.push(`${m.health} of ${m.maxHealth} health`, `${m.gear} gear`);
    if (m.hidden) bits.push("hidden");
    bits.push(...m.injuries.map((i) => i.name));
    if (m.withBarlo) bits.push("with Barlo");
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
  m: Pick<PartyMember, "health" | "maxHealth" | "gear">;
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
        {m.gear}
      </span>
    </>
  );
}
/** What a frame says of a rogue's opening hand: on the frame, and in full. */
const OPENING = {
  choosing: { label: "Choosing", said: "choosing cards to replace" },
  ready: { label: "Ready", said: "opening hand settled" },
} as const;

/** What a frame's hourglass means, for a rogue who has held their turn: on their card, and in full. */
const HELD = {
  label: "Held their turn: still to act this round",
  said: "held their turn, still to act",
} as const;

/** Where a rogue's turn stands, in words, for their card: what their frame's pips, hourglass and tick mean. Null once they're out of the game. */
export function turnWords(
  m: Pick<PartyMember, "turn" | "opening" | "actionsLeft">,
): { glyph: GlyphName; text: string } | null {
  if (m.turn === "out") return null;
  if (m.opening) {
    const { said } = OPENING[m.opening];
    return { glyph: "round", text: said.charAt(0).toUpperCase() + said.slice(1) };
  }
  switch (m.turn) {
    case "offered":
    case "acting":
      return { glyph: "round", text: `Acting: ${m.actionsLeft} of ${ACTIONS} actions left` };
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
 * card when hovered; one that isn't (hidden) is on the rogue's own card.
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

/** A rogue's status marks, as their frame and their plate show them. */
export function Marks({ m }: { m: Pick<PartyMember, "hidden" | "injuries" | "withBarlo"> }) {
  return (
    <>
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

/** Where a rogue's turn stands, as a step of the round: finished, now, or still to come. */
export const STEP: Record<TurnState, "done" | "now" | "next"> = {
  offered: "now",
  acting: "now",
  waiting: "next",
  held: "next",
  done: "done",
  out: "done",
};

/**
 * A rogue's frame, their step in the round. Pressing it opens their menu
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
        {m.you && <span className="r-frame-you">You</span>}
        {m.players.length > 0 &&
          (m.players.length === 1 && names.length <= NAMES_FIT ? (
            <span className="r-frame-players">{names}</span>
          ) : (
            <span className="r-frame-players">
              <Glyph name="player" />
              {m.players.length}
            </span>
          ))}
        {m.vacant && <span className="r-frame-open">No player</span>}
        <span className="r-frame-marks">{!out && <Marks m={m} />}</span>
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
        <span className="r-frame-turn">
          {m.opening && (
            <span className="r-frame-opening" data-opening={m.opening}>
              {OPENING[m.opening].label}
            </span>
          )}
          {(m.turn === "offered" || m.turn === "acting") && (
            <span className="r-frame-pips">
              {Array.from({ length: ACTIONS }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
                <span key={i} className="r-frame-pip" data-on={i < m.actionsLeft} />
              ))}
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
    </button>
  );
}
