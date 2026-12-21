/**
 * The map's camera, outside React. Every way of moving the map comes through
 * here: a drag, the wheel, a pinch, the keys, a gamepad, and the jumps that
 * centre it on a room or a rogue. While the map moves, the camera lives here
 * and is written straight to the map layer's `transform`, once an animation
 * frame, so no React render happens on the way. When the map comes to rest,
 * the UI store's `camera` is set to match: that is what the rest of the app
 * reads (a room's menu, a bug report).
 *
 * What's placed from the camera can't follow it frame by frame, so it goes
 * when the map starts to move: a room's menu closes, and `onCameraMove` tells
 * the map to put away a token's hover card.
 */
import { useGame } from "../game/store.ts";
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
} from "../view/cameraMotion.ts";
import { type Bounds, type Camera, clampCamera, focusOn, worldBounds } from "../view/geometry.ts";
import { freeArea } from "./freeArea.ts";
import { useUi } from "./store.ts";

type Point = { x: number; y: number };

let motion: Motion | null = null;
/** The map layer the camera is written to (`.r-world`), while the map is on screen. */
let layer: HTMLElement | null = null;
/** The transform last written, so a frame that changes nothing writes nothing. */
let written = "";
/** The animation frame waiting to run, if one is. */
let frame = 0;
let lastTick = 0;
/** Between the start of a move and coming to rest. */
let moving = false;
/** A drag or pinch has the map: it doesn't come to rest until it's let go. */
let dragging = false;
/** The drag's last moves, for the speed it's let go at. */
let samples: { t: number; dx: number; dy: number }[] = [];
const listeners = new Set<() => void>();

let worldOf: unknown = null;
let worldNow: Bounds = { width: 0, height: 0 };

/** The map's size in world space: the pan limits. */
function world(): Bounds {
  const { locations } = useGame.getState().state;
  if (worldOf !== locations) {
    worldOf = locations;
    worldNow = worldBounds(locations.map((l) => l.cell));
  }
  return worldNow;
}

function current(): Motion | null {
  if (!motion) {
    const stored = useUi.getState().camera;
    if (stored) motion = still(stored);
  }
  return motion;
}

/** Writes the camera to the map layer. A 3D translate, so the browser slides a layer it has already drawn. */
function write(): void {
  if (!layer || !motion) return;
  const { camera } = motion;
  const { viewport } = useUi.getState();
  const x = viewport.width / 2 - camera.x * camera.zoom;
  const y = viewport.height / 2 - camera.y * camera.zoom;
  const transform = `translate3d(${x}px, ${y}px, 0) scale(${camera.zoom})`;
  if (transform === written) return;
  written = transform;
  layer.style.transform = transform;
}

function mark(on: boolean): void {
  layer?.parentElement?.setAttribute("data-moving", String(on));
}

/** A move is starting: what's placed from the camera goes. */
function begin(): void {
  if (moving) return;
  moving = true;
  mark(true);
  const ui = useUi.getState();
  if (ui.menu?.kind === "cell") ui.closeMenu();
  for (const fn of listeners) fn();
}

/** The map has come to rest: the store's camera is set to match. */
function settle(): void {
  moving = false;
  mark(false);
  if (motion && useUi.getState().camera !== motion.camera) {
    useUi.setState({ camera: motion.camera });
  }
}

function tick(now: number): void {
  frame = 0;
  if (!motion) return;
  // A long gap (a hidden tab) plays out as one ordinary frame.
  const dt = lastTick === 0 ? 1000 / 60 : Math.min(50, now - lastTick);
  motion = step(motion, dt, useUi.getState().viewport, world());
  write();
  if (!atRest(motion)) {
    lastTick = now;
    frame = requestAnimationFrame(tick);
    return;
  }
  lastTick = 0;
  if (!dragging) settle();
}

function schedule(): void {
  if (frame === 0) frame = requestAnimationFrame(tick);
}

/** The camera as it is now, mid-move included; null until the map is first shown. */
export function cameraNow(): Camera | null {
  return current()?.camera ?? null;
}

/** Whether the map is moving: being dragged, easing or gliding. */
export function cameraMoving(): boolean {
  return moving;
}

/** Runs `fn` whenever the map starts to move, or jumps; returns the function that stops it. */
export function onCameraMove(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The map layer to write the camera to, as a ref: the element, or null when it goes. */
export function attachMapLayer(el: HTMLElement | null): void {
  layer = el;
  written = "";
  if (!el) return;
  current();
  write();
  mark(moving);
}

/** Puts the camera somewhere at once, within the pan limits: no easing. */
export function jumpCamera(camera: Camera): void {
  motion = still(clampCamera(camera, world()));
  samples = [];
  write();
  for (const fn of listeners) fn();
  if (!dragging) settle();
}

/**
 * Shows a world point in the middle of the map's free area, at once. It keeps
 * the zoom the map has, or is easing toward; with none yet (the map's first
 * show), it needs `zoom`.
 */
export function focusCamera(point: Point, zoom?: number): void {
  const z = zoom ?? current()?.zoomGoal;
  if (z === undefined) return;
  const { viewport } = useUi.getState();
  jumpCamera(focusOn(point, z, viewport, freeArea(viewport)));
}

/** Pans by a distance in screen pixels, eased in: the keys, a gamepad's stick. */
export function panCamera(dx: number, dy: number): void {
  const m = current();
  if (!m) return;
  begin();
  motion = nudge(m, dx, dy);
  schedule();
}

/** Zooms by a factor about a screen point, eased in: the wheel, a pinch, the keys, a gamepad's triggers. */
export function zoomCamera(factor: number, at: Point): void {
  const m = current();
  if (!m) return;
  begin();
  motion = zoomToward(m, factor, at);
  schedule();
}

/** A press on the map: a glide stops under it. */
export function holdCamera(): void {
  const m = current();
  if (!m) return;
  motion = held(m);
  samples = [];
  if (moving) schedule();
}

/** A drag moved the map by a distance in screen pixels. It's shown at the next frame. */
export function dragCamera(dx: number, dy: number): void {
  const m = current();
  if (!m) return;
  dragging = true;
  begin();
  motion = dragged(m, dx, dy, world());
  const t = performance.now();
  samples.push({ t, dx, dy });
  while (samples[0] && t - samples[0].t > 100) samples.shift();
  schedule();
}

/** Two fingers have the map: it doesn't come to rest until they let go. */
export function pinchCamera(factor: number, at: Point): void {
  dragging = true;
  zoomCamera(factor, at);
}

/** The drag or pinch was let go: a drag still moving glides on, to a stop. */
export function releaseCamera(): void {
  dragging = false;
  const m = motion;
  if (!m) return;
  const now = performance.now();
  const first = samples[0];
  const last = samples.at(-1);
  // A pointer that stopped before letting go leaves the map where it is.
  if (first && last && now - last.t < 60) {
    // Over at least a few frames, so one sudden move isn't read as a fast flick.
    const ms = Math.max(40, now - first.t);
    const sum = samples.reduce((a, s) => ({ x: a.x + s.dx, y: a.y + s.dy }), { x: 0, y: 0 });
    motion = released(m, { x: sum.x / ms, y: sum.y / ms });
  }
  samples = [];
  if (moving) schedule();
}

/** Brings the map to where it's headed at once, and to rest. */
function finish(): void {
  if (!motion || !moving) return;
  if (frame !== 0) cancelAnimationFrame(frame);
  frame = 0;
  lastTick = 0;
  motion = finished(motion, useUi.getState().viewport, world());
  write();
  if (!dragging) settle();
}

useUi.subscribe((now, before) => {
  // The map layer is placed from the viewport's centre.
  if (now.viewport !== before.viewport) write();
  // A room's menu is placed from the camera at rest: opened mid-move, the move ends there.
  if (now.menu !== before.menu && now.menu?.kind === "cell") finish();
});
