/**
 * A campaign's lobby, between scenarios. First the storybook, open across the
 * table; once a scenario is chosen, it lies closed in the corner and the
 * table is for the rogues: a pool of their cards along the top, and under it an
 * area for each player, their own first. A rogue is dragged from the pool to
 * the player's own area, and back; or picked up with a click and put there with
 * another, as a card is anywhere in the game. Everyone sees where every rogue
 * is. A taken rogue leaves a gap, so none of the others move.
 *
 * In a scenario, Players and seats (`SeatsView`) is the same table for the
 * rogues playing it, with no storybook and nothing to start: only who holds
 * which changes.
 *
 * Pure views, laid out on a table of 1280 × 720 that `fit` scales to the window.
 * `LobbyScreen.tsx` draws them from the stores.
 */
import type { RogueId } from "@rogues/engine";
import type { Tale } from "@rogues/server/protocol";
import type { CSSProperties, ReactNode, PointerEvent as ReactPointerEvent } from "react";
import type { StoryPage } from "../ui/storybook.ts";
import { type CardSize, RogueFace } from "./Card.tsx";
import { detailsKey } from "./detailsKey.ts";
import { Button } from "./kit.tsx";
import { nameOf } from "./People.ts";
import { ClosedBook, StorybookView } from "./Storybook.tsx";

/** The most areas in the row: anyone more who holds no rogue is named under it. */
const AREAS_MAX = 6;

export interface LobbyArea {
  id: string;
  you: boolean;
  name: string;
  seats: readonly RogueId[];
}

/** Where a dragged rogue can go: the player's own area, or back in the pool. */
export type LobbyZone = "area" | "pool";

/** The rogues on the table: the pool, and who holds which. */
export interface RoguesData {
  /** Every rogue there is to hold, each in its place in the pool. */
  rogues: readonly RogueId[];
  /** The players, this one first. */
  areas: readonly LobbyArea[];
  /** Nothing can be taken from the pool: the team is full, or the room can't say who holds what. */
  closed: boolean;
  /** The rogue picked up with a click. */
  lifted: RogueId | null;
  /** The rogue being dragged, where the pointer is, and the place it's over that takes it. */
  dragged: { rogue: RogueId; x: number; y: number; over: LobbyZone | null } | null;
}

/** What the table has along its top. */
export interface InviteData {
  code: string;
  copied: boolean;
}

export interface LobbyData extends RoguesData, InviteData {
  pages: readonly StoryPage[];
  /** The place of the page the storybook is at. */
  page: number;
  bookOpen: boolean;
  tales: readonly Tale[];
  /** Whether Start can be pressed. */
  ready: boolean;
  /** Why it can't, when nothing on the table says so. */
  note: string | null;
  /** The key that chooses and starts. */
  hint: string | null;
}

export interface SeatsData extends RoguesData, InviteData {
  /** The key that goes to the game. */
  hint: string | null;
}

/** What presses and drags on a rogue do, for the live table; none in isolation. */
export type RogueEvents = (rogue: RogueId) => {
  onClick?: () => void;
  onPointerDown?: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove?: (e: ReactPointerEvent) => void;
  onPointerUp?: (e: ReactPointerEvent) => void;
  onPointerCancel?: () => void;
};

function Rogue({
  rogue,
  size,
  table,
  disabled = false,
  events,
}: {
  rogue: RogueId;
  size: CardSize;
  table: RoguesData;
  /** Only to look at. Another player's may be of the rogue in this one's hand: it isn't the one moving. */
  disabled?: boolean;
  events?: RogueEvents | undefined;
}) {
  const busy = table.dragged !== null || table.lifted !== null;
  return (
    <button
      type="button"
      className="r-pick"
      data-lifted={!disabled && table.lifted === rogue}
      data-dragged={!disabled && table.dragged?.rogue === rogue}
      aria-disabled={disabled}
      data-details={size === "mini" && !busy ? detailsKey.pick(rogue) : undefined}
      {...events?.(rogue)}
    >
      <RogueFace rogue={rogue} size={size} />
    </button>
  );
}

/** The pool, and an area for each player under it. */
function RoguesTable({
  table,
  rogueEvents,
  onPutDown,
}: {
  table: RoguesData;
  rogueEvents?: RogueEvents | undefined;
  onPutDown?: (() => void) | undefined;
}) {
  const { dragged, lifted, areas } = table;
  const taken = new Set(areas.flatMap((a) => a.seats));
  const mine = areas[0]?.seats ?? [];
  const moving = dragged?.rogue ?? lifted;
  /** Where the rogue being moved can go. */
  const goes: LobbyZone | null = moving === null ? null : mine.includes(moving) ? "pool" : "area";
  const row = areas.filter((a, i) => i < AREAS_MAX || a.seats.length > 0);
  const watching = areas.filter((a) => !row.includes(a)).map(nameOf);
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: a group of cards, not a form's fields */}
      <div
        className="r-pool"
        role="group"
        aria-label="Rogues to choose from"
        data-closed={table.closed}
        data-goes={goes === "pool"}
        data-over={dragged?.over === "pool"}
        data-native-keys=""
      >
        {table.rogues.map((rogue) =>
          taken.has(rogue) ? (
            <span key={rogue} className="r-pool-gap">
              {goes === "pool" && lifted === rogue && (
                <button
                  type="button"
                  className="r-put"
                  aria-label="Put them back"
                  onClick={onPutDown}
                />
              )}
            </span>
          ) : (
            <Rogue
              key={rogue}
              rogue={rogue}
              size="full"
              table={table}
              disabled={table.closed}
              events={rogueEvents}
            />
          ),
        )}
      </div>
      <div className="r-areas" data-native-keys="">
        {row.map((area) => (
          // biome-ignore lint/a11y/useSemanticElements: a group of cards, not a form's fields
          <div
            key={area.id}
            className="r-area"
            role="group"
            aria-label={area.you ? "Your rogues" : `${nameOf(area)}'s rogues`}
            data-you={area.you}
            data-empty={area.seats.length === 0}
            data-goes={area.you && goes === "area"}
            data-over={area.you && dragged?.over === "area"}
          >
            <span className="r-area-name">{area.you ? "You" : nameOf(area)}</span>
            <div className="r-area-mat">
              {area.seats.map((rogue) => (
                <Rogue
                  key={rogue}
                  rogue={rogue}
                  size="mini"
                  table={table}
                  disabled={!area.you}
                  events={area.you ? rogueEvents : undefined}
                />
              ))}
              {area.you && goes === "area" && lifted !== null && (
                <button
                  type="button"
                  className="r-put"
                  aria-label="Take them"
                  onClick={onPutDown}
                />
              )}
            </div>
          </div>
        ))}
      </div>
      {watching.length > 0 && (
        <span className="r-lobby-watching">Also here: {watching.join(", ")}</span>
      )}
    </>
  );
}

/** The table itself, scaled to the window: its top, what is laid on it, and the rogue under the pointer. */
function Table({
  invite,
  profile,
  fit,
  dragged = null,
  onLeave,
  onCopy,
  children,
}: {
  invite: InviteData;
  profile: ReactNode;
  fit: number;
  dragged?: RoguesData["dragged"];
  onLeave?: (() => void) | undefined;
  onCopy?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <main className="r-lobby" style={{ "--r-fit": fit } as CSSProperties}>
      <div className="r-lobby-table">
        <header className="r-lobby-top">
          <Button onPress={onLeave}>Leave</Button>
          <span className="r-lobby-invite">
            <span className="r-online-code">{invite.code}</span>
            <Button onPress={onCopy}>{invite.copied ? "Link copied" : "Copy invite link"}</Button>
            {profile}
          </span>
        </header>
        {children}
      </div>
      {dragged && (
        <div className="r-pick-ghost" style={{ left: dragged.x, top: dragged.y }}>
          <RogueFace rogue={dragged.rogue} size="mini" />
        </div>
      )}
    </main>
  );
}

/** What the table's views share: how it's drawn, and what is done on it. */
interface TableProps {
  /** The player's name, and their profile when it's open. */
  profile: ReactNode;
  fit?: number;
  rogueEvents?: RogueEvents;
  onLeave?: () => void;
  onCopy?: () => void;
  /** Puts the rogue picked up where it can go: the player's area, or the pool. */
  onPutDown?: () => void;
}

export function LobbyView({
  lobby,
  profile,
  fit = 1,
  turningFrom,
  rogueEvents,
  onLeave,
  onCopy,
  onTurn,
  onChoose,
  onOpenBook,
  onPutDown,
  onStart,
}: TableProps & {
  lobby: LobbyData;
  /** For an example: a page of the storybook part-way through turning, from this one. */
  turningFrom?: number;
  onTurn?: (by: -1 | 1) => void;
  onChoose?: () => void;
  onOpenBook?: () => void;
  onStart?: () => void;
}) {
  const at = lobby.pages[lobby.page];
  return (
    <Table
      invite={lobby}
      profile={profile}
      fit={fit}
      dragged={lobby.dragged}
      onLeave={onLeave}
      onCopy={onCopy}
    >
      {lobby.bookOpen ? (
        <div className="r-lobby-book">
          <StorybookView
            pages={lobby.pages}
            at={lobby.page}
            tales={lobby.tales}
            hint={lobby.hint}
            {...(turningFrom === undefined ? {} : { turningFrom })}
            {...(onTurn ? { onTurn } : {})}
            {...(onChoose ? { onChoose } : {})}
          />
        </div>
      ) : (
        <>
          <RoguesTable table={lobby} rogueEvents={rogueEvents} onPutDown={onPutDown} />
          <ClosedBook name={at?.name ?? ""} onOpen={onOpenBook} />
          <span className="r-lobby-start">
            {lobby.note && <span className="r-lobby-note">{lobby.note}</span>}
            <Button kind="primary" disabled={!lobby.ready} hint={lobby.hint} onPress={onStart}>
              Start
            </Button>
          </span>
        </>
      )}
    </Table>
  );
}

/** Players and seats: who holds which of the rogues in the scenario being played. */
export function SeatsView({
  seats,
  profile,
  fit = 1,
  rogueEvents,
  onLeave,
  onCopy,
  onPutDown,
  onPlay,
}: TableProps & {
  seats: SeatsData;
  /** To the scenario, holding what the player holds now. */
  onPlay?: () => void;
}) {
  return (
    <Table
      invite={seats}
      profile={profile}
      fit={fit}
      dragged={seats.dragged}
      onLeave={onLeave}
      onCopy={onCopy}
    >
      <RoguesTable table={seats} rogueEvents={rogueEvents} onPutDown={onPutDown} />
      <span className="r-lobby-start">
        <Button kind="primary" hint={seats.hint} onPress={onPlay}>
          To the game
        </Button>
      </span>
    </Table>
  );
}
