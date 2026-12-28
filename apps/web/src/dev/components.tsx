/**
 * Dev only: how the isolation route draws each pure view from an example's
 * scene. Each entry renders the view alone, with no store and no callbacks.
 */

import type { RoomSummary } from "@rogues/server/protocol";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { rogueById, viewedRogue } from "../game/describe.ts";
import { keyHint } from "../input/keys.ts";
import { pileAnswersHeld } from "../ui/menuModel.ts";
import type { LoadedReport } from "../ui/store.ts";
import { BandView, bandData } from "../view/Band.tsx";
import { Studio } from "../view/Brand.tsx";
import { CampaignListView, DeleteCampaignView } from "../view/Campaigns.tsx";
import { DebugPanelView } from "../view/DebugPanel.tsx";
import { DetailsLayer, DetailsView, detailsData, detailsNote } from "../view/Details.tsx";
import { detailsKey } from "../view/detailsKey.ts";
import { GameOverView, gameOverData } from "../view/GameOver.tsx";
import { GhostView, ghostData, labelOver } from "../view/Ghost.tsx";
import { CELL_H, CELL_W } from "../view/geometry.ts";
import { DetailsCard } from "../view/kit.tsx";
import { LeftView } from "../view/Left.tsx";
import { LobbyView, SeatsView } from "../view/Lobby.tsx";
import { LogButton, LogPanelView, logData } from "../view/Log.tsx";
import { NowView, nowData } from "../view/Now.tsx";
import { ObjectivesButton, ObjectivesPanelView, objectivesData } from "../view/Objectives.tsx";
import { RoomNoticeView } from "../view/OnlineBanner.tsx";
import { PilesView, PileViewerView, pilesData, pileViewerData } from "../view/Pile.tsx";
import { ProfileView } from "../view/Profile.tsx";
import { ReportBannerView } from "../view/ReportBanner.tsx";
import { RogueMenuView, rogueMenuData } from "../view/RogueMenu.tsx";
import { Room, roomData } from "../view/Room.tsx";
import { RoundView, roundData } from "../view/Round.tsx";
import { SettledCard } from "../view/SettledCard.tsx";
import { SoundSettingView } from "../view/SoundSetting.tsx";
import {
  CreditsView,
  MenuListView,
  menuItems,
  ReportFormActions,
  ReportFormView,
  SettingsView,
  SystemMenuView,
  type SystemScreen,
} from "../view/SystemMenu.tsx";
import { type Scene, viewerOf } from "../view/scene.ts";
import { TitlePanelView, TitleScreenView } from "../view/TitleScreen.tsx";
import { takeKey } from "../view/takeKey.ts";
import { LOBBIES, MANY, ME, MINE, NOW, OWN, STAMP, TO_JOIN } from "./campaigns.ts";
import type { ComponentName, Example } from "./examples.ts";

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

const REPORT: LoadedReport = {
  file: "rogues-report-2026-12-21-1432.json",
  kind: "bug",
  text: "Lydia's Look tab opened Spider's deck after the hand-over.",
  filedAt: new Date(NOW - 3_600_000).toISOString(),
  build: null,
  divergence: null,
  context: "seed 1 · mouse · 1280 × 720",
};

const GAME_MENU_SCREENS = ["menu", "players", "settings", "settings-muted", "credits", "report"];
/** The title screen's cases: the player's name, what is open in the mark's place, and what is asked over it. The studio's lockup is shown alone. */
const TITLE_SCREENS: Record<
  string,
  {
    list?: RoomSummary[];
    settings?: true;
    credits?: true;
    /** The player has no name yet. */
    first?: true;
    asking?: true;
    deleting?: RoomSummary;
    heldAt?: number;
    notice?: string;
  }
> = {
  menu: {},
  first: { first: true },
  name: { first: true, asking: true },
  deleted: { notice: "The campaign K7QM was deleted." },
  join: { list: TO_JOIN },
  "join-many": { list: MANY },
  "join-held": { list: MINE, heldAt: 0.6 },
  "join-none": { list: [] },
  settings: { settings: true },
  credits: { credits: true },
  delete: { list: MINE, deleting: MINE[0] as RoomSummary },
};
const NOTICES = ["offline", "builds", "everything", "outdated", "outdated-playing"];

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
/** The Settings screen, with the sound at 70%. */
function soundSettings(scene: Scene, muted: boolean) {
  const hint = keyHint("confirm", scene.ui.device);
  const row = (focused: boolean) => (
    <SoundSettingView volume={0.7} muted={muted} focused={focused} hint={hint} />
  );
  return (
    <SettingsView settings={[{ id: "sound", row, step: () => {} }]} focused={cursorAt(scene)} />
  );
}

function gameMenu(scene: Scene, example: Example): ReactNode {
  const muted = example.screen === "settings-muted";
  const screen = muted ? "settings" : (example.screen as SystemScreen);
  const online = example.online;
  const frame = { screen, hint: keyHint("systemMenu", scene.ui.device) };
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
        soundSettings(scene, muted)
      ) : screen === "credits" ? (
        <CreditsView />
      ) : (
        <MenuListView
          items={online ? menuItems() : menuItems().filter((i) => i.id !== "players")}
          focused={cursorAt(scene)}
        />
      )}
    </SystemMenuView>
  );
}

/**
 * The band, with what is being dragged (an example's `taken`) drawn where the
 * pointer would be: over the place it's over, or just above where it came from.
 */
function IsolatedBand({ scene, example }: { scene: Scene; example: Example }) {
  const { taken } = scene.ui;
  const band = bandData(scene, subject(scene, example));
  const ghost = ghostData(scene, labelOver(band.piles, taken));
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (taken?.how !== "drag") return;
    const over = taken.targets.find((t) => t.key === taken.over)?.place.at;
    const place =
      over === "discard"
        ? '.r-pile[data-pile="discard"]'
        : over === "hand"
          ? ".r-hand"
          : over === "table"
            ? ".r-inplay"
            : null;
    const from = `[data-take="${CSS.escape(takeKey.key(taken.source))}"]`;
    const box = document.querySelector(place ?? from)?.getBoundingClientRect();
    if (box) setAt({ x: box.left + box.width / 2 + 11, y: place ? box.bottom - 16 : box.top - 40 });
  }, [taken]);
  return (
    <>
      <BandView band={band} />
      {ghost && at && <GhostView ghost={ghost} at={at} />}
    </>
  );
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
              hint={keyHint("objectives", ui.device)}
            />
            <LogButton open={open === "log"} hint={keyHint("log", ui.device)} />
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
    const enemy = roomData(scene, example.cell).pieces.find((p) => p.kind === "enemy");
    return enemy ? detailsKey.piece(example.cell, enemy.key) : "";
  }
  return example.details?.(scene.state) ?? detailsKey.rogue(subject(scene, example)?.id ?? "");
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
    render: (scene) => <NowView data={nowData(scene)} held={scene.held} />,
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
  SettledCard: {
    about: "An objective's card, as it is shown the moment the objective is achieved or lost",
    viewport: { width: 720, height: 520 },
    problem: ({ state }, example) =>
      objectivesData(state).all.some((o) => o.id === example.screen && o.standing !== "open")
        ? null
        : "No such objective settled",
    render: ({ state }, example) => {
      const objective = objectivesData(state).all.find((o) => o.id === example.screen);
      return objective && <SettledCard objective={objective} />;
    },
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
      const hint = pileAnswersHeld(scene, scene.ui.pileOpen)
        ? null
        : keyHint("back", scene.ui.device);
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
    about: "The game menu (Esc) and its screens: Settings, Credits, a report",
    viewport: { width: 720, height: 640 },
    problem: (_, example) => screenProblem(example, GAME_MENU_SCREENS),
    render: gameMenu,
  },
  Title: {
    about:
      "The title screen: its choices, the player's name, the list of campaigns and deleting one, the settings and the credits",
    viewport: { width: 1280, height: 720 },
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
      const { list, settings, credits, first = false, asking = false, deleting } = screen;
      return (
        <TitleScreenView
          view={list ? "join" : settings ? "settings" : credits ? "credits" : "menu"}
          focused={cursorAt(scene)}
          notice={screen.notice ?? null}
          profile={<ProfileView profile={{ name: first ? "" : ME.name, open: asking, asking }} />}
          open={
            list ? (
              <CampaignListView
                list={{ rooms: list, mine: OWN, error: null, stamp: STAMP, now: NOW, me: ME }}
                heldAt={screen.heldAt}
              />
            ) : settings ? (
              <TitlePanelView view="settings" hint={keyHint("systemMenu", scene.ui.device)}>
                {soundSettings(scene, false)}
              </TitlePanelView>
            ) : (
              credits && (
                <TitlePanelView view="credits" hint={keyHint("systemMenu", scene.ui.device)}>
                  <CreditsView />
                </TitlePanelView>
              )
            )
          }
          dialog={
            deleting && (
              <div className="r-system-layer">
                <DeleteCampaignView room={deleting} me={ME} />
              </div>
            )
          }
        />
      );
    },
  },
  Lobby: {
    about: "A campaign's lobby: the storybook, the pool of rogues and each player's area",
    viewport: { width: 1280, height: 720 },
    problem: (_, example) => screenProblem(example, Object.keys(LOBBIES)),
    render: (_, example) => {
      const at = LOBBIES[example.screen ?? ""];
      if (!at) return null;
      return (
        <LobbyView
          {...at}
          profile={<ProfileView profile={{ name: ME.name, open: false, asking: false }} />}
        />
      );
    },
  },
  Seats: {
    about: "Players and seats: who holds which rogue of the scenario being played",
    viewport: { width: 1280, height: 720 },
    problem: (_, { online }) => (online ? null : "The game has no room"),
    render: ({ state, ui }, { online, lifted = null }) => (
      <SeatsView
        seats={{
          code: "K7QM",
          copied: false,
          rogues: state.rogues.map((r) => r.id),
          areas: [
            { id: "me", you: true, name: ME.name, seats: online?.seats ?? [] },
            ...(online?.players ?? []).map((p) => ({ ...p, id: p.name, you: false })),
          ],
          closed: false,
          lifted,
          dragged: null,
          hint: keyHint("confirm", ui.device),
        }}
        profile={<ProfileView profile={{ name: ME.name, open: false, asking: false }} />}
      />
    ),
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
    about: "The notice when something is wrong with the room, or its scenario is out of date",
    viewport: { width: 720, height: 360 },
    problem: (_, example) => screenProblem(example, NOTICES),
    render: (_, example) => (
      <RoomNoticeView
        notice={{
          ...(example.screen?.startsWith("outdated")
            ? { outdated: { playing: example.screen === "outdated" ? 0 : 2 } }
            : {}),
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
