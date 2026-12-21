/**
 * Dev only: how the isolation route draws each pure view from an example's
 * scene. Each entry renders the view alone, with no store and no callbacks.
 */

import type { ReactNode } from "react";
import { rogueById, viewedRogue } from "../game/describe.ts";
import { generalOptions } from "../game/options.ts";
import { CornerView, sheetData, tableData } from "../view/Corner.tsx";
import { CELL_H, CELL_W } from "../view/geometry.ts";
import { HandView, handData } from "../view/Hand.tsx";
import { RecentView, recentData } from "../view/RecentList.tsx";
import { ResolutionView, resolutionData } from "../view/Resolution.tsx";
import { Room, roomData } from "../view/Room.tsx";
import {
  AlarmView,
  alarmData,
  OthersView,
  othersData,
  StatusView,
  statusData,
} from "../view/Status.tsx";
import type { Scene } from "../view/scene.ts";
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
  /** Where a peek shows outside it, so the frame leaves room: above (hand) or to the right (table). */
  peek?(scene: Scene): "above" | "right" | null;
}

/** The rogue whose hand or column an example shows: its `rogue`, else the rogue on screen. */
function subject({ state, ui, seat }: Scene, example: Example) {
  return example.rogue ? rogueById(state, example.rogue) : viewedRogue(state, ui.viewRogue, seat);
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
  ResolutionPanel: {
    about: "Whatever is being resolved: a test, a window, a choice, a result",
    viewport: { width: 1280, height: 600 },
    problem: (scene) => (resolutionData(scene) ? null : "Nothing is resolving: no panel"),
    render: (scene) => <ResolutionView data={resolutionData(scene)} />,
  },
  Hand: {
    about: "The rogue on screen's hand, each card in its state",
    viewport: { width: 1280, height: 640 },
    problem: (scene, example) => {
      const rogue = subject(scene, example);
      return rogue?.status === "active" ? null : "No active rogue to show";
    },
    render: (scene, example) => {
      const rogue = subject(scene, example);
      return rogue && <HandView hand={handData(scene, rogue)} />;
    },
    peek: ({ ui }) => (ui.cursorVisible && ui.cursor.zone === "hand" ? "above" : null),
  },
  Corner: {
    about: "The left column: the rogue's cards in play on their character sheet",
    viewport: { width: 800, height: 560 },
    problem: (scene, example) => (subject(scene, example) ? null : "No rogue to show"),
    render: (scene, example) => {
      const rogue = subject(scene, example);
      return (
        rogue && <CornerView table={tableData(scene, rogue)} sheet={sheetData(scene, rogue)} />
      );
    },
    peek: ({ ui }) => (ui.cursorVisible && ui.cursor.zone === "table" ? "right" : null),
  },
  Status: {
    about: "The round, the phase and whose turn it is",
    viewport: { width: 720, height: 520 },
    problem: () => null,
    render: (scene) => (
      <StatusView
        status={statusData(scene)}
        endTurn={{
          hint: "Space",
          // Lit when the engine offers it; pressing it does nothing here.
          onPress: generalOptions(scene.state.pending).some((o) => o.kind === "endTurn")
            ? () => {}
            : null,
        }}
      />
    ),
  },
  Alarm: {
    about: "The Alarm meter with its thresholds",
    viewport: { width: 720, height: 520 },
    problem: () => null,
    render: (scene) => <AlarmView alarm={alarmData(scene)} />,
  },
  Recent: {
    about: "The last few events, newest first",
    viewport: { width: 1280, height: 800 },
    problem: () => null,
    render: (scene) => <RecentView recent={recentData(scene)} />,
  },
  Others: {
    about: "The other rogues, beside the turn controls",
    viewport: { width: 720, height: 520 },
    problem: () => null,
    render: (scene, example) => (
      <div className="r-isolate-stack">
        <OthersView others={othersData(scene, subject(scene, example)?.id ?? null)} />
      </div>
    ),
  },
};
