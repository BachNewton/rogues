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
export const SETTINGS = ["gameSpeed", "sound"] as const;

/** The volumes the slider offers, in tenths, and the one the game starts at. */
export const VOLUME = { min: 0, max: 1, step: 0.1, normal: 0.7 } as const;

const KEY = "rogues.settings";

export interface Settings {
  /** How fast the game goes, animation and timed steps together: 1 is as designed, 2 twice as fast. */
  gameSpeed: number;
  /** How loud the game's sounds are, from 0 to 1; kept while they are muted. */
  volume: number;
  muted: boolean;
}

interface SettingsStore extends Settings {
  setGameSpeed(speed: number): void;
  /** Moves the game speed by a number of the slider's steps. */
  stepGameSpeed(steps: number): void;
  /** Sets the volume, and unmutes: a player who moves the slider wants to hear it. */
  setVolume(volume: number): void;
  /** Moves the volume by a number of the slider's steps. */
  stepVolume(steps: number): void;
  toggleMuted(): void;
}

/** A speed the slider can show: within its range, on one of its steps. */
export function validSpeed(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return SPEED.normal;
  const stepped = Math.round(value / SPEED.step) * SPEED.step;
  return Math.min(SPEED.max, Math.max(SPEED.min, stepped));
}

/** A volume the slider can show: within its range, on one of its steps. */
export function validVolume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return VOLUME.normal;
  const tenths = Math.round(value / VOLUME.step);
  return Math.min(VOLUME.max, Math.max(VOLUME.min, tenths / 10));
}

function load(): Settings {
  let saved: Partial<Record<keyof Settings, unknown>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    // No storage, or nothing readable in it: the settings as designed.
  }
  return {
    gameSpeed: validSpeed(saved.gameSpeed),
    volume: validVolume(saved.volume),
    muted: saved.muted === true,
  };
}

export const useSettings = create<SettingsStore>((set, get) => {
  const change = (changed: Partial<Settings>) => {
    set(changed);
    const { gameSpeed, volume, muted } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ gameSpeed, volume, muted }));
    } catch {
      // Not kept: the setting still holds until the page is closed.
    }
  };
  return {
    ...load(),
    setGameSpeed: (speed) => change({ gameSpeed: validSpeed(speed) }),
    stepGameSpeed: (steps) => get().setGameSpeed(get().gameSpeed + steps * SPEED.step),
    setVolume: (volume) => change({ volume: validVolume(volume), muted: false }),
    stepVolume: (steps) => get().setVolume(get().volume + steps * VOLUME.step),
    toggleMuted: () => change({ muted: !get().muted }),
  };
});

/** A duration at the player's game speed, in milliseconds: every animation, every timed step and every timer that exists for show goes through this. */
export function scaled(ms: number): number {
  return ms / useSettings.getState().gameSpeed;
}

/** A speed as the player reads it: "1×", "1.25×". */
export function speedLabel(speed: number): string {
  return `${speed}×`;
}

/** The volume as the player reads it: "70%", or "Muted". */
export function volumeLabel({ volume, muted }: Pick<Settings, "volume" | "muted">): string {
  return muted ? "Muted" : `${Math.round(volume * 100)}%`;
}
