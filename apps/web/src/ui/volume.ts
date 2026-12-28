/**
 * How loud the game's sounds are for this player: kept on this device, and
 * never sent to a room. `ui/sound.ts` plays at it.
 */
import { create } from "zustand";

/** The volumes the slider offers, in tenths, and the one the game starts at. */
export const VOLUME = { min: 0, max: 1, step: 0.1, normal: 0.7 } as const;

const KEY = "rogues.sound";

export interface Volume {
  /** From 0 to 1; kept while the sounds are muted. */
  volume: number;
  muted: boolean;
}

interface VolumeStore extends Volume {
  /** Sets the volume, and unmutes: a player who moves the slider wants to hear it. */
  setVolume(volume: number): void;
  /** Moves the volume by a number of the slider's steps. */
  stepVolume(steps: number): void;
  toggleMuted(): void;
}

/** A volume the slider can show: within its range, on one of its steps. */
export function validVolume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return VOLUME.normal;
  const tenths = Math.round(value / VOLUME.step);
  return Math.min(VOLUME.max, Math.max(VOLUME.min, tenths / 10));
}

function load(): Volume {
  let saved: Partial<Record<keyof Volume, unknown>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    // No storage, or nothing readable in it: the volume the game starts at.
  }
  return { volume: validVolume(saved.volume), muted: saved.muted === true };
}

export const useVolume = create<VolumeStore>((set, get) => {
  const change = (changed: Partial<Volume>) => {
    set(changed);
    const { volume, muted } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ volume, muted }));
    } catch {
      // Not kept: it still holds until the page is closed.
    }
  };
  return {
    ...load(),
    setVolume: (volume) => change({ volume: validVolume(volume), muted: false }),
    stepVolume: (steps) => get().setVolume(get().volume + steps * VOLUME.step),
    toggleMuted: () => change({ muted: !get().muted }),
  };
});

/** The volume as the player reads it: "70%", or "Muted". */
export function volumeLabel({ volume, muted }: Volume): string {
  return muted ? "Muted" : `${Math.round(volume * 100)}%`;
}
