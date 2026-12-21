import { beforeEach, describe, expect, it, vi } from "vitest";
import { useGame } from "../game/store.ts";
import { cellCenter } from "../view/geometry.ts";
import {
  attachMapLayer,
  cameraMoving,
  cameraNow,
  dragCamera,
  focusCamera,
  jumpCamera,
  onCameraMove,
  panCamera,
  releaseCamera,
  zoomCamera,
} from "./camera.ts";
import { useUi } from "./store.ts";

/** Animation frames, run by hand. */
const frames = vi.hoisted(() => {
  let queue: ((now: number) => void)[] = [];
  let now = 1000;
  vi.stubGlobal("requestAnimationFrame", (cb: (now: number) => void) => queue.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {
    queue = [];
  });
  return {
    waiting: () => queue.length,
    /** Runs frames until none is asked for, and says how many ran. */
    run(limit = 600): number {
      let ran = 0;
      while (queue.length > 0 && ran < limit) {
        const due = queue;
        queue = [];
        now += 1000 / 60;
        for (const cb of due) cb(now);
        ran++;
      }
      return ran;
    },
  };
});

/** The map layer, as far as the camera needs it: somewhere to write a transform. */
function layer() {
  const writes: string[] = [];
  const marks: string[] = [];
  const style = {
    set transform(value: string) {
      writes.push(value);
    },
  };
  const el = { style, parentElement: { setAttribute: (_: string, v: string) => marks.push(v) } };
  attachMapLayer(el as unknown as HTMLElement);
  return { writes, marks };
}

describe("the map's camera", () => {
  beforeEach(() => {
    frames.run();
    useUi.setState({ viewport: { width: 1000, height: 800 }, menu: null });
    jumpCamera({ x: 700, y: 500, zoom: 1 });
    frames.run();
  });

  it("shows a drag at the next frame, once, and tells the store only when it's let go", () => {
    const { writes } = layer();
    writes.length = 0;
    const rest = useUi.getState().camera;
    dragCamera(10, 0);
    dragCamera(10, 0);
    dragCamera(10, 5);
    expect(writes).toHaveLength(0);
    expect(cameraNow()).toEqual({ x: 670, y: 495, zoom: 1 });
    expect(frames.run(1)).toBe(1);
    expect(writes).toEqual(["translate3d(-170px, -95px, 0) scale(1)"]);
    // Held still, the drag keeps the map: the store hears nothing yet.
    frames.run(30);
    expect(useUi.getState().camera).toBe(rest);
    expect(cameraMoving()).toBe(true);
    releaseCamera();
    frames.run();
    expect(cameraMoving()).toBe(false);
    expect(useUi.getState().camera).toEqual({ x: 670, y: 495, zoom: 1 });
    expect(writes).toHaveLength(1);
  });

  it("stays exactly where a drag left it, however fast it was moving when let go", () => {
    layer();
    for (let i = 0; i < 6; i++) {
      dragCamera(40, 0);
      frames.run(1);
    }
    const letGo = cameraNow();
    releaseCamera();
    frames.run();
    expect(useUi.getState().camera).toEqual(letGo);
    expect(cameraMoving()).toBe(false);
  });

  it("puts a zoom on screen whole at the next frame: one write, at the new zoom", () => {
    const { writes, marks } = layer();
    writes.length = 0;
    zoomCamera(2, { x: 500, y: 400 });
    expect(cameraNow()).toEqual({ x: 700, y: 500, zoom: 2 });
    frames.run(1);
    expect(writes).toEqual(["translate3d(-900px, -600px, 0) scale(2)"]);
    frames.run();
    expect(writes).toHaveLength(1);
    expect(useUi.getState().camera).toEqual({ x: 700, y: 500, zoom: 2 });
    // The layer is marked as moving for the move, and not after it.
    expect(marks.at(-1)).toBe("false");
    expect(marks).toContain("true");
  });

  it("counts the notches of one turn of the wheel as one move: the store hears once", () => {
    layer();
    const heard = vi.fn();
    const stop = useUi.subscribe((now, before) => {
      if (now.camera !== before.camera) heard();
    });
    for (let i = 0; i < 8; i++) {
      zoomCamera(1.05, { x: 500, y: 400 });
      frames.run(2);
    }
    expect(heard).not.toHaveBeenCalled();
    frames.run();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
  });

  it("closes a room's menu when the map starts to move, and leaves a card's or a rogue's", () => {
    useUi.setState({ menu: { kind: "cell", cell: "B1" } });
    panCamera(20, 0);
    expect(useUi.getState().menu).toBeNull();
    frames.run();
    useUi.setState({ menu: { kind: "rogue", rogue: "spider" } });
    zoomCamera(1.2, { x: 500, y: 400 });
    expect(useUi.getState().menu).toEqual({ kind: "rogue", rogue: "spider" });
    frames.run();
  });

  it("says when the map starts to move, once a move, and when it jumps", () => {
    const moved = vi.fn();
    const stop = onCameraMove(moved);
    zoomCamera(1.1, { x: 500, y: 400 });
    zoomCamera(1.1, { x: 500, y: 400 });
    panCamera(10, 0);
    expect(moved).toHaveBeenCalledTimes(1);
    frames.run();
    jumpCamera({ x: 300, y: 300, zoom: 1 });
    expect(moved).toHaveBeenCalledTimes(2);
    stop();
  });

  it("comes to rest at once when a room's menu opens mid-move, so the menu is placed right", () => {
    zoomCamera(2, { x: 500, y: 400 });
    frames.run(2);
    useUi.getState().openMenu({ kind: "cell", cell: "B1" });
    expect(cameraMoving()).toBe(false);
    expect(useUi.getState().camera?.zoom).toBe(2);
    expect(useUi.getState().menu).toEqual({ kind: "cell", cell: "B1" });
  });

  it("centres on a room at once, keeping the zoom, within the pan limits", () => {
    jumpCamera({ x: 700, y: 500, zoom: 0.7 });
    focusCamera(cellCenter("B2"));
    const at = cellCenter("B2");
    // With no HUD drawn, the free area is the whole viewport.
    expect(useUi.getState().camera).toEqual({ x: at.x, y: at.y, zoom: 0.7 });
    expect(frames.waiting()).toBe(0);
    jumpCamera({ x: -500, y: 99999, zoom: 1 });
    const { locations } = useGame.getState().state;
    expect(locations.length).toBeGreaterThan(0);
    expect(cameraNow()?.x).toBe(0);
    expect(cameraNow()?.y).toBeLessThan(99999);
  });
});
