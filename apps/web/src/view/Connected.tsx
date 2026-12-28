/**
 * The views around the game, drawn from the stores: the game menu and its
 * screens, the game-over dialog, the debug panel, the room's and a report's
 * notices, a room's or card's menu, and the title screen's lists of campaigns
 * and the player's name. Each view is pure, in its own file, so it can be shown alone; these
 * thin wrappers read the stores and answer through them.
 */
import type { RoomSummary } from "@rogues/server/protocol";
import { useCallback, useEffect, useState } from "react";
import { BUILD, buildLabel, STAMP } from "../build.ts";
import { useGame } from "../game/store.ts";
import { keyHint } from "../input/keys.ts";
import { deleteRoom, listRooms } from "../net/api.ts";
import { deviceId, forgetCampaign, rememberedCampaigns } from "../net/device.ts";
import {
  announceName,
  endOutdated,
  finishScenario,
  holdSeats,
  reconnect,
  setName,
  useOnline,
} from "../net/online.ts";
import { buildReport, downloadReport } from "../report/report.ts";
import { onCameraMove } from "../ui/camera.ts";
import { freeArea } from "../ui/freeArea.ts";
import { leaveGame, openCampaign } from "../ui/rooms.ts";
import { useSettings } from "../ui/settings.ts";
import { useUi } from "../ui/store.ts";
import {
  clientAtOpen,
  openReport,
  REPORT_INDEX,
  runSystemItem,
  systemItems,
} from "../ui/systemMenu.ts";
import { closeProfile } from "../ui/title.ts";
import { CampaignListView, DeleteCampaignView } from "./Campaigns.tsx";
import { DebugPanelView } from "./DebugPanel.tsx";
import { DetailsLayer } from "./Details.tsx";
import { GameOverView, gameOverData } from "./GameOver.tsx";
import { CELL_W, cellPos, toScreen } from "./geometry.ts";
import { ContextMenuView, contextMenuData } from "./Menus.tsx";
import { RoomNoticeView } from "./OnlineBanner.tsx";
import { PlayersActions, PlayersView, playersData } from "./OnlineMenu.tsx";
import { ProfileView } from "./Profile.tsx";
import { placeAboveBand, placeBeside } from "./placing.ts";
import { ReportBannerView } from "./ReportBanner.tsx";
import {
  CreditsView,
  MenuListView,
  ReportFormActions,
  ReportFormView,
  SettingsView,
  type SystemMenuFrame,
  SystemMenuView,
} from "./SystemMenu.tsx";
import { useSettledObjectives } from "./settledObjectives.ts";
import { useScene } from "./useScene.ts";

// ── The game menu ────────────────────────────────────────────────────────────

function ReportScreen({ frame }: { frame: SystemMenuFrame }) {
  const draft = useUi((s) => s.reportDraft);
  const [saved, setSaved] = useState<string | null>(null);
  return (
    <SystemMenuView
      {...frame}
      note={saved && `Saved ${saved}.`}
      actions={
        <ReportFormActions
          draft={draft}
          onSave={() => {
            const name = downloadReport(buildReport(draft.kind, draft.text.trim(), clientAtOpen()));
            useUi.getState().setReportDraft({ text: "" });
            setSaved(name);
          }}
        />
      }
    >
      <ReportFormView
        draft={draft}
        onDraft={(change) => {
          if (change.text !== undefined) setSaved(null);
          useUi.getState().setReportDraft(change);
        }}
      />
    </SystemMenuView>
  );
}

function PlayersScreen({ frame }: { frame: SystemMenuFrame }) {
  const rogues = useGame((s) => s.state.rogues);
  const room = useOnline((s) => s.room);
  const connection = useOnline((s) => s.connection);
  const name = useOnline((s) => s.name);
  const seats = useOnline((s) => s.seats);
  const chosen = useOnline((s) => s.chosen);
  const players = useOnline((s) => s.players);
  const me = useOnline((s) => s.me);
  const device = useUi((s) => s.device);
  const [copied, setCopied] = useState(false);
  // The room hears a new name when the field is left, or the screen is.
  useEffect(() => announceName, []);
  const data = playersData(rogues, { room, connection, name, seats, chosen, players, me });
  return (
    <SystemMenuView
      {...frame}
      actions={
        data.connection === "online" ? (
          <PlayersActions
            players={data}
            hint={keyHint("confirm", device)}
            onSpectate={() => holdSeats([])}
            onHoldAll={() => holdSeats(rogues.map((r) => r.id))}
          />
        ) : undefined
      }
    >
      <PlayersView
        players={data}
        copied={copied}
        onCopy={() => {
          void navigator.clipboard?.writeText(location.href).then(() => setCopied(true));
        }}
        onName={setName}
        onNameDone={announceName}
        onToggle={(id) =>
          holdSeats(seats.includes(id) ? seats.filter((s) => s !== id) : [...seats, id])
        }
      />
    </SystemMenuView>
  );
}

export function SystemMenu() {
  const view = useUi((s) => s.system);
  const device = useUi((s) => s.device);
  const index = useUi((s) => s.systemIndex);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const speed = useSettings((s) => s.gameSpeed);
  if (!view) return null;
  const focused = cursorVisible ? index : null;
  const setIndex = (i: number) => useUi.getState().setSystemIndex(i);
  const frame: SystemMenuFrame = {
    screen: view,
    hint: keyHint("systemMenu", device),
    reportFocused: view === "menu" && focused === REPORT_INDEX,
    onReport: openReport,
    onReportHover: () => {
      if (view === "menu") setIndex(REPORT_INDEX);
    },
    onClose: () => useUi.getState().setSystem(null),
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop; Esc closes the menu through the global keyboard handler
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the menu through the global keyboard handler
    <div
      className="r-system-layer"
      onClick={(e) => {
        if (e.target === e.currentTarget) useUi.getState().setSystem(null);
      }}
    >
      {view === "report" ? (
        <ReportScreen frame={frame} />
      ) : view === "players" ? (
        <PlayersScreen frame={frame} />
      ) : (
        <SystemMenuView {...frame}>
          {view === "settings" ? (
            <SettingsView
              speed={speed}
              focused={focused}
              onSpeed={(s) => useSettings.getState().setGameSpeed(s)}
            />
          ) : view === "credits" ? (
            <CreditsView />
          ) : (
            <MenuListView
              items={systemItems()}
              focused={focused}
              onRun={runSystemItem}
              onHover={setIndex}
            />
          )}
        </SystemMenuView>
      )}
    </div>
  );
}

// ── Over the game ────────────────────────────────────────────────────────────

export function GameOver() {
  const state = useGame((s) => s.state);
  // The objectives settled last are seen to be, then listed.
  const settling = useSettledObjectives((s) => s.playing);
  const over = gameOverData(state);
  if (!over || settling) return null;
  return (
    <div className="r-over">
      <GameOverView over={over} onLobby={finishScenario} />
    </div>
  );
}

export function DebugPanel() {
  const open = useUi((s) => s.debugOpen);
  const detailMode = useUi((s) => s.detailMode);
  const state = useGame((s) => s.state);
  const error = useGame((s) => s.error);
  const seed = useGame((s) => s.game.setup.seed);
  const commands = useGame((s) => s.game.commands.length);
  if (!open) return null;
  return (
    <DebugPanelView
      state={state}
      build={buildLabel()}
      error={error}
      seed={seed}
      commands={commands}
      detailMode={detailMode}
      onDebug={(change) => useGame.getState().debug(change)}
      onUndo={() => useGame.getState().undo()}
      onNewGame={(n) => useGame.getState().newGame(n)}
      onCopyLog={() =>
        navigator.clipboard
          ? navigator.clipboard.writeText(useGame.getState().exportLog())
          : Promise.reject(new Error("No clipboard"))
      }
      onLog={() => useUi.getState().toggleLeftPanel("log")}
      onDetailMode={() => useUi.getState().toggleDetailMode()}
      onClose={() => useUi.getState().toggleDebug()}
    />
  );
}

/**
 * Only when something is known to be wrong with the game's room: the
 * connection failed, the room's game doesn't replay on this build, or players
 * are on different builds. While nothing has failed there is nothing to show:
 * the room is assumed to be there.
 */
export function OnlineBanner() {
  const room = useOnline((s) => s.room);
  const offline = useOnline((s) => s.connection === "offline");
  const players = useOnline((s) => s.players);
  const divergence = useOnline((s) => s.divergence);
  const otherBuild = players.some((p) => p.build !== "" && p.build !== BUILD.commit);
  if (!room || !(offline || divergence || otherBuild)) return null;
  return <RoomNoticeView notice={{ offline, divergence, otherBuild }} onReconnect={reconnect} />;
}

/** In place of a scenario begun on an older version: the notice that says so, and the ways on. */
export function OutdatedGame() {
  const outdated = useOnline((s) => s.outdated);
  if (!outdated) return null;
  return (
    <div className="r-online-closed">
      <RoomNoticeView
        notice={{ outdated, offline: false, divergence: null, otherBuild: false }}
        onLeave={leaveGame}
        onRestart={endOutdated}
      />
    </div>
  );
}

/** Dev only: the bug report a game was loaded from, shown beside the rebuilt game. */
export function ReportBanner() {
  const report = useUi((s) => s.loadedReport);
  if (!report) return null;
  return (
    <ReportBannerView report={report} onDismiss={() => useUi.getState().setLoadedReport(null)} />
  );
}

/** A room's menu beside its room, or a card's above the band, in the map's free area. */
export function ContextMenu() {
  const scene = useScene();
  const camera = useUi((s) => s.camera);
  const viewport = useUi((s) => s.viewport);
  const menu = scene.ui.menu;
  if (!camera || !menu || menu.kind === "rogue") return null;
  const data = contextMenuData(scene);
  if (!data) return null;
  const area = freeArea(viewport);
  // Called with the menu's width once it is drawn; it is placed before it is seen.
  const place = (width: number) => {
    if (menu.kind === "card") return placeAboveBand(width, area);
    const p = cellPos(menu.cell);
    const { x: left, y: top } = toScreen(camera, viewport, p);
    const { x: right } = toScreen(camera, viewport, { x: p.x + CELL_W, y: p.y });
    return placeBeside({ left, right, top }, width, area);
  };
  return (
    <ContextMenuView
      menu={data}
      focused={scene.ui.cursorVisible ? scene.ui.menuIndex : null}
      place={place}
      onChoose={(option) => {
        useUi.getState().closeMenu();
        useGame.getState().choose(option);
      }}
      onHover={(on) => {
        const ui = useUi.getState();
        if (on) ui.setMenuIndex(on.index);
        ui.setOver(on?.option.id ?? null);
      }}
    />
  );
}

// ── The title screen, and the player's name ──────────────────────────────────

/** The player's name in the corner. The room hears a new one when the profile closes. */
export function ProfileCorner() {
  const name = useOnline((s) => s.name);
  const profile = useUi((s) => s.profile);
  useEffect(() => {
    if (!profile) announceName();
  }, [profile]);
  return (
    <ProfileView
      profile={{ name, open: profile !== null, asking: profile?.next != null }}
      onToggle={() => useUi.getState().setProfile(profile ? null : { next: null })}
      onName={setName}
      onDone={closeProfile}
    />
  );
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The list of campaigns to join, where the title screen's mark is. Holding one of the player's own down asks to delete it. */
export function Campaigns() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const name = useOnline((s) => s.name);
  const deleted = useUi((s) => s.deleted);
  // The list is empty while it loads, so each press of Refresh visibly does something.
  const refresh = useCallback(() => {
    setError(null);
    setRooms(null);
    const codes = rememberedCampaigns().map((c) => c.code);
    listRooms(codes).then(
      (found) => {
        // One that has been deleted is no longer remembered.
        for (const code of codes) if (!found.some((r) => r.code === code)) forgetCampaign(code);
        setRooms(found);
      },
      (e: unknown) => setError(errorText(e)),
    );
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loaded again once one has been deleted
  useEffect(refresh, [refresh, deleted]);
  const me = { who: deviceId(), name };
  const mine = rememberedCampaigns().map((c) => c.code);
  return (
    <CampaignListView
      list={{ rooms, mine, error, stamp: STAMP, now: Date.now(), me }}
      onOpen={openCampaign}
      onDelete={(room) => useUi.getState().setDeleting(room)}
      onRefresh={refresh}
    />
  );
}

/** Asks before deleting a campaign, over the title screen. */
export function DeletingCampaign() {
  const room = useUi((s) => s.deleting);
  const name = useOnline((s) => s.name);
  if (!room) return null;
  const close = () => useUi.getState().setDeleting(null);
  const remove = async () => {
    close();
    const failed = await deleteRoom(room.code).then(() => null, errorText);
    if (failed === null) forgetCampaign(room.code);
    useUi.setState((s) => ({ deleted: s.deleted + 1, titleNotice: failed }));
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop; Esc closes the dialog through the global keyboard handler
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the dialog through the global keyboard handler
    <div
      className="r-system-layer"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <DeleteCampaignView
        room={room}
        me={{ who: deviceId(), name }}
        onDelete={() => void remove()}
        onClose={close}
      />
    </div>
  );
}

// ── Details ──────────────────────────────────────────────────────────────────

/** The one details card on screen (`DetailsLayer`), put away when the map moves; `wide` when it has the whole window. */
export function Details({ wide = false }: { wide?: boolean }) {
  const scene = useScene();
  const map = useUi((s) => s.viewport);
  const viewport = wide ? { width: innerWidth, height: innerHeight } : map;
  return <DetailsLayer scene={scene} viewport={viewport} wide={wide} onMove={onCameraMove} />;
}
