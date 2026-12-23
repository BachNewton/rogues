/**
 * The kit: the pieces every dialog, menu and control in the client is built
 * from, so each has one grammar and nobody places a button by hand.
 *
 * - `Button`: a decision with nothing to click on the map or in the band.
 *   Plain or primary, with its key after its label. One with no words on it
 *   has its name and key on a details card, as anything in the game does.
 * - `Panel`: a dialog, a panel or a notice. Its header holds the title at the
 *   left and, at the right, any tools and then the control that leaves it,
 *   with its key. Its body is the only part that scrolls, never sideways. Its
 *   footer is an `ActionRow`.
 * - `ActionRow`: buttons right-aligned, the default last, so it is rightmost;
 *   a status line at its left.
 * - `MenuItem`: a row of a list: its words at the left, at the right what it
 *   costs, who holds it or its key.
 * - `HoldBar`: behind a button's words while it is held down for its long press
 *   (`hold.ts`), filling as the hold goes on. A `MenuItem` with one has its own.
 * - `DetailsCard`: more about a thing in the game, its card shown large, with
 *   a line under it for what is true of it now. `placeDetails` puts it beside
 *   the thing; nothing else places one.
 *
 * Layout is in `styles/base/kit.css`, the look in `styles/look.css`. A clickable
 * thing with its own component (a card, a room, a rogue's frame, a pile) is not
 * a button in this sense: `kit.test.ts` lists them.
 */
import {
  type CSSProperties,
  type FocusEventHandler,
  type PointerEventHandler,
  type ReactNode,
  type Ref,
  type UIEventHandler,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import type { Area } from "./geometry.ts";
import { HOLD_STYLE, useHold } from "./hold.ts";

// ── Button ───────────────────────────────────────────────────────────────────

export interface ButtonProps {
  /** Primary: the default of its row, filled. At most one in a row. */
  kind?: "plain" | "primary";
  /** The key that presses it, for the device used last; null for none. Shown after the label. */
  hint?: string | null | undefined;
  /** An icon-only button: its glyph, with `label` as its name, on its details card and for screen readers. */
  icon?: GlyphName;
  /** Its name for screen readers, for an icon-only button or one whose words aren't its name. */
  label?: string;
  /** The name its details card gives, for a button that shows marks rather than words or one icon (the objectives' summary). */
  says?: string;
  /** The keyboard's or gamepad's cursor is on it. */
  focused?: boolean | undefined;
  /** It can't be used now: it stays in its place, dimmed, and a press does nothing. */
  disabled?: boolean | undefined;
  /** A toggle that is on (Spectate). */
  pressed?: boolean | undefined;
  /** It's all that's left to do: it stands out (End turn). */
  attention?: boolean | undefined;
  /** Where its part of the UI places it. */
  className?: string;
  /** What it is among its row's buttons, for its part's stylesheet. */
  name?: string;
  /** Says whether what it opens is open (the log's button). */
  expanded?: boolean;
  children?: ReactNode;
  onPress?: (() => void) | undefined;
  onPointerEnter?: PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerLeave?: PointerEventHandler<HTMLButtonElement> | undefined;
  onFocus?: FocusEventHandler<HTMLButtonElement> | undefined;
}

export function Button({
  kind = "plain",
  hint = null,
  icon,
  label,
  says = icon === undefined ? undefined : label,
  focused = false,
  disabled = false,
  pressed,
  attention = false,
  className,
  name,
  expanded,
  children,
  onPress,
  onPointerEnter,
  onPointerLeave,
  onFocus,
}: ButtonProps) {
  return (
    <button
      type="button"
      className={className ? `r-button ${className}` : "r-button"}
      data-kind={kind}
      data-name={name}
      data-icon={icon !== undefined}
      data-focused={focused}
      data-attention={attention}
      aria-disabled={disabled}
      aria-pressed={pressed}
      aria-expanded={expanded}
      aria-label={label}
      data-details={says === undefined ? undefined : detailsKey.button(says, hint)}
      onClick={() => {
        if (!disabled) onPress?.();
      }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
    >
      {icon !== undefined && <Glyph name={icon} />}
      {children}
      {hint && <span className="r-key">{hint}</span>}
    </button>
  );
}

// ── ActionRow ────────────────────────────────────────────────────────────────

/** Buttons right-aligned, in reading order with the default last; `note` at the row's left. */
export function ActionRow({ note, children }: { note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="r-actions">
      {note ? (
        <span className="r-actions-note" role="status">
          {note}
        </span>
      ) : null}
      {children}
    </div>
  );
}

// ── Panel ────────────────────────────────────────────────────────────────────

/** The control in a panel's header that leaves it: Close, or Back on the title screen's panels. */
export interface Leave {
  label: string;
  hint?: string | null | undefined;
  onPress?: (() => void) | undefined;
}

export interface PanelProps {
  /** Where its part of the UI places and sizes it. */
  className?: string | undefined;
  /** Its element: a dialog's `div`, or the `section` or `aside` of a part of the HUD. */
  as?: "div" | "section" | "aside";
  role?: "dialog";
  /** Its name for screen readers. */
  label: string;
  /** Its header's title; with none, and no `leave` or `tools`, it has no header. */
  title?: ReactNode | undefined;
  /** Beside the title, quieter: a count, how a list is sorted. */
  aside?: ReactNode;
  /** Controls in the header, before the one that leaves it. */
  tools?: ReactNode | undefined;
  leave?: Leave | null | undefined;
  /** The footer's buttons, in reading order with the default last; with none, and no `note`, it has no footer. */
  actions?: ReactNode | undefined;
  /** A status line at the footer's left. */
  note?: ReactNode | undefined;
  /** A class for the body, for what its part lays out in it. */
  bodyClassName?: string | undefined;
  bodyRef?: Ref<HTMLDivElement | null> | undefined;
  onBodyScroll?: UIEventHandler<HTMLDivElement> | undefined;
  style?: CSSProperties;
  /** Anything else its part's stylesheet reads: `data-*` attributes. */
  data?: Record<`data-${string}`, string | boolean | undefined>;
  children?: ReactNode;
}

export function Panel({
  className,
  as: Tag = "div",
  role,
  label,
  title,
  aside,
  tools,
  leave,
  actions,
  note,
  bodyClassName,
  bodyRef,
  onBodyScroll,
  style,
  data,
  children,
}: PanelProps) {
  const head = title !== undefined || tools !== undefined || leave;
  const foot = actions !== undefined || note;
  return (
    <Tag
      className={className ? `r-panel r-sheet ${className}` : "r-panel r-sheet"}
      role={role}
      aria-label={label}
      style={style}
      {...data}
    >
      {head && (
        <header className="r-sheet-head">
          <h2 className="r-sheet-title">
            {title}
            {aside && <span className="r-sheet-aside">{aside}</span>}
          </h2>
          {(tools || leave) && (
            <span className="r-sheet-tools">
              {tools}
              {leave && (
                <Button hint={leave.hint} onPress={leave.onPress}>
                  {leave.label}
                </Button>
              )}
            </span>
          )}
        </header>
      )}
      <div
        className={bodyClassName ? `r-sheet-body ${bodyClassName}` : "r-sheet-body"}
        ref={bodyRef}
        onScroll={onBodyScroll}
      >
        {children}
      </div>
      {foot && (
        <footer className="r-sheet-foot">
          <ActionRow note={note}>{actions}</ActionRow>
        </footer>
      )}
    </Tag>
  );
}

// ── MenuItem ─────────────────────────────────────────────────────────────────

export interface MenuItemProps {
  children: ReactNode;
  /** At the row's right: what it costs or rolls, who holds it. */
  detail?: ReactNode;
  /** The key that reaches it in one press, at the row's right. */
  hint?: string | null | undefined;
  /** The keyboard's or gamepad's cursor is on it. */
  focused?: boolean | undefined;
  /** It's chosen: a seat this player holds. */
  selected?: boolean | undefined;
  /** A toggle, with its tick at the left: on or off. */
  checked?: boolean | undefined;
  /** It can't be used now: it stays in its place, dimmed, and a press does nothing. */
  disabled?: boolean | undefined;
  /** Its name for screen readers, when its words aren't it. */
  label?: string;
  /** Where its part of the UI places or shapes it. */
  className?: string;
  onPress?: (() => void) | undefined;
  /** Held down for a moment, instead of pressed (`hold.ts`); it works on a disabled row too. */
  onLongPress?: (() => void) | undefined;
  /** Shows its long press part-way and standing still, from 0 to 1: for an example. */
  heldAt?: number | undefined;
  onPointerEnter?: PointerEventHandler<HTMLButtonElement> | undefined;
  onPointerLeave?: PointerEventHandler<HTMLButtonElement> | undefined;
  onFocus?: FocusEventHandler<HTMLButtonElement> | undefined;
}

/**
 * The bar behind what is being held down: the button it is in goes over it
 * (`r-holdable`). `at` has it stand still part-way.
 */
export function HoldBar({ filling, at }: { filling: boolean; at?: number | undefined }) {
  return (
    <span
      className="r-hold"
      aria-hidden="true"
      data-filling={filling}
      style={at === undefined ? HOLD_STYLE : { clipPath: `inset(0 ${(1 - at) * 100}% 0 0)` }}
    />
  );
}

export function MenuItem({
  children,
  detail,
  hint,
  focused = false,
  selected,
  checked,
  disabled = false,
  label,
  className,
  onPress,
  onLongPress,
  heldAt,
  onPointerEnter,
  onPointerLeave,
  onFocus,
}: MenuItemProps) {
  const toggle = checked !== undefined;
  const press = () => {
    if (!disabled) onPress?.();
  };
  const hold = useHold(press, onLongPress);
  const classes = ["r-option", onLongPress && "r-holdable", className];
  return (
    <button
      type="button"
      className={classes.filter(Boolean).join(" ")}
      // A toggle is a switch, on or off.
      {...(toggle ? { role: "switch", "aria-checked": checked } : {})}
      aria-label={label}
      data-focused={focused}
      data-selected={selected}
      aria-disabled={disabled}
      {...(onLongPress ? { ...hold.pointer, ...hold.keys } : { onClick: press })}
      onPointerLeave={(e) => {
        if (onLongPress) hold.pointer.onPointerLeave();
        onPointerLeave?.(e);
      }}
      onPointerEnter={onPointerEnter}
      onFocus={onFocus}
    >
      {onLongPress && <HoldBar filling={hold.filling} at={heldAt} />}
      <span className="r-option-main">
        {toggle && (
          <span className="r-option-check" data-on={checked}>
            {checked && <Glyph name="success" />}
          </span>
        )}
        {children}
      </span>
      {detail ? <span className="r-option-side">{detail}</span> : null}
      {hint && <span className="r-key">{hint}</span>}
    </button>
  );
}

// ── DetailsCard ──────────────────────────────────────────────────────────────

/** A rectangle on screen. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far a details card keeps from the thing, and from the free area's edges. */
const GAP = 10;
const MARGIN = 8;

function overlap(a: Box, b: Box): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, Math.max(lo, hi)));
}

/**
 * Where a details card goes: beside its thing, inside the map's free area, so
 * it never covers the "now" box, the band or the strip. A thing in one of
 * those (a card in hand, a frame, the "now" box's card) counts as reaching the
 * free area's edge, so its card stands just outside its region, on the side
 * facing the map. Otherwise it tries the thing's right, left, top and bottom.
 * Each side is tried centred on the thing, then slid clear of each thing in
 * `avoid` (what the game is asking the player to click, an open menu); it takes
 * the first place that covers none of them, failing that the one that covers
 * least.
 */
export function placeDetails(
  anchor: Box,
  size: { width: number; height: number },
  within: Area,
  avoid: readonly Box[] = [],
): { left: number; top: number } {
  const lo = { x: within.x + MARGIN, y: within.y + MARGIN };
  const hi = {
    x: within.x + within.width - MARGIN - size.width,
    y: within.y + within.height - MARGIN - size.height,
  };
  // A thing outside the free area reaches its edge.
  const a: Box = {
    left: Math.min(anchor.left, within.x + within.width),
    right: Math.max(anchor.right, within.x),
    top: Math.min(anchor.top, within.y + within.height),
    bottom: Math.max(anchor.bottom, within.y),
  };
  const cx = (a.left + a.right) / 2 - size.width / 2;
  const cy = (a.top + a.bottom) / 2 - size.height / 2;
  // Along each side: centred on the thing, then clear of each thing to avoid.
  const along = (centre: number, edges: number[], min: number, max: number) =>
    [centre, ...edges].map((v) => clamp(v, min, max));
  const xs = along(
    cx,
    avoid.flatMap((b) => [b.left - GAP - size.width, b.right + GAP]),
    lo.x,
    hi.x,
  );
  const ys = along(
    cy,
    avoid.flatMap((b) => [b.top - GAP - size.height, b.bottom + GAP]),
    lo.y,
    hi.y,
  );
  const right = ys.map((top) => ({ left: a.right + GAP, top }));
  const left = ys.map((top) => ({ left: a.left - GAP - size.width, top }));
  const above = xs.map((left) => ({ left, top: a.top - GAP - size.height }));
  const below = xs.map((left) => ({ left, top: a.bottom + GAP }));
  // A thing in the band, the strip or the "now" column has its card on the side facing the map.
  const sides = (
    anchor.top >= within.y + within.height
      ? [above, right, left, below]
      : anchor.bottom <= within.y
        ? [below, right, left, above]
        : anchor.left >= within.x + within.width
          ? [left, above, below, right]
          : [right, left, above, below]
  ).flat();
  let best: { left: number; top: number } | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const p of sides) {
    // It fits the free area along this side, or it isn't a place at all.
    if (p.left < lo.x - 0.5 || p.left > hi.x + 0.5 || p.top < lo.y - 0.5 || p.top > hi.y + 0.5)
      continue;
    const box = { ...p, right: p.left + size.width, bottom: p.top + size.height };
    const covered = avoid.reduce((sum, b) => sum + overlap(box, b), 0);
    if (covered === 0) return p;
    if (covered < least) [best, least] = [p, covered];
  }
  return best ?? { left: clamp(a.right + GAP, lo.x, hi.x), top: clamp(cy, lo.y, hi.y) };
}

/**
 * More about a thing: its card, and under it a line for what is true of it
 * now. Drawn on screen, above everything, and placed by `placeDetails` once
 * its size is known; it takes no pointer, so it never gets in the way.
 */
export function DetailsCard({
  at,
  within,
  avoid,
  note,
  kind,
  overDialog = false,
  children,
}: {
  /** The thing it is about, on screen; without it, it sits where its part puts it. */
  at?: Box | undefined;
  within?: Area | undefined;
  avoid?: readonly Box[] | undefined;
  note?: string | null | undefined;
  /** What it shows, for the stylesheet: a card, a rogue, a room. */
  kind: string;
  /** Its thing is in a dialog, which it has to be drawn over. */
  overDialog?: boolean | undefined;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again whenever what it shows, or where, changes
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !at || !within) return;
    setPlace(placeDetails(at, { width: el.offsetWidth, height: el.offsetHeight }, within, avoid));
  }, [at?.left, at?.top, at?.right, at?.bottom, within?.width, within?.height, children, note]);
  const placed = !at || place !== null;
  return (
    <div
      ref={ref}
      className="r-details"
      data-kind={kind}
      data-anchored={at !== undefined}
      data-placed={placed}
      data-over-dialog={overDialog || undefined}
      style={at && place ? { left: place.left, top: place.top } : undefined}
      aria-hidden="true"
    >
      {children}
      {note && <span className="r-details-note">{note}</span>}
    </div>
  );
}
