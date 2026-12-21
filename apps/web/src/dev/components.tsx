/**
 * Dev only: how the isolation route draws each pure view from an example's
 * scene. Each entry renders the view alone, with no store and no callbacks.
 */

import type { ReactNode } from "react";
import { rogueById, viewedRogue } from "../game/describe.ts";
import { generalOptions } from "../game/options.ts";
import { CornerView, tableData } from "../view/Corner.tsx";
import { CELL_H, CELL_W } from "../view/geometry.ts";
import { HandView, handData } from "../view/Hand.tsx";
import { LOG_HINT, LogButtonView, LogView, logData } from "../view/Log.tsx";
import { PartyView, partyData } from "../view/Party.tsx";
import { ResolutionView, resolutionData } from "../view/Resolution.tsx";
import { RogueMenuView, rogueMenuData } from "../view/RogueMenu.tsx";
import { RoguePeekView, roguePeekData } from "../view/RoguePeek.tsx";
import { Room, roomData } from "../view/Room.tsx";
import { AlarmView, alarmData, StatusView, statusData } from "../view/Status.tsx";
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
  /** Where a peek shows outside it, so the frame leaves room: above (hand) or to the right (table). */
  peek?(scene: Scene): "above" | "right" | null;
}

/** The rogue whose hand or column an example shows: its `rogue`, else the rogue on screen. */
function subject(scene: Scene, example: Example) {
  return example.rogue
    ? rogueById(scene.state, example.rogue)
    : viewedRogue(scene.state, viewerOf(scene));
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
    about: "The foot of the left column: the rogue's cards in play, and Falo's ability",
    viewport: { width: 800, height: 560 },
    problem: (scene, example) => (subject(scene, example) ? null : "No rogue to show"),
    render: (scene, example) => {
      const rogue = subject(scene, example);
      return rogue && <CornerView table={tableData(scene, rogue)} />;
    },
    peek: ({ ui }) => (ui.cursorVisible && ui.cursor.zone === "table" ? "right" : null),
  },
  Status: {
    about: "The round and the phase",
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
  Log: {
    about: "The log's button, and its panel open: rounds, phases and turns, with each test's sum",
    viewport: { width: 720, height: 560 },
    problem: () => null,
    render: (scene) => (
      <div className="r-isolate-log">
        <LogButtonView open hint={LOG_HINT[scene.ui.device]} />
        <LogView log={logData(scene.state)} open />
      </div>
    ),
  },
  Party: {
    about: "A frame per rogue, in seat order: health, gear, status, whose turn",
    viewport: { width: 720, height: 520 },
    problem: () => null,
    render: (scene, example) => (
      <PartyView party={partyData(scene, subject(scene, example)?.id ?? null)} />
    ),
  },
  RogueMenu: {
    about: "A rogue's menu, from their party frame: stats, ability, injuries, switching",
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
