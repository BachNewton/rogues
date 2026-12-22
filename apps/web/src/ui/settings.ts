/**
 * The player's own settings: kept on this device, like their name, and never
 * sent to a room, so each player has the game their own way.
 *
 * Game speed is one setting for how fast the game goes: how fast everything
 * animates, and how long a step that passes on a timer stays on screen. It is
 * the one source every duration reads. Stylesheets read it as `--r-ms`, one
 * millisecond at the player's speed, which `.r-app` sets from `--r-speed`
 * (`styles/base/app.css`); scripts read it through `scaled`. Nothing that
 * animates, and no timer that exists for show, names a duration any other way
 * (`settings.test.ts` checks). A step that waits for the player still waits.
 */
import { create } from "zustand";

/** The speeds the slider offers: half speed to three times, in quarters. */
export const SPEED = { min: 0.5, max: 3, step: 0.25, normal: 1 } as const;

/** The settings a player can change, in the order the Settings screen lists them. */
export const SETTINGS = ["gameSpeed"] as const;

const KEY = "rogues.settings";

export interface Settings {
  /** How fast the game goes, animation and timed steps together: 1 is as designed, 2 twice as fast. */
  gameSpeed: number;
}

interface SettingsStore extends Settings {
  setGameSpeed(speed: number): void;
  /** Moves the game speed by a number of the slider's steps. */
  stepGameSpeed(steps: number): void;
}

/** A speed the slider can show: within its range, on one of its steps. */
export function validSpeed(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return SPEED.normal;
  const stepped = Math.round(value / SPEED.step) * SPEED.step;
  return Math.min(SPEED.max, Math.max(SPEED.min, stepped));
}

function load(): Settings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    const speed =
      typeof saved === "object" && saved !== null ? Reflect.get(saved, "gameSpeed") : null;
    return { gameSpeed: speed === null ? SPEED.normal : validSpeed(speed) };
  } catch {
    // No storage, or nothing readable in it: the settings as designed.
    return { gameSpeed: SPEED.normal };
  }
}

function save(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Not kept: the setting still holds until the page is closed.
  }
}

export const useSettings = create<SettingsStore>((set, get) => ({
  ...load(),
  setGameSpeed(speed) {
    const gameSpeed = validSpeed(speed);
    set({ gameSpeed });
    save({ gameSpeed });
  },
  stepGameSpeed(steps) {
    get().setGameSpeed(get().gameSpeed + steps * SPEED.step);
  },
}));

/** A duration at the player's game speed, in milliseconds: every animation, every timed step and every timer that exists for show goes through this. */
export function scaled(ms: number): number {
  return ms / useSettings.getState().gameSpeed;
}

/** A speed as the player reads it: "1×", "1.25×". */
export function speedLabel(speed: number): string {
  return `${speed}×`;
}
