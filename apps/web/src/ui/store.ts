/** UI-only state: the camera at rest, menus, cursor, panels and the input device in use. Never part of the game. */
import type { CellId, RogueId, Uid } from "@rogues/engine";
import type { Attention, RoomSummary } from "@rogues/server/protocol";
import { create } from "zustand";
import type { BuildComparison } from "../report/format.ts";
import type { Bounds, Camera } from "../view/geometry.ts";
import type { Taken } from "./acting.ts";
import type { BasicAction } from "./basicActions.ts";
import { offersSettings } from "./settings.ts";

export type Device = "mouse" | "touch" | "keyboard" | "gamepad";
/** The menu open: a rogue's, under their frame in the round strip. */
export type Menu = { kind: "rogue"; rogue: RogueId } | null;
/** What opens down the left side of the map, one at a time. */
export type LeftPanelName = "log" | "objectives";
/** A rogue's pile of cards, at either end of the band. */
export type PileName = "discard" | "deck";
/**
 * Where the keyboard and gamepad cursor is: a map cell, or something in the
 * band along the bottom: a card in hand, a card in play (`table`), the rogue's
 * own ability among their cards in play (`sheet`, when it can be used), a
 * basic action, a pile, or the deck's Look tab.
 */
export type Cursor =
  | { zone: "map"; cell: CellId }
  | { zone: "hand"; index: number }
  | { zone: "table"; index: number }
  | { zone: "sheet" }
  | { zone: "action"; action: BasicAction }
  | { zone: "pile"; pile: PileName }
  | { zone: "look" };
/** The game menu (Esc): its list of items, or a screen inside it. */
export type SystemView = "menu" | "settings" | "report" | "credits" | "players" | null;
/** The title screen: its choices alone, or with what one of them opens beside them: the campaigns to join, the settings or the credits. */
export type TitleView = "menu" | "join" | "settings" | "credits";
/** What the title screen can offer to do. */
export type TitleItemId = "new" | "join" | "settings" | "credits";
/** Its choices, in order. */
/** What it offers now, in order. */
export function titleItems(): TitleItemId[] {
  return offersSettings() ? ["new", "join", "settings", "credits"] : ["new", "join", "credits"];
}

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
  /** How the player was playing: seed, device and screen size. */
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
  /** The panel open down the left side; null: none. */
  leftPanel: LeftPanelName | null;
  /** The pile whose cards are listed in the viewer, of the rogue on screen; null: none. */
  pileOpen: PileName | null;
  /**
   * A rogue the player asked to see, of those they hold: `[` and `]`, Switch in
   * their menu, or the panel's "can respond". Cleared when the prompt changes.
   */
  viewRogue: RogueId | null;
  /** The rogue on screen, as last decided (`ui/handOver.ts`); null before the first game. */
  shownRogue: RogueId | null;
  handOver: HandOver | null;
  /**
   * The cards of an opening hand marked to be replaced. They are only marks
   * until Replace sends them: the game hears of none of it before then.
   */
  marked: Uid[];
  /** A card that just refused to be played, with the reason it showed. */
  refusal: { uid: Uid; text: string; at: number } | null;
  /** What the player has picked up to act with, on the pointer or held up; null: nothing. */
  taken: Taken | null;
  /** End turn was pressed with actions still to take, and is asking to be pressed again. */
  ending: boolean;
  /**
   * What the pointer rests on: a card, a room, an enemy, the rogue's ability
   * or a pile. The "now" box shows what clicking it would roll
   * (`ui/weighing.ts`), and the other players see it too (`net/attention.ts`).
   */
  hover: Attention["target"] | null;
  /**
   * The option the pointer is on, where it is on the option itself: a room's
   * own action, an answer's button, End turn. Its id; null for none.
   */
  over: string | null;
  /**
   * What the player last pointed at something with: the pointer, or the
   * keyboard's or gamepad's cursor. Null from when a roll's result comes in
   * until they point again, so a pointer left where it was doesn't cover it.
   */
  pointing: "pointer" | "cursor" | null;
  /** Show each card state's detail line instead of its plain one (debug menu; not saved). */
  detailMode: boolean;
  system: SystemView;
  /** Highlighted item in the game menu, for keyboard and gamepad. */
  systemIndex: number;
  title: TitleView;
  /** Highlighted choice on the title screen, for keyboard and gamepad. */
  titleIndex: number;
  /** A line shown on the title screen, such as why a campaign couldn't be made. */
  titleNotice: string | null;
  /** The campaign in the list the player is being asked to confirm deleting; null: none. */
  deleting: RoomSummary | null;
  /** Counts the campaigns deleted here, so the list is loaded again after each. */
  deleted: number;
  /**
   * The player's profile, open from their name in the corner; null: closed.
   * `next` is the title's choice it stands in the way of: a player says who
   * they are before they start or join anything.
   */
  profile: { next: TitleItemId | null } | null;
  /** In the lobby or on Players and seats, the rogue the player has picked up with a click, and not yet put down. */
  lifted: RogueId | null;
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
  /** Opens a panel down the left side, in place of the one open there, or closes it if it's that one. */
  toggleLeftPanel(panel: LeftPanelName): void;
  /** Opens a pile's viewer, or closes it if it's the one open; null closes whichever is. */
  togglePile(pile: PileName | null): void;
  setViewRogue(rogue: RogueId | null): void;
  /** Marks a card of an opening hand to be replaced, or takes its mark off. */
  toggleMark(uid: Uid): void;
  clearMarks(): void;
  refuse(uid: Uid, text: string): void;
  /** Picks something up, changes what it is over, or puts it down (null). `by` is what the player did it with. */
  setTaken(taken: Taken | null, by?: "pointer" | "cursor"): void;
  setEnding(ending: boolean): void;
  /** The pointer came onto something (`hover`), or left it: leaving clears it only if it's still what's hovered. */
  setHover(hover: Attention["target"] | null): void;
  leaveHover(hover: Attention["target"]): void;
  /** The pointer came onto an option itself, or left it (null). */
  setOver(option: string | null): void;
  toggleDetailMode(): void;
  setSystem(view: SystemView): void;
  setSystemIndex(index: number): void;
  setSystemNotice(notice: string | null): void;
  setTitle(view: TitleView): void;
  setTitleIndex(index: number): void;
  setTitleNotice(notice: string | null): void;
  setDeleting(room: RoomSummary | null): void;
  setProfile(profile: UiStore["profile"]): void;
  setLifted(rogue: RogueId | null): void;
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
  leftPanel: null,
  pileOpen: null,
  viewRogue: null,
  shownRogue: null,
  handOver: null,
  marked: [],
  refusal: null,
  taken: null,
  ending: false,
  hover: null,
  over: null,
  pointing: null,
  detailMode: false,
  system: null,
  systemIndex: 0,
  systemNotice: null,
  title: "menu",
  titleIndex: 0,
  titleNotice: null,
  deleting: null,
  deleted: 0,
  profile: null,
  lifted: null,
  reportDraft: { kind: "bug", text: "" },
  loadedReport: null,
  setViewport: (viewport) => set({ viewport }),
  openMenu: (menu) => set({ menu, menuIndex: 0, over: null }),
  closeMenu: () => set({ menu: null, menuIndex: 0, over: null }),
  setMenuIndex: (menuIndex) => set({ menuIndex, pointing: "cursor" }),
  setCursor: (cursor, visible = true) =>
    set({ cursor, cursorVisible: visible, pointing: "cursor" }),
  setDevice: (device) =>
    set((s) =>
      s.device === device
        ? s
        : { device, cursorVisible: device === "keyboard" || device === "gamepad" },
    ),
  toggleDebug: () => set((s) => ({ debugOpen: !s.debugOpen })),
  toggleLeftPanel: (panel) => set((s) => ({ leftPanel: s.leftPanel === panel ? null : panel })),
  togglePile: (pile) =>
    set((s) => ({ pileOpen: pile === null || s.pileOpen === pile ? null : pile })),
  setViewRogue: (viewRogue) => set({ viewRogue, menuIndex: 0 }),
  toggleMark: (uid) =>
    set((s) => ({
      marked: s.marked.includes(uid) ? s.marked.filter((u) => u !== uid) : [...s.marked, uid],
    })),
  clearMarks: () => set((s) => (s.marked.length === 0 ? s : { marked: [] })),
  refuse: (uid, text) => set({ refusal: { uid, text, at: Date.now() } }),
  setTaken: (taken, by = "pointer") =>
    set(taken ? { taken, ending: false, pointing: by } : { taken }),
  setEnding: (ending) => set({ ending }),
  setHover: (hover) => set(hover ? { hover, pointing: "pointer" } : { hover }),
  leaveHover: (hover) =>
    set((s) => (JSON.stringify(s.hover) === JSON.stringify(hover) ? { hover: null } : s)),
  setOver: (over) => set(over === null ? { over } : { over, pointing: "pointer" }),
  toggleDetailMode: () => set((s) => ({ detailMode: !s.detailMode })),
  setSystem: (system) => set({ system, systemIndex: 0, systemNotice: null }),
  setSystemIndex: (systemIndex) => set({ systemIndex }),
  setSystemNotice: (systemNotice) => set({ systemNotice }),
  setTitle: (title) => set({ title, titleNotice: null, deleting: null, systemIndex: 0 }),
  setTitleIndex: (titleIndex) => set({ titleIndex }),
  setTitleNotice: (titleNotice) => set({ titleNotice }),
  setDeleting: (deleting) => set({ deleting }),
  setProfile: (profile) => set({ profile }),
  setLifted: (lifted) => set({ lifted }),
  endHandOver: (n) => set((s) => (s.handOver?.n === n ? { handOver: null } : s)),
  setReportDraft: (draft) => set((s) => ({ reportDraft: { ...s.reportDraft, ...draft } })),
  setLoadedReport: (loadedReport) => set({ loadedReport }),
}));
