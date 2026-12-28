import { afterEach, describe, expect, it } from "vitest";
import { useVolume, VOLUME, validVolume, volumeLabel } from "./volume.ts";

describe("the volume", () => {
  afterEach(() => useVolume.getState().setVolume(VOLUME.normal));

  it("is on as the game starts, and reads as the player would say it", () => {
    expect(useVolume.getState()).toMatchObject({ volume: 0.7, muted: false });
    expect(volumeLabel({ volume: 0.7, muted: false })).toBe("70%");
    expect(volumeLabel({ volume: 0.7, muted: true })).toBe("Muted");
  });

  it("keeps to the slider's range and steps, whatever it's given", () => {
    expect(validVolume(-1)).toBe(0);
    expect(validVolume(4)).toBe(1);
    expect(validVolume(0.34)).toBe(0.3);
    expect(validVolume("loud")).toBe(0.7);
  });

  it("is kept while muted, and heard again once it is changed", () => {
    const { toggleMuted, stepVolume } = useVolume.getState();
    toggleMuted();
    expect(useVolume.getState()).toMatchObject({ volume: 0.7, muted: true });
    stepVolume(1);
    expect(useVolume.getState()).toMatchObject({ volume: 0.8, muted: false });
  });
});
