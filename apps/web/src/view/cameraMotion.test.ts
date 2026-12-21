import { describe, expect, it } from "vitest";
import {
  atRest,
  dragged,
  finished,
  held,
  type Motion,
  nudge,
  released,
  step,
  still,
  zoomToward,
} from "./cameraMotion.ts";
import { MAX_ZOOM, toScreen } from "./geometry.ts";

const viewport = { width: 1000, height: 800 };
const world = { width: 2000, height: 1500 };
const FRAME = 1000 / 60;

/** Steps a motion frame by frame until it's at rest, and says how many frames that took. */
function play(m: Motion, limit = 600): { end: Motion; frames: number; path: Motion[] } {
  const path: Motion[] = [];
  let frames = 0;
  while (!atRest(m) && frames < limit) {
    m = step(m, FRAME, viewport, world);
    path.push(m);
    frames++;
  }
  return { end: m, frames, path };
}

/** The world point under a screen point. */
function under(m: Motion, screen: { x: number; y: number }) {
  return {
    x: m.camera.x + (screen.x - viewport.width / 2) / m.camera.zoom,
    y: m.camera.y + (screen.y - viewport.height / 2) / m.camera.zoom,
  };
}

describe("the camera's motion", () => {
  const start = still({ x: 1000, y: 700, zoom: 1 });

  it("is at rest until something moves it, and a step then changes nothing", () => {
    expect(atRest(start)).toBe(true);
    expect(step(start, FRAME, viewport, world).camera).toBe(start.camera);
  });

  it("eases a zoom to its goal over several frames, never past it", () => {
    const { end, frames, path } = play(zoomToward(start, 2, { x: 500, y: 400 }));
    expect(end.camera.zoom).toBe(2);
    expect(frames).toBeGreaterThan(5);
    expect(frames).toBeLessThan(40);
    const zooms = path.map((m) => m.camera.zoom);
    expect(zooms).toEqual([...zooms].sort((a, b) => a - b));
  });

  it("keeps the world point under the pointer where it is, all the way through a zoom", () => {
    const anchor = { x: 720, y: 250 };
    const before = under(start, anchor);
    for (const m of play(zoomToward(start, 1.8, anchor)).path) {
      const at = toScreen(m.camera, viewport, before);
      expect(at.x).toBeCloseTo(anchor.x, 6);
      expect(at.y).toBeCloseTo(anchor.y, 6);
    }
  });

  it("adds up wheel notches that arrive while the zoom is still easing, within the zoom limits", () => {
    let m = zoomToward(start, 1.2, { x: 500, y: 400 });
    m = step(m, FRAME, viewport, world);
    m = zoomToward(m, 1.2, { x: 500, y: 400 });
    expect(play(m).end.camera.zoom).toBeCloseTo(1.44, 10);
    expect(zoomToward(start, 100, { x: 0, y: 0 }).zoomGoal).toBe(MAX_ZOOM);
  });

  it("eases a pan from the keys in, and ends exactly where it was sent", () => {
    const { end, frames } = play(nudge(start, -120, 60));
    expect(end.camera.x).toBeCloseTo(1120, 6);
    expect(end.camera.y).toBeCloseTo(640, 6);
    expect(frames).toBeGreaterThan(3);
  });

  it("moves a dragged map at once, by exactly the drag", () => {
    const m = dragged(start, 30, -10, world);
    expect(m.camera).toEqual({ x: 970, y: 710, zoom: 1 });
    expect(atRest(m)).toBe(true);
  });

  it("glides on from a drag let go while moving, slowing to a stop", () => {
    const { end, path } = play(released(start, { x: 1, y: 0 }));
    // The map went on the way it was moving: the camera's x fell.
    const travelled = start.camera.x - end.camera.x;
    expect(travelled).toBeGreaterThan(150);
    expect(travelled).toBeLessThan(300);
    const steps = path.map((m, i) => (path[i - 1] ?? start).camera.x - m.camera.x);
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
  });

  it("leaves a drag let go slowly where it is, and caps a wild flick", () => {
    expect(atRest(released(start, { x: 0.1, y: 0.1 }))).toBe(true);
    const flick = released(start, { x: 30, y: 0 });
    expect(Math.hypot(flick.velocity.x, flick.velocity.y)).toBeLessThanOrEqual(2.5);
  });

  it("stops a glide at the pan limits", () => {
    const nearEdge = still({ x: 40, y: 700, zoom: 1 });
    const { end } = play(released(nearEdge, { x: 2, y: 0 }));
    expect(end.camera.x).toBe(0);
    expect(atRest(end)).toBe(true);
  });

  it("stops a glide and an eased pan when the map is held, but lets a zoom finish", () => {
    let m = nudge(released(zoomToward(start, 2, { x: 500, y: 400 }), { x: 1, y: 1 }), 50, 0);
    m = held(m);
    expect(m.velocity).toEqual({ x: 0, y: 0 });
    expect(m.pan).toEqual({ x: 0, y: 0 });
    expect(play(m).end.camera.zoom).toBe(2);
  });

  it("can be brought to where it's headed at once", () => {
    const anchor = { x: 720, y: 250 };
    for (const moving of [zoomToward(start, 2, anchor), nudge(start, -100, 40)]) {
      const done = finished(moving, viewport, world);
      expect(atRest(done)).toBe(true);
      // The same place as playing it out.
      const played = play(moving).end.camera;
      expect(done.camera.zoom).toBe(played.zoom);
      expect(done.camera.x).toBeCloseTo(played.x, 6);
      expect(done.camera.y).toBeCloseTo(played.y, 6);
    }
    const both = finished(nudge(zoomToward(start, 2, anchor), -100, 40), viewport, world);
    expect(atRest(both)).toBe(true);
    expect(both.camera.zoom).toBe(2);
  });
});
