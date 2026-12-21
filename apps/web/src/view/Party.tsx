/**
 * The party: one frame per rogue, stacked in seat order at the top of the left
 * column, under the round status. A pure view: it
 * draws only its props, which `partyData` derives from a scene.
 */
import {
  getCardDef,
  injuriesOf,
  type RogueId,
  type RogueState,
  type TurnState,
  turnState,
} from "@rogues/engine";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { type RogueBadge, RogueName, rogueBadge } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

/** Health at or under this shows in the danger colour. */
const LOW_HEALTH = 2;
/** Actions in a turn: one pip each on the acting rogue's frame. */
const ACTIONS = 4;
/** A player's name shows beside the rogue's while it fits in this many characters; past it, an icon. */
const NAME_FITS = 10;

/** Who plays a rogue: this player, another by name, or nobody yet. */
export type Holder = { kind: "you" } | { kind: "player"; name: string } | { kind: "open" };

export interface PartyMember extends RogueBadge {
  status: RogueState["status"];
  health: number;
  maxHealth: number;
  gear: number;
  hidden: boolean;
  /** The names of the injuries in front of this rogue. */
  injuries: string[];
  withBarlo: boolean;
  turn: TurnState;
  actionsLeft: number;
  /** This rogue's hand, sheet and table are on screen. */
  viewing: boolean;
  /**
   * Who holds this rogue's seat, where it says something: null when the
   * player holds every rogue, or when who is in the room isn't known.
   */
  holder: Holder | null;
  /** Their menu is open. */
  open: boolean;
}

function holderOf({ state, seats, online }: Scene, rogue: RogueId): Holder | null {
  if (!online || seats.length === state.rogues.length) return null;
  if (seats.includes(rogue)) return { kind: "you" };
  const player = online.players.find((p) => p.seats.includes(rogue));
  return player ? { kind: "player", name: player.name.trim() || "Someone" } : { kind: "open" };
}

/** Every rogue, in seat order. */
export function partyData(scene: Scene, viewed: RogueId | null): PartyMember[] {
  const { state } = scene;
  return state.rogues.map((r) => ({
    ...rogueBadge(r),
    status: r.status,
    health: r.health,
    maxHealth: r.maxHealth,
    gear: r.gear,
    hidden: r.hidden,
    injuries: injuriesOf(state, r.id).map((c) => {
      const card = state.cards[c.uid];
      return card ? getCardDef(card.defId).name : "Injury";
    }),
    withBarlo: r.withBarlo,
    turn: turnState(state, r.id),
    actionsLeft: r.actionsLeft,
    viewing: r.id === viewed,
    holder: holderOf(scene, r.id),
    open: scene.ui.menu?.kind === "rogue" && scene.ui.menu.rogue === r.id,
  }));
}

/** Everything a frame shows, in words: its tooltip and its name for screen readers. */
function describe(m: PartyMember): string {
  const bits: string[] = [];
  if (m.status === "dead") bits.push("dead");
  else if (m.status === "escaped") bits.push("escaped");
  else {
    if (m.turn === "acting") bits.push(`acting, ${m.actionsLeft} of ${ACTIONS} actions left`);
    else bits.push(m.turn === "done" ? "turn done" : "waiting");
    bits.push(`${m.health} of ${m.maxHealth} health`, `${m.gear} gear`);
    if (m.hidden) bits.push("hidden");
    bits.push(...m.injuries);
    if (m.withBarlo) bits.push("with Barlo");
  }
  if (m.holder?.kind === "you") bits.push("your seat");
  if (m.holder?.kind === "player") bits.push(`played by ${m.holder.name}`);
  if (m.holder?.kind === "open") bits.push(OPEN_SEAT);
  return `${m.name}: ${bits.join(", ")}`;
}

/** What an open seat's frame says in full. */
const OPEN_SEAT = "no player: the game waits for someone to take this seat";

/** A status mark: its icon, with its name as the tooltip. */
function Mark({ glyph, label, kind }: { glyph: GlyphName; label: string; kind: string }) {
  return (
    <span className="r-frame-mark" data-kind={kind} title={label}>
      <Glyph name={glyph} />
    </span>
  );
}

function Frame({ m, onSelect }: { m: PartyMember; onSelect?: (rogue: RogueId) => void }) {
  const label = describe(m);
  const out = m.status !== "active";
  const body = (
    <>
      <span className="r-frame-head">
        <RogueName who={m} />
        {m.holder?.kind === "you" && <span className="r-frame-you">You</span>}
        {m.holder?.kind === "player" &&
          (m.holder.name.length <= NAME_FITS ? (
            <span className="r-frame-players">{m.holder.name}</span>
          ) : (
            <span className="r-frame-players" title={m.holder.name}>
              <Glyph name="player" />
            </span>
          ))}
        {m.holder?.kind === "open" && <span className="r-frame-open">No player</span>}
        <span className="r-frame-marks">
          {!out && m.hidden && <Mark glyph="hidden" kind="hidden" label="Hidden" />}
          {!out &&
            m.injuries.map((name, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two copies of one injury share a name
              <Mark key={i} glyph="injury" kind="injury" label={name} />
            ))}
          {!out && m.withBarlo && <Mark glyph="ally" kind="ally" label="With Barlo" />}
        </span>
      </span>
      <span className="r-frame-foot">
        {out ? (
          <span className="r-frame-out">
            <Glyph name={m.status === "dead" ? "dead" : "escaped"} />
            {m.status === "dead" ? "Dead" : "Escaped"}
          </span>
        ) : (
          <>
            <span className="r-frame-health" title={`${m.health} of ${m.maxHealth} health`}>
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
            <span className="r-frame-gear" title={`${m.gear} gear`}>
              <Glyph name="gear" />
              {m.gear}
            </span>
          </>
        )}
        <span className="r-frame-turn">
          {m.turn === "acting" && (
            <span title={`Acting: ${m.actionsLeft} of ${ACTIONS} actions left`}>
              <Glyph name="acting" />
              {Array.from({ length: ACTIONS }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
                <span key={i} className="r-frame-pip" data-on={i < m.actionsLeft} />
              ))}
            </span>
          )}
          {m.turn === "done" && (
            <span className="r-frame-done" title="Turn done">
              <Glyph name="success" />
            </span>
          )}
        </span>
      </span>
    </>
  );
  return (
    <button
      type="button"
      className="r-frame r-panel"
      data-turn={m.turn}
      data-status={m.status}
      data-viewing={m.viewing}
      data-low={m.status === "active" && m.health <= LOW_HEALTH}
      data-open={m.open}
      data-seat={m.holder?.kind}
      aria-haspopup="menu"
      aria-expanded={m.open}
      aria-label={label}
      title={label}
      onClick={() => onSelect?.(m.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        onSelect?.(m.id);
      }}
    >
      {body}
    </button>
  );
}

/**
 * Every rogue's frame, in seat order. The stack never reorders or resizes: a
 * rogue who dies or escapes keeps their frame. Pressing a frame opens that
 * rogue's menu (`RogueMenu.tsx`).
 */
export function PartyView({
  party,
  onSelect,
}: {
  party: PartyMember[];
  onSelect?: (rogue: RogueId) => void;
}) {
  return (
    <section
      className="r-party"
      aria-label="Rogues"
      style={{ "--party-n": party.length } as React.CSSProperties}
    >
      {party.map((m) => (
        <Frame key={m.id} m={m} {...(onSelect ? { onSelect } : {})} />
      ))}
    </section>
  );
}
