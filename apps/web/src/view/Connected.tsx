/**
 * The views around the game, drawn from the stores: the game menu and its
 * screens, the game-over dialog, the debug panel, the room's and a report's
 * notices, a room's or card's menu, and the title screen's team picker and list
 * of games. Each view is pure, in its own file, so it can be shown alone; these
 * thin wrappers read the stores and answer through them.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { BUILD, buildLabel, STAMP } from "../build.ts";
import { useGame } from "../game/store.ts";
import { keyHint } from "../input/keys.ts";
import { deleteRoom, listRooms } from "../net/api.ts";
import { announceName, holdSeats, reconnect, setName, useOnline } from "../net/online.ts";
import { buildReport, downloadReport } from "../report/report.ts";
import { onCameraMove } from "../ui/camera.ts";
import { freeArea } from "../ui/freeArea.ts";
import { joinGame, leaveGame } from "../ui/rooms.ts";
import { useSettings } from "../ui/settings.ts";
import { useUi } from "../ui/store.ts";
import {
  clientAtOpen,
  openReport,
  REPORT_INDEX,
  runSystemItem,
  systemItems,
} from "../ui/systemMenu.ts";
import { startTeam, teamChoices, toggleTeamRogue } from "../ui/team.ts";
import { DebugPanelView } from "./DebugPanel.tsx";
import { DetailsLayer } from "./Details.tsx";
import { GameOverView, gameOverData } from "./GameOver.tsx";
import { type Area, CELL_W, cellPos, toScreen } from "./geometry.ts";
import { ContextMenuView, contextMenuData } from "./Menus.tsx";
import { RoomNoticeView } from "./OnlineBanner.tsx";
import {
  DeleteGameView,
  JoinListActions,
  JoinListView,
  joinListNote,
  PlayersActions,
  PlayersView,
  playersData,
} from "./OnlineMenu.tsx";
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
import { TeamPickerView, teamChoice } from "./TeamPicker.tsx";
import { JoinPanelView } from "./TitleScreen.tsx";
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
  const over = gameOverData(state);
  if (!over) return null;
  return (
    <div className="r-over">
      <GameOverView over={over} onLeave={leaveGame} />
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

/** In place of an out-of-date game, opened by its address: the notice that says so, and the way back. */
export function OutdatedGame() {
  const room = useOnline((s) => s.room) ?? "";
  return (
    <div className="r-online-closed">
      <RoomNoticeView
        notice={{ outdated: room, offline: false, divergence: null, otherBuild: false }}
        onLeave={leaveGame}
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

/** A menu's width, as `.r-menu` sets it in the stylesheets. */
const MENU_W = 424;
/** A card's menu: the card large, the gap, and the menu beside it, as `.r-card-menu` sets them. */
const CARD_MENU_W = 190 + 16 + MENU_W;
/** The least height a room's menu is given before it gives up keeping clear of the band. */
const MENU_MIN_H = 220;

/**
 * A room's menu: beside the room, on whichever side the map's free area has
 * room, and inside that area, so it covers neither the "now" box nor the
 * band. A menu taller than the room left for it scrolls.
 */
function place(room: { left: number; right: number; top: number }, free: Area) {
  const right = free.x + free.width;
  const bottom = free.y + free.height;
  const beside = room.right + 12 + MENU_W <= right - 8 ? room.right + 12 : room.left - 12 - MENU_W;
  const top = Math.max(free.y + 8, Math.min(room.top - 10, bottom - MENU_MIN_H));
  return {
    left: Math.max(free.x + 8, Math.min(beside, right - MENU_W - 8)),
    top,
    maxHeight: Math.max(MENU_MIN_H, bottom - top - 8),
  };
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
  const free = freeArea(viewport);
  let style: React.CSSProperties;
  if (menu.kind === "cell") {
    const p = cellPos(menu.cell);
    const corner = toScreen(camera, viewport, p);
    style = place(
      {
        left: corner.x,
        right: toScreen(camera, viewport, { x: p.x + CELL_W, y: p.y }).x,
        top: corner.y,
      },
      free,
    );
  } else {
    // Above the band, in the middle of the map's free area.
    style = {
      left: Math.max(8, free.x + free.width / 2 - CARD_MENU_W / 2),
      maxHeight: Math.max(MENU_MIN_H, free.height - 16),
    };
  }
  return (
    <ContextMenuView
      menu={data}
      focused={scene.ui.cursorVisible ? scene.ui.menuIndex : null}
      style={style}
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

// ── The title screen's panels ────────────────────────────────────────────────

export function TeamPicker() {
  const team = useUi((s) => s.team);
  const index = useUi((s) => s.titleIndex);
  const notice = useUi((s) => s.titleNotice);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const rogues = useMemo(() => teamChoices().map(teamChoice), []);
  return (
    <TeamPickerView
      rogues={rogues}
      team={team}
      focused={cursorVisible ? index : null}
      notice={notice}
      onToggle={toggleTeamRogue}
      onStart={startTeam}
      onBack={() => useUi.getState().setTitle("menu")}
      onHover={(i) => useUi.getState().setTitleIndex(i)}
    />
  );
}

/**
 * The list of games, in its panel under the title: the unfinished ones, those
 * someone is in first, then those played recently. Deleting one asks first, in
 * a dialog over it.
 */
export function JoinGames() {
  const [rooms, setRooms] = useState<Awaited<ReturnType<typeof listRooms>> | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const deleting = useUi((s) => s.deleting);
  // Refresh empties the list while it loads, so each press visibly does something.
  const refresh = useCallback(() => {
    setError(null);
    setRooms(null);
    listRooms().then(
      (list) => {
        setRooms(list);
        setUpdated(Date.now());
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);
  useEffect(refresh, [refresh]);
  const closeDelete = () => useUi.getState().setDeleting(null);
  // The list is empty until the game is gone, then loads again, under why it isn't gone if it failed.
  const remove = async (code: string) => {
    closeDelete();
    setError(null);
    setRooms(null);
    const failed = await deleteRoom(code).then(
      () => null,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
    refresh();
    setError(failed);
  };
  const list = { rooms, updated, error, stamp: STAMP, now: Date.now() };
  return (
    <>
      <JoinPanelView
        note={joinListNote(list)}
        actions={<JoinListActions onRefresh={refresh} />}
        onBack={() => useUi.getState().setTitle("menu")}
      >
        <JoinListView
          list={list}
          onJoin={joinGame}
          onDelete={(room) => useUi.getState().setDeleting(room)}
        />
      </JoinPanelView>
      {deleting && (
        // biome-ignore lint/a11y/noStaticElementInteractions: the backdrop; Esc closes the dialog through the global keyboard handler
        // biome-ignore lint/a11y/useKeyWithClickEvents: Esc closes the dialog through the global keyboard handler
        <div
          className="r-system-layer"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDelete();
          }}
        >
          <DeleteGameView
            room={deleting}
            onDelete={() => void remove(deleting.code)}
            onClose={closeDelete}
          />
        </div>
      )}
    </>
  );
}

// ── Details ──────────────────────────────────────────────────────────────────

/** The one details card on screen (`DetailsLayer`), put away when the map moves. */
export function Details() {
  const scene = useScene();
  const viewport = useUi((s) => s.viewport);
  // The game menu isn't in a scene: drawn again as it opens, closes and its cursor moves.
  useUi((s) => s.system);
  useUi((s) => s.systemIndex);
  return <DetailsLayer scene={scene} viewport={viewport} onMove={onCameraMove} />;
}
