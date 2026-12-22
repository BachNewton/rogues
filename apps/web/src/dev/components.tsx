/**
 * Dev only: how the isolation route draws each pure view from an example's
 * scene. Each entry renders the view alone, with no store and no callbacks.
 */

import { allRogueDefs } from "@rogues/engine";
import type { Player, RoomSummary } from "@rogues/server/protocol";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { rogueById, viewedRogue } from "../game/describe.ts";
import { pileAnswersHeld } from "../ui/menuModel.ts";
import type { LoadedReport } from "../ui/store.ts";
import { BandView, bandData } from "../view/Band.tsx";
import { Studio } from "../view/Brand.tsx";
import { CardFace } from "../view/Card.tsx";
import { DebugPanelView } from "../view/DebugPanel.tsx";
import { DetailsLayer, DetailsView, detailsData, detailsNote } from "../view/Details.tsx";
import { detailsKey } from "../view/detailsKey.ts";
import { GameOverView, gameOverData } from "../view/GameOver.tsx";
import { CELL_H, CELL_W } from "../view/geometry.ts";
import { DetailsCard } from "../view/kit.tsx";
import { LeftView } from "../view/Left.tsx";
import { LOG_HINT, LogButton, LogPanelView, logData } from "../view/Log.tsx";
import { ContextMenuView, contextMenuData } from "../view/Menus.tsx";
import { NowView, nowData } from "../view/Now.tsx";
import {
  OBJECTIVES_HINT,
  ObjectivesButton,
  ObjectivesPanelView,
  objectivesData,
} from "../view/Objectives.tsx";
import { RoomNoticeView } from "../view/OnlineBanner.tsx";
import {
  DeleteGameView,
  HOLD_ALL_HINT,
  JoinListActions,
  JoinListView,
  joinListNote,
  PlayersActions,
  PlayersView,
  playersData,
} from "../view/OnlineMenu.tsx";
import { PilesView, PileViewerView, pilesData, pileViewerData } from "../view/Pile.tsx";
import { ReportBannerView } from "../view/ReportBanner.tsx";
import { RogueName, RogueToken } from "../view/RogueBadge.tsx";
import { classLabel, RogueMenuView, rogueMenuData } from "../view/RogueMenu.tsx";
import { Room, roomData } from "../view/Room.tsx";
import { RoundView, roundData } from "../view/Round.tsx";
import {
  CreditsView,
  MENU_HINT,
  MenuListView,
  ReportFormActions,
  ReportFormView,
  SettingsView,
  SYSTEM_ITEMS,
  SystemMenuView,
  type SystemScreen,
} from "../view/SystemMenu.tsx";
import { type Scene, viewerOf } from "../view/scene.ts";
import { TeamPickerView, teamChoice } from "../view/TeamPicker.tsx";
import { JoinPanelView, type TitleItemId, TitleScreenView } from "../view/TitleScreen.tsx";
import { type ComponentName, type Example, runExample } from "./examples.ts";
import { PALETTES } from "./palettes.ts";

export interface IsolatedComponent {
  /** What it is, for the index. */
  about: string;
  /**
   * A window size it reads well at: big enough for it and the details card it
   * shows, and landscape and over 500px tall, so the HUD isn't in its phone layout.
   */
  viewport: { width: number; height: number };
  /** Why this example can't be drawn, if it can't: the test fails on it. */
  problem(scene: Scene, example: Example): string | null;
  render(scene: Scene, example: Example): ReactNode;
  /** Where a details card shows outside it, so the frame leaves room: above a card in the band. */
  details?(scene: Scene): "above" | null;
}

/** The rogue whose cards and piles an example shows: its `rogue`, else the rogue on screen. */
function subject(scene: Scene, example: Example) {
  return example.rogue
    ? rogueById(scene.state, example.rogue)
    : viewedRogue(scene.state, viewerOf(scene));
}

/** The keyboard's cursor, where an example shows it: `menuIndex` stands in for any menu's. */
function cursorAt(scene: Scene): number | null {
  return scene.ui.cursorVisible ? scene.ui.menuIndex : null;
}

/** A time the list of games counts back from, so its "ago"s never change. */
const NOW = Date.UTC(2026, 11, 22, 18, 0);

/** This build's stamp in the list of games, and an older build's. */
const STAMP = "now";
const OLDER = "older";

/** Sample games for the list of games: rooms come from the server, not the engine. */
const ROOMS: RoomSummary[] = [
  {
    code: "K7QM",
    stamp: STAMP,
    rogues: ["spider", "lydia"],
    round: 3,
    over: false,
    players: [
      { id: "a", name: "Alex", seats: ["spider"], chosen: true, build: "" },
      { id: "b", name: "Sarah", seats: [], chosen: true, build: "" },
    ],
    lastPlayed: NOW - 4 * 60_000,
    played: true,
  },
  {
    code: "PX2D",
    stamp: STAMP,
    rogues: ["zara", "falo", "lydia"],
    round: 1,
    over: false,
    players: [],
    lastPlayed: NOW - 26 * 3_600_000,
    played: true,
  },
];

/** The same, started on an older build. */
const OUTDATED: RoomSummary[] = [
  {
    code: "8HTR",
    stamp: OLDER,
    rogues: ["spider", "lydia"],
    round: 5,
    over: false,
    players: [{ id: "c", name: "Tom", seats: ["spider", "lydia"], chosen: true, build: "" }],
    lastPlayed: NOW - 90 * 60_000,
    played: true,
  },
  {
    code: "W3NB",
    stamp: OLDER,
    rogues: ["falo"],
    round: 2,
    over: false,
    players: [],
    lastPlayed: NOW - 3 * 24 * 3_600_000,
    played: true,
  },
];

const REPORT: LoadedReport = {
  file: "rogues-report-2026-12-21-1432.json",
  kind: "bug",
  text: "Lydia's Look tab opened Spider's deck after the hand-over.",
  filedAt: new Date(NOW - 3_600_000).toISOString(),
  build: null,
  divergence: null,
  context: "seed 1 · mouse · 1280 × 720",
};

const GAME_MENU_SCREENS = ["menu", "players", "settings", "credits", "report"];
/** The title screen's cases: which of its views each shows, with which games, and what is being deleted. The studio's lockup is shown alone. */
const TITLE_SCREENS: Record<
  string,
  { view: "menu" | "team" | "join"; rooms?: RoomSummary[]; deleting?: RoomSummary; notice?: string }
> = {
  menu: { view: "menu" },
  deleted: { view: "menu", notice: "The game K7QM was deleted." },
  team: { view: "team" },
  join: { view: "join" },
  outdated: { view: "join", rooms: [...ROOMS, ...OUTDATED] },
  delete: { view: "join", deleting: ROOMS[0] as RoomSummary },
};
const NOTICES = ["offline", "builds", "everything", "outdated"];

function screenProblem(example: Example, screens: string[]): string | null {
  return example.screen && screens.includes(example.screen)
    ? null
    : `No screen "${example.screen ?? ""}": one of ${screens.join(", ")}`;
}

const REPORT_DRAFT = {
  kind: "bug" as const,
  text: "The guard attacked Spider while she was hidden.",
};

/** The game menu on one of its screens. */
function gameMenu(scene: Scene, example: Example): ReactNode {
  const screen = example.screen as SystemScreen;
  const online = example.online;
  const frame = { screen, hint: MENU_HINT[scene.ui.device] };
  if (screen === "players") {
    const players = playersData(scene.state.rogues, {
      room: "K7QM",
      connection: "online",
      name: "Sam",
      seats: online?.seats ?? [],
      chosen: !online?.choosing,
      me: "me",
      players: (online?.players ?? []).map(
        (p, i): Player => ({
          id: String(i),
          name: p.name,
          seats: [...p.seats],
          chosen: true,
          build: "",
        }),
      ),
    });
    return (
      <SystemMenuView
        {...frame}
        actions={<PlayersActions players={players} hint={HOLD_ALL_HINT[scene.ui.device]} />}
      >
        <PlayersView players={players} copied={false} />
      </SystemMenuView>
    );
  }
  if (screen === "report") {
    return (
      <SystemMenuView {...frame} actions={<ReportFormActions draft={REPORT_DRAFT} />}>
        <ReportFormView draft={REPORT_DRAFT} />
      </SystemMenuView>
    );
  }
  return (
    <SystemMenuView {...frame}>
      {screen === "settings" ? (
        <SettingsView speed={1.5} focused={cursorAt(scene)} />
      ) : screen === "credits" ? (
        <CreditsView />
      ) : (
        <MenuListView
          items={online ? SYSTEM_ITEMS : SYSTEM_ITEMS.filter((i) => i.id !== "players")}
          focused={cursorAt(scene)}
        />
      )}
    </SystemMenuView>
  );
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

/** The top left of the map: the objectives' summary, the log's button under it, and the panel that is open. */
function topLeft({ state, ui }: Scene): ReactNode {
  const objectives = objectivesData(state);
  const open = ui.leftPanel;
  return (
    <div className="r-isolate-left" data-open={open !== null}>
      <LeftView
        open={open}
        controls={
          <>
            <ObjectivesButton
              objectives={objectives}
              open={open === "objectives"}
              hint={OBJECTIVES_HINT[ui.device]}
            />
            <LogButton open={open === "log"} hint={LOG_HINT[ui.device]} />
          </>
        }
        panel={(name) =>
          name === "log" ? (
            <LogPanelView log={logData(state)} />
          ) : (
            <ObjectivesPanelView objectives={objectives} />
          )
        }
      />
    </div>
  );
}

/** The key a Details example shows: its `details`, else its `cell`'s first enemy's, else its rogue's. */
function detailsFor(scene: Scene, example: Example): string {
  if (example.cell) {
    const enemy = roomData(scene, example.cell).pieces.find((p) => p.enemy !== null);
    return enemy ? detailsKey.piece(example.cell, enemy.key) : "";
  }
  return example.details?.(scene.state) ?? detailsKey.rogue(subject(scene, example)?.id ?? "");
}

/** A card of each class, in the order the classes are listed. */
const CLASS_CARDS = ["masterstroke", "chokehold", "finesse", "lure", "blood-lance", "shiv"];

/** Every rogue's token, on the map and off it, and a card of every class, in one set of colours. */
function Colours({ example }: { example: Example }) {
  const all = allRogueDefs().map((r) => teamChoice(r.id));
  // A room holds a game's rogues, four at most: two rooms, for all of them.
  const rooms = [all.slice(0, 3), all.slice(3)].map((three) => {
    const rogues = three.map((r) => r.badge.id);
    const { scene } = runExample({
      ...example,
      setup: { ...example.setup, rogues },
      steps: [
        ...example.steps,
        () => ({
          type: "debug",
          change: { op: "spawnEnemy", defId: "imperial-guard", cell: "B1" },
        }),
      ],
    });
    return roomData(scene, "B1");
  });
  return (
    <div
      className="r-isolate-colours"
      style={PALETTES[example.screen ?? ""]?.tokens as React.CSSProperties}
    >
      <div>
        {rooms.map((room, i) => (
          <Room
            // biome-ignore lint/suspicious/noArrayIndexKey: two rooms, always in this order
            key={i}
            room={room}
            style={{ position: "relative", width: CELL_W, height: CELL_H }}
          />
        ))}
      </div>
      <div>
        {all.map((r) => (
          <span key={r.badge.id} className="r-isolate-rogue">
            <RogueToken who={r.badge} size="pick" />
            <RogueName who={r.badge} />
            <span className="r-team-classes">
              {r.classes.map((c) => (
                <span key={c} className="r-team-class" data-class={c}>
                  {classLabel(c)}
                </span>
              ))}
            </span>
          </span>
        ))}
      </div>
      <div>
        {CLASS_CARDS.map((defId) => (
          <span key={defId} className="r-now-card">
            <CardFace defId={defId} size="hand" />
          </span>
        ))}
      </div>
    </div>
  );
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
    about: "The round across the top: a frame per rogue and the Alarm, over the round's phases",
    viewport: { width: 1280, height: 520 },
    problem: () => null,
    render: (scene, example) => {
      const viewed = subject(scene, example)?.id ?? null;
      const open = scene.ui.menu?.kind === "rogue" ? scene.ui.menu.rogue : null;
      const data = open ? rogueMenuData(scene, open, viewed) : null;
      const menu = open && data ? { rogue: open, view: <RogueMenuView menu={data} /> } : null;
      return <RoundView round={roundData(scene, viewed)} menu={menu} />;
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
    render: topLeft,
  },
  Objectives: {
    about: "The objectives: their summary above the log's button, and the panel it opens",
    viewport: { width: 720, height: 600 },
    problem: () => null,
    render: topLeft,
  },
  Band: {
    about: "The band: the piles, the rogue's cards in play and their hand, each card in its state",
    viewport: { width: 1280, height: 640 },
    problem: (scene, example) => (subject(scene, example) ? null : "No rogue to show"),
    render: (scene, example) => (
      <>
        <IsolatedBand scene={scene} example={example} />
        <DetailsLayer scene={scene} viewport={{ width: 1280, height: 640 }} />
      </>
    ),
    details: ({ ui }) => (ui.cursorVisible && ui.cursor.zone !== "map" ? "above" : null),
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
      const hint = pileAnswersHeld(scene, scene.ui.pileOpen) ? null : "Backspace";
      return viewer && <PileViewerView viewer={viewer} hint={hint} />;
    },
  },
  RogueMenu: {
    about:
      "A rogue's menu, from their frame in the round strip: stats, ability, injuries, switching",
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
  Details: {
    about:
      "A details card, as hovering a thing shows it: a rogue's (`rogue`), an enemy's (`cell`, the room it's in), or the thing whose key its `details` gives",
    viewport: { width: 720, height: 560 },
    problem: (scene, example) =>
      detailsData(scene, detailsFor(scene, example)) ? null : "Nothing to show",
    render: (scene, example) => {
      const data = detailsData(scene, detailsFor(scene, example));
      return (
        data && (
          <DetailsCard kind={data.kind} note={detailsNote(data)}>
            <DetailsView data={data} />
          </DetailsCard>
        )
      );
    },
  },
  GameOver: {
    about: "The end of a game: who got out, the objectives and the XP",
    viewport: { width: 720, height: 720 },
    problem: ({ state }) => (state.result ? null : "The game isn't over"),
    render: ({ state }) => {
      const over = gameOverData(state);
      return over && <GameOverView over={over} />;
    },
  },
  GameMenu: {
    about: "The game menu (Esc) and its screens: Players and seats, Settings, Credits, a report",
    viewport: { width: 720, height: 640 },
    problem: (_, example) => screenProblem(example, GAME_MENU_SCREENS),
    render: gameMenu,
  },
  Title: {
    about: "The title screen: its two choices, the team picker, the list of games and deleting one",
    viewport: { width: 1280, height: 800 },
    problem: (_, example) => screenProblem(example, [...Object.keys(TITLE_SCREENS), "studio"]),
    render: (scene, example) => {
      if (example.screen === "studio")
        return (
          <main className="r-title r-isolate-studio">
            <Studio />
          </main>
        );
      const screen = TITLE_SCREENS[example.screen ?? ""];
      if (!screen) return null;
      const rooms = screen.rooms ?? ROOMS;
      const list = { rooms, updated: NOW, error: null, stamp: STAMP, now: NOW };
      return (
        <TitleScreenView
          view={screen.view}
          focused={cursorAt(scene)}
          notice={screen.notice ?? null}
          team={
            <TeamPickerView
              rogues={allRogueDefs().map((r) => teamChoice(r.id))}
              team={["spider", "whisper"]}
              focused={cursorAt(scene)}
              notice={null}
            />
          }
          games={
            <>
              <JoinPanelView note={joinListNote(list)} actions={<JoinListActions />}>
                <JoinListView list={list} />
              </JoinPanelView>
              {screen.deleting && (
                <div className="r-system-layer">
                  <DeleteGameView room={screen.deleting} />
                </div>
              )}
            </>
          }
          onRun={(_: TitleItemId) => {}}
        />
      );
    },
  },
  Colours: {
    about: "A set of class and rogue colours: every rogue's token and a card of every class",
    viewport: { width: 1280, height: 860 },
    problem: (_, example) => screenProblem(example, Object.keys(PALETTES)),
    render: (_, example) => <Colours example={example} />,
  },
  ContextMenu: {
    about: "A room's menu or a card's: what it is, and what can be done with it now",
    viewport: { width: 720, height: 640 },
    problem: (scene) => (contextMenuData(scene) ? null : "No room's or card's menu is open"),
    render: (scene) => {
      const menu = contextMenuData(scene);
      return menu && <ContextMenuView menu={menu} focused={cursorAt(scene)} />;
    },
  },
  Debug: {
    about: "The debug panel (~)",
    viewport: { width: 720, height: 760 },
    problem: () => null,
    render: ({ state }) => (
      <DebugPanelView
        state={state}
        build="Build 143 · ec24ccc · 2026-12-21"
        error={null}
        seed={1}
        commands={0}
        detailMode={false}
      />
    ),
  },
  RoomNotice: {
    about: "The notice when something is wrong with the room, or its game is out of date",
    viewport: { width: 720, height: 360 },
    problem: (_, example) => screenProblem(example, NOTICES),
    render: (_, example) => (
      <RoomNoticeView
        notice={{
          ...(example.screen === "outdated" ? { outdated: "8HTR" } : {}),
          offline: example.screen === "offline" || example.screen === "everything",
          divergence:
            example.screen === "everything"
              ? "This build can't replay the room's game: command 14 was refused."
              : null,
          otherBuild: example.screen === "builds" || example.screen === "everything",
        }}
      />
    ),
  },
  ReportNotice: {
    about: "Dev only: the bug report a game was loaded from",
    viewport: { width: 720, height: 420 },
    problem: () => null,
    render: () => <ReportBannerView report={REPORT} />,
  },
};
