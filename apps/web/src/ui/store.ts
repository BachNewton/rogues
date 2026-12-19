/** UI-only state: camera, menus, cursor, panels and the input device in use. Never part of the game. */
import type { CellId, Uid } from "@rogues/engine";
import { create } from "zustand";
import type { Bounds, Camera } from "../view/geometry.ts";

export type Device = "mouse" | "touch" | "keyboard" | "gamepad";
export type Menu = { kind: "cell"; cell: CellId } | { kind: "card"; uid: Uid } | null;
export type Cursor = { zone: "map"; cell: CellId } | { zone: "hand"; index: number };

export interface UiStore {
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
  skin: string;
  setCamera(camera: Camera): void;
  setViewport(viewport: Bounds): void;
  openMenu(menu: Menu): void;
  closeMenu(): void;
  setMenuIndex(index: number): void;
  setCursor(cursor: Cursor, visible?: boolean): void;
  setDevice(device: Device): void;
  toggleDebug(): void;
  toggleLog(): void;
  setSkin(skin: string): void;
}

const SKIN_KEY = "rogues.skin";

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
  skin: localStorage.getItem(SKIN_KEY) ?? "null",
  setCamera: (camera) => set({ camera }),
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
  setSkin: (skin) => {
    localStorage.setItem(SKIN_KEY, skin);
    set({ skin });
  },
}));
