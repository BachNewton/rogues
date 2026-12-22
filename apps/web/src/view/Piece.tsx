/**
 * A rogue or an enemy standing in a room: its token, with what is happening to
 * it drawn on and around it, each part sized by how much it matters. What is
 * printed on its card and never changes is on its details card instead.
 *
 * A rogue: their initial on a disc of their own colour; their health as a pip
 * per point on a plate beneath, red when low; acting, a halo and a pip per
 * action left above; an injury as a red badge at the top right. Hidden, the
 * token empties to a dark disc with a dashed rim in their colour.
 *
 * An enemy: its card's icon on a square, a unique one's edged gold; its
 * health likewise, never red, as its full health can be low; a red sword
 * badge at the top right when it will attack, a badge at the top left when it
 * will move, with an arrow pointing the way it goes (footprints when the room
 * it goes to will be picked at random), and a struck-through
 * chip in a rogue's colour inside its bottom-left corner for a rogue it is
 * fooled into ignoring. Every mark stays inside or on the token's own outline,
 * so neighbours never cover each other.
 *
 * A pure view of a `RoomPiece` (`Room.tsx`).
 */
import type { Option } from "@rogues/engine";
import { anchor } from "../game/motions.ts";
import { cardIcon } from "./cardArt.ts";
import { Glyph } from "./Glyph.tsx";
import type { Side } from "./geometry.ts";
import { OddsMark } from "./Odds.tsx";
import { ActionPips, LOW_HEALTH } from "./Party.tsx";
import { ownColour } from "./RogueBadge.tsx";
import type { RoomPiece } from "./Room.tsx";

/** Past this much health a plate takes two rows, half each. */
const ONE_ROW = 8;

function mask(url: string | null): React.CSSProperties | undefined {
  return url ? { maskImage: `url("${url}")`, WebkitMaskImage: `url("${url}")` } : undefined;
}

/** The health plate: a pip per point, the lost ones dark. */
function Plate({ health, max, low }: { health: number; max: number; low: boolean }) {
  const rows = max > ONE_ROW ? 2 : 1;
  return (
    <span
      className="r-piece-plate"
      data-rows={rows}
      data-low={low}
      style={{ "--per": Math.ceil(max / rows) } as React.CSSProperties}
    >
      {Array.from({ length: max }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
        <span key={i} className="r-piece-pip" data-on={i < health} />
      ))}
    </span>
  );
}

/** An enemy's move to come: an arrow the way it goes, or footprints when the room will be picked at random. */
function MoveMark({ sides }: { sides: Side[] }) {
  const [side] = sides;
  return (
    <span
      className="r-piece-mark"
      data-mark="move"
      data-side={sides.length === 1 ? side : undefined}
    >
      <Glyph name={sides.length === 1 ? "toward" : "move"} />
    </span>
  );
}

export function Piece({
  piece: p,
  onAnswer,
  onPiece,
  details,
}: {
  piece: RoomPiece;
  /** The piece answers the pending choice: clicking it does. */
  onAnswer: (answer: Option) => (e: React.MouseEvent) => void;
  onPiece: ((piece: RoomPiece | null) => void) | undefined;
  /** Its details card's key. */
  details: string;
}) {
  const injury = p.injuries[0];
  return (
    <span className="r-piece-slot" data-kind={p.kind}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the choice's buttons in the "now" box answer it by keyboard */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
      <span
        className="r-piece"
        data-piece={p.key}
        data-motion={`piece:${p.key}`}
        data-kind={p.kind}
        data-acting={p.actions !== null || undefined}
        data-attacking={p.attacking || undefined}
        data-struck={p.struck || undefined}
        data-target={p.answer !== null}
        data-target-focused={p.focused}
        data-details={details}
        onClick={p.answer ? onAnswer(p.answer) : undefined}
        onPointerEnter={onPiece && (() => onPiece(p))}
        onPointerLeave={onPiece && (() => onPiece(null))}
        style={p.own ? ownColour(p.own) : undefined}
      >
        <span
          className="r-token"
          data-kind={p.kind}
          data-hidden={p.kind === "rogue" ? p.hidden : undefined}
          data-acting={p.actions !== null || undefined}
          data-unique={p.unique || undefined}
        >
          {p.icon ? (
            <span className="r-token-icon" style={mask(p.icon)} />
          ) : (
            <>
              {p.hidden && <Glyph name="hidden" />}
              <span className="r-token-initial">{p.name[0]}</span>
            </>
          )}
          {p.ignores.map((r, i) => (
            <span
              key={r.defId}
              className="r-piece-ignores"
              style={{ ...ownColour(r.defId), "--i": i } as React.CSSProperties}
            >
              {r.name[0]}
            </span>
          ))}
        </span>
        <Plate
          health={p.health}
          max={p.maxHealth}
          low={p.kind === "rogue" && p.health <= LOW_HEALTH}
        />
        {p.actions !== null && (
          <span
            className="r-piece-actions"
            data-motion={p.rogue === null ? undefined : anchor.actions(p.rogue)}
          >
            <ActionPips
              className="r-piece-action"
              left={p.actions?.left ?? 0}
              held={p.actions?.held ?? 0}
            />
          </span>
        )}
        {injury && (
          <span className="r-piece-mark" data-mark="injury">
            {cardIcon(injury.defId) ? (
              <span className="r-piece-mark-icon" style={mask(cardIcon(injury.defId))} />
            ) : (
              <Glyph name="injury" />
            )}
            {p.injuries.length > 1 && <span className="r-piece-mark-n">{p.injuries.length}</span>}
          </span>
        )}
        {p.attacks && (
          <span className="r-piece-mark" data-mark="attack">
            <Glyph name="attack" />
          </span>
        )}
        {p.moves && <MoveMark sides={p.moves} />}
        {p.count > 1 && <span className="r-piece-count">{p.count}</span>}
        <OddsMark odds={p.odds} />
      </span>
    </span>
  );
}
