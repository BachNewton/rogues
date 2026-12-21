import { describe, expect, it } from "vitest";
import {
  type Camera,
  cellInDirection,
  clampCamera,
  MAX_ZOOM,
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

describe("cellInDirection", () => {
  const cells = ["A1", "A2", "A4", "B1", "B2", "B4", "C1", "C2", "C4", "D2", "D3", "D4", "E4"];
  it("moves to the nearest cell that way, skipping gaps", () => {
    expect(cellInDirection(cells, "B2", "right")).toBe("B4");
    expect(cellInDirection(cells, "B1", "down")).toBe("C1");
    expect(cellInDirection(cells, "E4", "down")).toBe("E4");
  });
});
