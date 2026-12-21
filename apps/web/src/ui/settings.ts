/**
 * The player's own settings: kept on this device, like their name, and never
 * sent to a room, so each player has the game their own way.
 *
 * Animation speed is the one source every duration reads. Stylesheets read it
 * as `--r-ms`, one millisecond of animation at the player's speed, which
 * `.r-app` sets from `--r-speed` (`styles/base/app.css`); scripts read it
 * through `scaled`. Nothing that animates, and no timer that exists for show,
 * names a duration any other way (`settings.test.ts` checks).
 */
import { create } from "zustand";

/** The speeds the slider offers: half speed to three times, in quarters. */
export const SPEED = { min: 0.5, max: 3, step: 0.25, normal: 1 } as const;

const KEY = "rogues.settings";

export interface Settings {
  /** How fast everything animates: 1 is as designed, 2 twice as fast. */
  animationSpeed: number;
}

interface SettingsStore extends Settings {
  setAnimationSpeed(speed: number): void;
  /** Moves the animation speed by a number of the slider's steps. */
  stepAnimationSpeed(steps: number): void;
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
      typeof saved === "object" && saved !== null ? Reflect.get(saved, "animationSpeed") : null;
    return { animationSpeed: speed === null ? SPEED.normal : validSpeed(speed) };
  } catch {
    // No storage, or nothing readable in it: the settings as designed.
    return { animationSpeed: SPEED.normal };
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
  setAnimationSpeed(speed) {
    const animationSpeed = validSpeed(speed);
    set({ animationSpeed });
    save({ animationSpeed });
  },
  stepAnimationSpeed(steps) {
    get().setAnimationSpeed(get().animationSpeed + steps * SPEED.step);
  },
}));

/** A duration at the player's animation speed, in milliseconds: every animation and every timer that exists for show goes through this. */
export function scaled(ms: number): number {
  return ms / useSettings.getState().animationSpeed;
}

/** A speed as the player reads it: "1×", "1.25×". */
export function speedLabel(speed: number): string {
  return `${speed}×`;
}
