/**
 * The map's camera, outside React. It is the player's: it moves only when they
 * move it, or choose something that does, and never because of what happens in
 * the game. Every way of moving the map comes through here: a drag, the wheel,
 * a pinch, the keys, a gamepad, and the jumps that centre it on a room or a
 * rogue the player picked. The map goes exactly where the input puts
 * it: nothing is eased and nothing carries on after the input stops. While the
 * map moves, the camera lives here and is written straight to the map layer's
 * `transform`, once an animation frame, so no React render happens on the way.
 * When the map has been still for a moment, the UI store's `camera` is set to
 * match: that is what the rest of the app reads (a room's menu, a bug report).
 *
 * What's placed from the camera can't follow it frame by frame, so it goes
 * when the map starts to move: a room's menu closes, and `onCameraMove` tells
 * the details layer to put away its card.
 */
import { useGame } from "../game/store.ts";
import {
  type Bounds,
  type Camera,
  cellCenter,
  clampCamera,
  focusOn,
  openingZoom,
  panBy,
  worldBounds,
  zoomAt,
} from "../view/geometry.ts";
import { freeArea } from "./freeArea.ts";
import { useUi } from "./store.ts";

type Point = { x: number; y: number };

/**
 * How long the map has to be still before the store hears where it is. Long
 * enough that the notches of one turn of the wheel, or the frames of a held
 * key, count as one move and cost one update.
 */
const REST_MS = 120;

let camera: Camera | null = null;
/** The map layer the camera is written to (`.r-world`), while the map is on screen. */
let layer: HTMLElement | null = null;
/** The transform last written, so a frame that changes nothing writes nothing. */
let written = "";
/** The animation frame waiting to run, if one is. */
let frame = 0;
/** The camera changed since the last frame. */
let dirty = false;
/** When a frame last showed a move, by the animation clock. */
let shownAt = 0;
/** Between the start of a move and coming to rest. */
let moving = false;
/** A drag or pinch has the map: it doesn't come to rest until it's let go. */
let dragging = false;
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

function current(): Camera | null {
  if (!camera) camera = useUi.getState().camera;
  return camera;
}

/** Writes the camera to the map layer. A 3D translate, so the browser slides a layer it has already drawn. */
function write(): void {
  if (!layer || !camera) return;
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
  if (camera && useUi.getState().camera !== camera) useUi.setState({ camera });
}

function tick(now: number): void {
  frame = 0;
  if (!camera) return;
  if (dirty) {
    dirty = false;
    shownAt = now;
    write();
  }
  if (dragging || now - shownAt < REST_MS) {
    frame = requestAnimationFrame(tick);
    return;
  }
  settle();
}

/** The camera is somewhere new: shown at the next frame, however many moves arrive before it. */
function moveTo(next: Camera): void {
  begin();
  camera = next;
  dirty = true;
  if (frame === 0) frame = requestAnimationFrame(tick);
}

/** The camera as it is now, mid-move included; null until the map is first shown. */
export function cameraNow(): Camera | null {
  return current();
}

/** Whether the map is moving: being dragged, zoomed or panned, and not yet still. */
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

/** Puts the camera somewhere, within the pan limits, and brings the map to rest there. */
export function jumpCamera(next: Camera): void {
  camera = clampCamera(next, world());
  dirty = false;
  write();
  for (const fn of listeners) fn();
  if (!dragging) settle();
}

/**
 * Shows a world point in the middle of the map's free area. It keeps the zoom
 * the map has; with none yet (the map's first show), it needs `zoom`.
 */
export function focusCamera(point: Point, zoom?: number): void {
  const z = zoom ?? current()?.zoom;
  if (z === undefined) return;
  const { viewport } = useUi.getState();
  jumpCamera(focusOn(point, z, viewport, freeArea(viewport)));
}

/** The setup of the game the camera was last placed for: what tells one game from another, however often it's rebuilt. */
let placedFor = "";

/**
 * Where the camera starts: on the acting rogue's room, or whoever is being
 * asked, at the zoom that shows it and half the rooms above and below it. Once for each game shown. After that the
 * camera is the player's, so asking again for the same game does nothing: a
 * turn, a resize, an undo or a reconnect leaves it where they put it.
 */
export function placeCamera(): void {
  const { viewport } = useUi.getState();
  if (viewport.width === 0) return;
  const { game, state } = useGame.getState();
  const shown = JSON.stringify(game.setup);
  if (shown === placedFor) return;
  placedFor = shown;
  const who = state.activeRogue ?? state.pending?.players[0];
  const cell = state.rogues.find((r) => r.id === who)?.location;
  const { width, height } = world();
  focusCamera(
    cell ? cellCenter(cell) : { x: width / 2, y: height / 2 },
    openingZoom(freeArea(viewport)),
  );
}

/** Pans by a distance in screen pixels: the keys, a gamepad's stick. */
export function panCamera(dx: number, dy: number): void {
  const c = current();
  if (c) moveTo(panBy(c, dx, dy, world()));
}

/** Zooms by a factor about a screen point: the wheel, the keys, a gamepad's triggers. */
export function zoomCamera(factor: number, at: Point): void {
  const c = current();
  if (c) moveTo(zoomAt(c, factor, at, useUi.getState().viewport, world()));
}

/** A drag moved the map by a distance in screen pixels: the map stays under the pointer. */
export function dragCamera(dx: number, dy: number): void {
  dragging = true;
  panCamera(dx, dy);
}

/** Two fingers have the map: it zooms about the point between them, and doesn't come to rest until they let go. */
export function pinchCamera(factor: number, at: Point): void {
  dragging = true;
  zoomCamera(factor, at);
}

/** The drag or pinch was let go: the map stays where it was left. */
export function releaseCamera(): void {
  dragging = false;
  if (moving && frame === 0) frame = requestAnimationFrame(tick);
}

/** Brings the map to rest now, where it is. */
function finish(): void {
  if (!moving) return;
  if (frame !== 0) cancelAnimationFrame(frame);
  frame = 0;
  dirty = false;
  write();
  if (!dragging) settle();
}

useUi.subscribe((now, before) => {
  // The map layer is placed from the viewport's centre.
  if (now.viewport !== before.viewport) write();
  // A room's menu is placed from the camera at rest: opened mid-move, the move ends there.
  if (now.menu !== before.menu && now.menu?.kind === "cell") finish();
});
