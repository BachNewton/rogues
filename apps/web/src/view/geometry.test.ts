import { describe, expect, it } from "vitest";
import {
  type Camera,
  cellInDirection,
  clampCamera,
  focusOn,
  MAX_ZOOM,
  openingZoom,
  PITCH_X,
  PITCH_Y,
  panBy,
  toScreen,
  zoomAt,
} from "./geometry.ts";

const world = { width: 1000, height: 800 };
const viewport = { width: 500, height: 400 };

describe("camera", () => {
  it("pans opposite to the drag, scaled by zoom", () => {
    const cam = panBy({ x: 500, y: 400, zoom: 2 }, 100, 0, world);
    expect(cam.x).toBe(450);
  });

  it("keeps the point under the cursor fixed when zooming", () => {
    const cam: Camera = { x: 500, y: 400, zoom: 1 };
    const screen = { x: 400, y: 300 };
    const before = { x: cam.x + (screen.x - 250), y: cam.y + (screen.y - 200) };
    const next = zoomAt(cam, 1.5, screen, viewport, world);
    const after = toScreen(next, viewport, before);
    expect(after.x).toBeCloseTo(screen.x);
    expect(after.y).toBeCloseTo(screen.y);
  });

  it("clamps zoom and position", () => {
    expect(clampCamera({ x: -50, y: 9999, zoom: 10 }, world)).toEqual({
      x: 0,
      y: 800,
      zoom: MAX_ZOOM,
    });
  });
});

describe("the free area", () => {
  const screen = { width: 1280, height: 720 };
  const free = { x: 0, y: 78, width: 932, height: 448 };

  it("shows a focused point at its middle, not the screen's", () => {
    const point = { x: 700, y: 500 };
    const at = toScreen(focusOn(point, 0.7, screen, free), screen, point);
    expect(at.x).toBeCloseTo(466);
    expect(at.y).toBeCloseTo(78 + 224);
  });

  it("opens on a room and half of the rooms above and below it", () => {
    expect(openingZoom(free)).toBeCloseTo(448 / (2 * PITCH_Y));
    expect(openingZoom({ x: 0, y: 78, width: 1520, height: 784 })).toBeCloseTo(784 / (2 * PITCH_Y));
  });

  it("opens no closer than a room and its corridors fit the free area's width", () => {
    expect(openingZoom({ x: 0, y: 0, width: 300, height: 900 })).toBeCloseTo(300 / PITCH_X);
  });
});

describe("cellInDirection", () => {
  const cells = ["A1", "A2", "A4", "B1", "B2", "B4", "C1", "C2", "C4", "D2", "D3", "D4", "E4"];
  it("moves to the nearest cell that way, skipping gaps", () => {
    expect(cellInDirection(cells, "B2", "right")).toBe("B4");
    expect(cellInDirection(cells, "B1", "down")).toBe("C1");
    expect(cellInDirection(cells, "E4", "down")).toBe("E4");
  });
});
