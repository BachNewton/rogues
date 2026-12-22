/** What the options for the strip share: a rogue's button, their open menu under it, and what a view is given. */
import type { RogueId } from "@rogues/engine";
import type { ReactNode } from "react";
import { detailsKey } from "../detailsKey.ts";
import { Glyph } from "../Glyph.tsx";
import { ACTIONS, describe, LOW_HEALTH, type PartyMember, STEP } from "../Party.tsx";
import type { StripData, StripPhase } from "./data.ts";

export interface StripProps {
  strip: StripData;
  /** A rogue's open menu, drawn under them. */
  menu?: { rogue: RogueId; view: ReactNode } | null | undefined;
  onSelect?: ((rogue: RogueId) => void) | undefined;
}

/** A rogue's place in the strip, with their menu under it while it's open. */
export function RogueSlot({
  m,
  menu,
  children,
}: {
  m: PartyMember;
  menu: StripProps["menu"];
  children: ReactNode;
}) {
  return (
    <div className="r-step-slot">
      {children}
      {menu?.rogue === m.id && menu.view}
    </div>
  );
}

/** A rogue in the strip, however they're drawn: pressing them opens their menu, hovering shows their card. */
export function RogueButton({
  m,
  onSelect,
  children,
}: {
  m: PartyMember;
  onSelect: StripProps["onSelect"];
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="r-step r-strip-rogue"
      data-step={STEP[m.turn]}
      data-status={m.status}
      data-viewing={m.viewing}
      data-low={m.status === "active" && m.health <= LOW_HEALTH}
      data-open={m.open}
      data-up-next={m.upNext || undefined}
      data-asked={m.asked || undefined}
      aria-haspopup="menu"
      aria-expanded={m.open}
      aria-label={describe(m)}
      data-details={detailsKey.rogue(m.id)}
      onClick={() => onSelect?.(m.id)}
    >
      {children}
    </button>
  );
}

/** Where a rogue's turn stands, as a mark: a pip per action while they act, an hourglass, a tick, or their opening hand. */
export function TurnMark({ m }: { m: PartyMember }) {
  if (m.opening) {
    return (
      <span className="r-turn-mark" data-kind={m.opening}>
        {m.opening === "choosing" ? "Choosing" : "Ready"}
      </span>
    );
  }
  if (m.turn === "offered" || m.turn === "acting") {
    return (
      <span className="r-turn-mark" data-kind="acting">
        {Array.from({ length: ACTIONS }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
          <span key={i} className="r-frame-pip" data-on={i < m.actionsLeft} />
        ))}
      </span>
    );
  }
  if (m.turn === "held" || m.turn === "done") {
    return (
      <span className="r-turn-mark" data-kind={m.turn}>
        <Glyph name={m.turn === "held" ? "held" : "success"} />
      </span>
    );
  }
  return null;
}

/** A phase's attributes: which it is and where it stands. */
export function phaseProps(p: StripPhase) {
  return {
    "data-phase": p.id,
    "data-step": p.status,
    "data-idle": p.idle || undefined,
    "aria-current": p.status === "now" ? ("step" as const) : undefined,
  };
}
