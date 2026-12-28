// @vitest-environment happy-dom
/** The player of sounds, over a stand-in for the browser's audio. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSettings, VOLUME } from "./settings.ts";

const played: { rate: number }[] = [];
let master: { gain: { value: number } } | null = null;

class FakeAudio {
  state = "suspended";
  destination = {};
  createGain() {
    const node = { gain: { value: 1 }, connect: (to: unknown) => to };
    master ??= node;
    return node;
  }
  createBufferSource() {
    const node = {
      buffer: null,
      playbackRate: { value: 1 },
      connect: (to: unknown) => to,
      start: () => played.push({ rate: node.playbackRate.value }),
      stop: () => {},
    };
    return node;
  }
  decodeAudioData = async () => ({});
  resume = async () => {
    this.state = "running";
  };
}

vi.stubGlobal("AudioContext", FakeAudio);
Object.assign(window, { AudioContext: FakeAudio });
vi.stubGlobal("fetch", async () => ({ arrayBuffer: async () => new ArrayBuffer(0) }));
const { playSound } = await import("./sound.ts");

const press = async () => {
  window.dispatchEvent(new Event("pointerdown"));
  await new Promise((done) => setTimeout(done, 0));
};

describe("sound", () => {
  beforeEach(() => {
    played.length = 0;
    useSettings.getState().setVolume(VOLUME.normal);
  });

  it("is silent until the player clicks or presses something, and keeps nothing for then", async () => {
    playSound("draw");
    await press();
    expect(played).toEqual([]);
    playSound("draw");
    expect(played).toEqual([{ rate: 1 }]);
  });

  it("plays higher by semitones", async () => {
    await press();
    playSound("lock", 12);
    expect(played).toEqual([{ rate: 2 }]);
  });

  it("follows the volume, and is silent while muted", async () => {
    await press();
    useSettings.getState().setVolume(0.5);
    expect(master?.gain.value).toBeCloseTo(0.25);
    useSettings.getState().toggleMuted();
    expect(master?.gain.value).toBe(0);
  });

  it("plays nothing while the page is out of sight", async () => {
    await press();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    playSound("alarm");
    expect(played).toEqual([]);
    hidden.mockRestore();
  });
});
