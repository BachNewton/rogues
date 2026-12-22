/**
 * Dev only: how the isolation route draws each pure view from an example's
 * scene. Each entry renders the view alone, with no store and no callbacks.
 */

import { type ReactNode, useLayoutEffect, useState } from "react";
import { rogueById, viewedRogue } from "../game/describe.ts";
import { BandView, bandData } from "../view/Band.tsx";
import { CELL_H, CELL_W } from "../view/geometry.ts";
import { LOG_HINT, LogView, logData } from "../view/Log.tsx";
import { NowView, nowData } from "../view/Now.tsx";
import { PilesView, PileViewerView, pilesData, pileViewerData } from "../view/Pile.tsx";
import { RogueMenuView, rogueMenuData } from "../view/RogueMenu.tsx";
import { RoguePeekView, roguePeekData } from "../view/RoguePeek.tsx";
import { Room, roomData } from "../view/Room.tsx";
import { RoundView, roundData } from "../view/Round.tsx";
import { type Scene, viewerOf } from "../view/scene.ts";
import type { ComponentName, Example } from "./examples.ts";

export interface IsolatedComponent {
  /** What it is, for the index. */
  about: string;
  /**
   * A window size it reads well at: big enough for it and its peeks, and
   * landscape and over 500px tall, so the HUD isn't in its phone layout.
   */
  viewport: { width: number; height: number };
  /** Why this example can't be drawn, if it can't: the test fails on it. */
  problem(scene: Scene, example: Example): string | null;
  render(scene: Scene, example: Example): ReactNode;
  /** Where a peek shows outside it, so the frame leaves room: above a card in the band. */
  peek?(scene: Scene): "above" | null;
}

/** The rogue whose cards and piles an example shows: its `rogue`, else the rogue on screen. */
function subject(scene: Scene, example: Example) {
  return example.rogue
    ? rogueById(scene.state, example.rogue)
    : viewedRogue(scene.state, viewerOf(scene));
}

/**
 * The band, with the card being dragged (an example's `dragging`) drawn where
 * the pointer would be: over the place it's over, or just above where it came
 * from (its place in hand, or the deck).
 */
function IsolatedBand({ scene, example }: { scene: Scene; example: Example }) {
  const drag = scene.ui.dragging;
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (!drag) return;
    const over =
      drag.over === "discard"
        ? '.r-pile[data-pile="discard"]'
        : drag.over === "hand"
          ? ".r-hand"
          : null;
    const from =
      drag.uid === null ? '.r-pile[data-pile="deck"]' : `.r-hand .r-card[data-uid="${drag.uid}"]`;
    const box = document.querySelector(over ?? from)?.getBoundingClientRect();
    if (box) setAt({ x: box.left + box.width / 2, y: box.top + (over ? box.height / 2 : -40) });
  }, [drag]);
  const ghost = drag && at ? { uid: drag.uid, ...at } : null;
  return <BandView band={bandData(scene, subject(scene, example), ghost)} />;
}

export const COMPONENTS: Record<ComponentName, IsolatedComponent> = {
  Room: {
    about: "A room on the map: name, locks, Defense, attachments, rogues and enemies",
    viewport: { width: 720, height: 520 },
    problem: (scene, example) =>
      !example.cell
        ? "No cell given"
        : scene.state.locations.some((l) => l.cell === example.cell)
          ? null
          : `No room at ${example.cell}`,
    render: (scene, example) => (
      <Room room={roomData(scene, example.cell ?? "")} style={{ width: CELL_W, height: CELL_H }} />
    ),
  },
  Round: {
    about: "The round across the top: its steps, a frame per rogue, the Alarm and the enemies",
    viewport: { width: 1280, height: 520 },
    problem: () => null,
    render: (scene, example) => {
      const viewed = subject(scene, example)?.id ?? null;
      const open = scene.ui.menu?.kind === "rogue" ? scene.ui.menu.rogue : null;
      const menu = open ? rogueMenuData(scene, open, viewed) : null;
      return (
        <RoundView
          round={roundData(scene, viewed)}
          menu={open && menu ? { rogue: open, view: <RogueMenuView menu={menu} /> } : null}
        />
      );
    },
  },
  Now: {
    about: 'The "now" box: a turn, a test, its result, a window, a choice',
    viewport: { width: 720, height: 560 },
    problem: () => null,
    render: (scene) => <NowView data={nowData(scene)} />,
  },
  Log: {
    about: "The log: its button, and the panel it opens down the left side",
    viewport: { width: 720, height: 600 },
    problem: () => null,
    render: (scene) => (
      <div className="r-isolate-log">
        <LogView
          log={logData(scene.state)}
          open={scene.ui.logOpen}
          hint={LOG_HINT[scene.ui.device]}
        />
      </div>
    ),
  },
  Band: {
    about: "The band: the piles, the rogue's cards in play and their hand, each card in its state",
    viewport: { width: 1280, height: 640 },
    problem: (scene, example) => (subject(scene, example) ? null : "No rogue to show"),
    render: (scene, example) => <IsolatedBand scene={scene} example={example} />,
    peek: ({ ui }) => (ui.cursorVisible && ui.cursor.zone !== "map" ? "above" : null),
  },
  Piles: {
    about: "The discard pile and the deck, with its Look tab",
    viewport: { width: 720, height: 520 },
    problem: (scene, example) => (subject(scene, example) ? null : "No rogue to show"),
    render: (scene, example) => (
      <div className="r-isolate-piles">
        <PilesView piles={pilesData(scene, subject(scene, example))} />
      </div>
    ),
  },
  PileViewer: {
    about: "A pile's cards, listed: the deck sorted by name, the discard pile newest first",
    viewport: { width: 1280, height: 720 },
    problem: (scene, example) =>
      pileViewerData(scene, subject(scene, example)) ? null : "No pile's list is open",
    render: (scene, example) => {
      const viewer = pileViewerData(scene, subject(scene, example));
      return viewer && <PileViewerView viewer={viewer} hint="Backspace" />;
    },
  },
  RogueMenu: {
    about:
      "A rogue's menu, from their step in the round strip: stats, ability, injuries, switching",
    viewport: { width: 720, height: 600 },
    problem: ({ ui }) => (ui.menu?.kind === "rogue" ? null : "No rogue's menu open"),
    render: (scene, example) => {
      const menu = scene.ui.menu;
      const data =
        menu?.kind === "rogue"
          ? rogueMenuData(scene, menu.rogue, subject(scene, example)?.id ?? null)
          : null;
      return data && <RogueMenuView menu={data} />;
    },
  },
  RoguePeek: {
    about: "A rogue's card, beside their token on the map while it's hovered",
    viewport: { width: 720, height: 520 },
    problem: (scene, example) => (subject(scene, example) ? null : "No rogue to show"),
    render: (scene, example) => (
      <RoguePeekView peek={roguePeekData(scene, subject(scene, example)?.id ?? "")} />
    ),
  },
};
