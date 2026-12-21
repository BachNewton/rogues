/** UI-only state: the camera at rest, menus, cursor, panels and the input device in use. Never part of the game. */
import type { CellId, RogueId, Uid } from "@rogues/engine";
import { create } from "zustand";
import type { BuildComparison } from "../report/format.ts";
import { DEFAULT_SKIN } from "../skins/index.ts";
import type { Bounds, Camera } from "../view/geometry.ts";

export type Device = "mouse" | "touch" | "keyboard" | "gamepad";
export type Menu =
  | { kind: "cell"; cell: CellId }
  | { kind: "card"; uid: Uid }
  | { kind: "rogue"; rogue: RogueId }
  | null;
/**
 * Where the keyboard and gamepad cursor is: a map cell, a card in hand, a card
 * on the table, or the rogue's own ability on the table (`sheet`, when it can
 * be used).
 */
export type Cursor =
  | { zone: "map"; cell: CellId }
  | { zone: "hand"; index: number }
  | { zone: "table"; index: number }
  | { zone: "sheet" };
/** Where a dragged card can be dropped: on the table (an item), or on the map or panel (anything else). */
export type DropZone = "table" | "play";
/** The game menu (Esc): its list of items, or a screen inside it. */
export type SystemView = "menu" | "report" | "credits" | "players" | null;
/** The title screen: its two choices, choosing the rogues for a new game, or the list of games to join. */
export type TitleView = "menu" | "team" | "join";

/**
 * The rogue on screen just changed from one rogue to another, and the screen
 * is showing the player that it did. `ui/handOver.ts` decides it;
 * `view/HandOver.tsx` presents it, and ends it.
 */
export interface HandOver {
  from: RogueId;
  to: RogueId;
  /** Why `to` is on screen: their turn began, a window, test or choice asks them, or the player brought them up. */
  why: "turn" | "asked" | "shown";
  /** Counts hand-overs, so each one's presentation starts afresh. */
  n: number;
}
export type ReportKind = "bug" | "feedback";

/** A bug report loaded for replay (dev only), shown in a banner beside the rebuilt game. */
export interface LoadedReport {
  /** The file name in `reports/`. */
  file: string;
  kind: ReportKind;
  text: string;
  filedAt: string;
  /** The report's build against this one; null if the report didn't load. */
  build: BuildComparison | null;
  /** Set when a command in the report was refused, so the game stopped short. */
  divergence: string | null;
  /** How the player was playing: seed, device, screen size and skin. */
  context: string;
  /** Set when the report couldn't be loaded at all. */
  failed?: string;
}

export interface UiStore {
  /**
   * The map's camera as it last came to rest; null until the map is first
   * shown. Only the camera controller (`ui/camera.ts`) sets it: everything
   * that moves the map goes through there.
   */
  camera: Camera | null;
  viewport: Bounds;
  menu: Menu;
  /** Highlighted row in the open menu or prompt, for keyboard and gamepad. */
  menuIndex: number;
  cursor: Cursor;
  /** Whether the cursor ring is shown (keyboard and gamepad only). */
  cursorVisible: boolean;
  device: Device;
  debugOpen: boolean;
  logOpen: boolean;
  /**
   * A rogue the player asked to see, of those they hold: `[` and `]`, Switch in
   * their menu, or the panel's "can respond". Cleared when the prompt changes.
   */
  viewRogue: RogueId | null;
  /** The rogue on screen, as last decided (`ui/handOver.ts`); null before the first game. */
  shownRogue: RogueId | null;
  handOver: HandOver | null;
  /** A card that just refused to be played, with the reason it showed. */
  refusal: { uid: Uid; text: string; at: number } | null;
  /** The card being dragged, and where it can go; `over` while it's over a place it can go. */
  dragging: { uid: Uid; zone: DropZone; over: boolean } | null;
  skin: string;
  /** Show each card state's detail line instead of its plain one (debug menu; not saved). */
  detailMode: boolean;
  system: SystemView;
  /** Highlighted item in the game menu, for keyboard and gamepad. */
  systemIndex: number;
  title: TitleView;
  /** Highlighted choice on the title screen, for keyboard and gamepad. */
  titleIndex: number;
  /** A line shown on the title screen, such as why a game couldn't be made. */
  titleNotice: string | null;
  /** The rogues chosen for a new game, in the order they were chosen: their seat order. */
  team: RogueId[];
  /** The rogue the cursor goes back up to from Start, when choosing the team. */
  teamTile: number;
  /** A line shown in the game menu, such as why a report didn't load. */
  systemNotice: string | null;
  /** The report being written; kept when the menu closes so nothing typed is lost. */
  reportDraft: { kind: ReportKind; text: string };
  loadedReport: LoadedReport | null;
  setViewport(viewport: Bounds): void;
  openMenu(menu: Menu): void;
  closeMenu(): void;
  setMenuIndex(index: number): void;
  setCursor(cursor: Cursor, visible?: boolean): void;
  setDevice(device: Device): void;
  toggleDebug(): void;
  toggleLog(): void;
  setViewRogue(rogue: RogueId | null): void;
  refuse(uid: Uid, text: string): void;
  setDragging(dragging: UiStore["dragging"]): void;
  setSkin(skin: string): void;
  toggleDetailMode(): void;
  setSystem(view: SystemView): void;
  setSystemIndex(index: number): void;
  setSystemNotice(notice: string | null): void;
  setTitle(view: TitleView): void;
  setTitleIndex(index: number): void;
  setTitleNotice(notice: string | null): void;
  setTeam(team: RogueId[]): void;
  setTeamTile(index: number): void;
  /** Ends the hand-over numbered `n`, once it has been presented; a later one is left alone. */
  endHandOver(n: number): void;
  setReportDraft(draft: Partial<{ kind: ReportKind; text: string }>): void;
  setLoadedReport(report: LoadedReport | null): void;
}

export const useUi = create<UiStore>((set) => ({
  camera: null,
  viewport: { width: 0, height: 0 },
  menu: null,
  menuIndex: 0,
  cursor: { zone: "map", cell: "B1" },
  cursorVisible: false,
  device: "mouse",
  debugOpen: false,
  logOpen: false,
  viewRogue: null,
  shownRogue: null,
  handOver: null,
  refusal: null,
  dragging: null,
  skin: DEFAULT_SKIN,
  detailMode: false,
  system: null,
  systemIndex: 0,
  systemNotice: null,
  title: "menu",
  titleIndex: 0,
  titleNotice: null,
  team: [],
  teamTile: 0,
  reportDraft: { kind: "bug", text: "" },
  loadedReport: null,
  setViewport: (viewport) => set({ viewport }),
  openMenu: (menu) => set({ menu, menuIndex: 0 }),
  closeMenu: () => set({ menu: null, menuIndex: 0 }),
  setMenuIndex: (menuIndex) => set({ menuIndex }),
  setCursor: (cursor, visible = true) => set({ cursor, cursorVisible: visible }),
  setDevice: (device) =>
    set((s) =>
      s.device === device
        ? s
        : { device, cursorVisible: device === "keyboard" || device === "gamepad" },
    ),
  toggleDebug: () => set((s) => ({ debugOpen: !s.debugOpen })),
  toggleLog: () => set((s) => ({ logOpen: !s.logOpen })),
  setViewRogue: (viewRogue) => set({ viewRogue, menuIndex: 0 }),
  refuse: (uid, text) => set({ refusal: { uid, text, at: Date.now() } }),
  setDragging: (dragging) => set({ dragging }),
  // Not saved: every page load starts in the default skin.
  setSkin: (skin) => set({ skin }),
  toggleDetailMode: () => set((s) => ({ detailMode: !s.detailMode })),
  setSystem: (system) => set({ system, systemIndex: 0, systemNotice: null }),
  setSystemIndex: (systemIndex) => set({ systemIndex }),
  setSystemNotice: (systemNotice) => set({ systemNotice }),
  setTitle: (title) => set({ title, titleIndex: 0, titleNotice: null }),
  setTitleIndex: (titleIndex) => set({ titleIndex }),
  setTitleNotice: (titleNotice) => set({ titleNotice }),
  setTeam: (team) => set({ team }),
  setTeamTile: (teamTile) => set({ teamTile }),
  endHandOver: (n) => set((s) => (s.handOver?.n === n ? { handOver: null } : s)),
  setReportDraft: (draft) => set((s) => ({ reportDraft: { ...s.reportDraft, ...draft } })),
  setLoadedReport: (loadedReport) => set({ loadedReport }),
}));
