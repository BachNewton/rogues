/**
 * A campaign's lobby, between scenarios. First the storybook, open across the
 * table; once a scenario is chosen, it lies closed in the corner and the
 * table is for the rogues: a pool of their cards along the top, and under it an
 * area for each player, their own first. A rogue is dragged from the pool to
 * the player's own area, and back; or picked up with a click and put there with
 * another, as a card is anywhere in the game. Everyone sees where every rogue
 * is. A taken rogue leaves a gap, so none of the others move.
 *
 * A pure view (`LobbyView`), laid out on a table of 1280 × 720 that `fit` scales
 * to the window. `LobbyScreen.tsx` draws it from the stores.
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

export interface LobbyData {
  code: string;
  copied: boolean;
  pages: readonly StoryPage[];
  /** The place of the page the storybook is at. */
  page: number;
  bookOpen: boolean;
  tales: readonly Tale[];
  /** Every rogue there is, each in its place in the pool. */
  rogues: readonly RogueId[];
  /** The players, this one first. */
  areas: readonly LobbyArea[];
  /** Four rogues are taken: no more can be. */
  full: boolean;
  /** Whether Start can be pressed. */
  ready: boolean;
  /** Why it can't, when nothing on the table says so. */
  note: string | null;
  /** The rogue picked up with a click. */
  lifted: RogueId | null;
  /** The rogue being dragged, where the pointer is, and the place it's over that takes it. */
  dragged: { rogue: RogueId; x: number; y: number; over: LobbyZone | null } | null;
  /** The key that chooses and starts. */
  hint: string | null;
}

/** What presses and drags on a rogue do, for the live lobby; none in isolation. */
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
  lobby,
  disabled = false,
  events,
}: {
  rogue: RogueId;
  size: CardSize;
  lobby: LobbyData;
  disabled?: boolean;
  events?: RogueEvents | undefined;
}) {
  const busy = lobby.dragged !== null || lobby.lifted !== null;
  return (
    <button
      type="button"
      className="r-pick"
      data-lifted={lobby.lifted === rogue}
      data-dragged={lobby.dragged?.rogue === rogue}
      aria-disabled={disabled}
      data-details={size === "mini" && !busy ? detailsKey.pick(rogue) : undefined}
      {...events?.(rogue)}
    >
      <RogueFace rogue={rogue} size={size} />
    </button>
  );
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
}: {
  lobby: LobbyData;
  /** The player's name, and their profile when it's open. */
  profile: ReactNode;
  fit?: number;
  /** For an example: a page of the storybook part-way through turning, from this one. */
  turningFrom?: number;
  rogueEvents?: RogueEvents;
  onLeave?: () => void;
  onCopy?: () => void;
  onTurn?: (by: -1 | 1) => void;
  onChoose?: () => void;
  onOpenBook?: () => void;
  /** Puts the rogue picked up where it can go: the player's area, or the pool. */
  onPutDown?: () => void;
  onStart?: () => void;
}) {
  const { bookOpen, dragged, lifted, areas } = lobby;
  const taken = new Set(areas.flatMap((a) => a.seats));
  const mine = areas[0]?.seats ?? [];
  const moving = dragged?.rogue ?? lifted;
  /** Where the rogue being moved can go. */
  const goes: LobbyZone | null = moving === null ? null : mine.includes(moving) ? "pool" : "area";
  const at = lobby.pages[lobby.page];
  const row = areas.filter((a, i) => i < AREAS_MAX || a.seats.length > 0);
  const watching = areas.filter((a) => !row.includes(a)).map(nameOf);
  return (
    <main className="r-lobby" data-book={bookOpen} style={{ "--r-fit": fit } as CSSProperties}>
      <div className="r-lobby-table">
        <header className="r-lobby-top">
          <Button onPress={onLeave}>Leave</Button>
          <span className="r-lobby-invite">
            <span className="r-online-code">{lobby.code}</span>
            <Button onPress={onCopy}>{lobby.copied ? "Link copied" : "Copy invite link"}</Button>
            {profile}
          </span>
        </header>
        {bookOpen ? (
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
            {/* biome-ignore lint/a11y/useSemanticElements: a group of cards, not a form's fields */}
            <div
              className="r-pool"
              role="group"
              aria-label="Rogues to choose from"
              data-full={lobby.full}
              data-goes={goes === "pool"}
              data-over={dragged?.over === "pool"}
              data-native-keys=""
            >
              {lobby.rogues.map((rogue) =>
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
                    lobby={lobby}
                    disabled={lobby.full}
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
                        lobby={lobby}
                        disabled={!area.you}
                        events={area.you ? rogueEvents : undefined}
                      />
                    ))}
                    {area.you && area.seats.length === 0 && (
                      <span className="r-area-hint">Drag rogues here</span>
                    )}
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
            <ClosedBook name={at?.name ?? ""} onOpen={onOpenBook} />
            <span className="r-lobby-start">
              {lobby.note && <span className="r-lobby-note">{lobby.note}</span>}
              <Button kind="primary" disabled={!lobby.ready} hint={lobby.hint} onPress={onStart}>
                Start
              </Button>
            </span>
          </>
        )}
      </div>
      {dragged && (
        <div className="r-pick-ghost" style={{ left: dragged.x, top: dragged.y }}>
          <RogueFace rogue={dragged.rogue} size="mini" />
        </div>
      )}
    </main>
  );
}
