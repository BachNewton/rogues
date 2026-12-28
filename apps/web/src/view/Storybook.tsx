/**
 * The storybook, open across the table: a scenario's picture on the left page,
 * and its name, its story and its objectives on the right. The arrows at its
 * sides turn the page. A scenario the campaign has finished says, on its page,
 * who played it, when, and what they managed. A pure view.
 *
 * Whatever the designer has still to give (a picture, a story) shows as a
 * placeholder nobody could take for the real thing.
 */

import { listed } from "@rogues/engine";
import type { Tale } from "@rogues/server/protocol";
import { type ReactNode, useState } from "react";
import type { StoryPage } from "../ui/storybook.ts";
import { Mark } from "./Brand.tsx";
import { Glyph } from "./Glyph.tsx";
import { Button } from "./kit.tsx";
import { nameOf } from "./People.ts";

function Placeholder({ children, tall = false }: { children: ReactNode; tall?: boolean }) {
  return (
    <div className="r-book-todo" data-tall={tall}>
      <b>Placeholder</b>
      {children}
    </div>
  );
}

function Picture({ page }: { page: StoryPage }) {
  if (!page.picture) return <Placeholder tall>Picture goes here</Placeholder>;
  return (
    <div className="r-book-plate">
      <img src={page.picture} alt={page.shows ?? ""} draggable={false} />
    </div>
  );
}

/** "14 December". */
function dayOf(at: number): string {
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
}

function Words({ page, tale }: { page: StoryPage; tale: Tale | undefined }) {
  return (
    <div className="r-book-words">
      <h2>{page.name}</h2>
      {page.story ? <p>{page.story}</p> : <Placeholder>Story text goes here</Placeholder>}
      <ul>
        {page.objectives.map((o) => {
          const done = tale?.done.includes(o.id);
          return (
            <li key={o.id} data-done={done}>
              {done === undefined ? (
                <span className="r-book-open-mark" />
              ) : (
                <span role="img" aria-label={done ? "Done" : "Not done"}>
                  <Glyph name={done ? "success" : "failure"} />
                </span>
              )}
              {o.name}
            </li>
          );
        })}
      </ul>
      {tale && (
        <p className="r-book-told">
          Played by {listed(tale.people.map(nameOf))}, {dayOf(tale.at)}
        </p>
      )}
    </div>
  );
}

export interface StorybookProps {
  pages: readonly StoryPage[];
  /** The place of the page it's open at. */
  at: number;
  /** The scenarios finished, oldest first. */
  tales: readonly Tale[];
  hint?: string | null;
  /** A page part-way through turning, from this one: for an example. */
  turningFrom?: number;
  onTurn?: (by: -1 | 1) => void;
  onChoose?: () => void;
}

export function StorybookView({
  pages,
  at,
  tales,
  hint = null,
  turningFrom,
  onTurn,
  onChoose,
}: StorybookProps) {
  // The page before, while its leaf turns over to the one it's at now.
  const [last, setLast] = useState(at);
  const [from, setFrom] = useState<number | null>(turningFrom ?? null);
  if (at !== last) {
    setLast(at);
    setFrom(last);
  }
  const page = pages[at] as StoryPage;
  const was = from === null || from === at ? null : (pages[from] as StoryPage);
  const onward = from !== null && at > from;
  const taleOf = (p: StoryPage) => tales.findLast((t) => t.scenario === p.id);
  const words = (p: StoryPage) => <Words page={p} tale={taleOf(p)} />;
  // Under the leaf: the page it uncovers, and the one it hasn't covered yet.
  const left = was && onward ? was : page;
  const right = was && !onward ? was : page;
  return (
    <section className="r-book" aria-label="Storybook">
      <div className="r-book-page" data-side="left">
        <Picture page={left} />
      </div>
      <div className="r-book-page" data-side="right">
        {words(right)}
        {!was && page.playable && (
          <Button kind="primary" className="r-book-choose" hint={hint} onPress={onChoose}>
            {taleOf(page) ? "Play again" : "Choose"}
          </Button>
        )}
      </div>
      {was && (
        <div
          key={`${from} ${at}`}
          className="r-book-leaf"
          data-onward={onward}
          data-still={turningFrom !== undefined}
          aria-hidden="true"
          onAnimationEnd={() => setFrom(null)}
        >
          <div className="r-book-page" data-side="right">
            {words(onward ? was : page)}
          </div>
          <div className="r-book-page" data-side="left">
            <Picture page={onward ? page : was} />
          </div>
        </div>
      )}
      {at > 0 && (
        <button
          type="button"
          className="r-book-turn"
          data-side="left"
          aria-label="Page before"
          onClick={() => onTurn?.(-1)}
        >
          <Glyph name="turnLeft" />
        </button>
      )}
      {at < pages.length - 1 && (
        <button
          type="button"
          className="r-book-turn"
          data-side="right"
          aria-label="Next page"
          onClick={() => onTurn?.(1)}
        >
          <Glyph name="turnRight" />
        </button>
      )}
    </section>
  );
}

/** The storybook closed on the scenario chosen, in the lobby's corner: a click opens it again. */
export function ClosedBook({ name, onOpen }: { name: string; onOpen?: (() => void) | undefined }) {
  return (
    <button
      type="button"
      className="r-book-closed"
      aria-label={`${name}: open the storybook`}
      onClick={onOpen}
    >
      <span>{name}</span>
      <Mark className="r-book-mark" />
    </button>
  );
}
