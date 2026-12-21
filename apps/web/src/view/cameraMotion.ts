/**
 * How the map's camera moves between frames: a wheel or pinch eases toward its
 * zoom, a pan from the keys or a stick eases in, and a drag let go glides to a
 * stop. Pure: each function takes a motion and returns the next one, so the
 * controller (`ui/camera.ts`) only has to call `step` once a frame.
 */
import {
  type Bounds,
  type Camera,
  clampCamera,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  zoomAt,
} from "./geometry.ts";

type Point = { x: number; y: number };

/** A camera and where it's headed. Pans and speeds are in screen pixels: how far the map moves on screen. */
export interface Motion {
  camera: Camera;
  /** The zoom it's easing toward. */
  zoomGoal: number;
  /** The screen point that stays over the same world point while the zoom eases. */
  anchor: Point;
  /** How far it still has to pan, eased in over the next frames. */
  pan: Point;
  /** How fast it's gliding, in pixels a millisecond, slowing to a stop. */
  velocity: Point;
}

/** How quickly a zoom closes on its goal: after this long, about a third of the way is left. */
const ZOOM_EASE_MS = 60;
/** The same, for a pan from the keys or a stick. */
const PAN_EASE_MS = 50;
/** How long a glide takes to lose about two thirds of its speed: a glide covers its speed times this. */
const GLIDE_MS = 240;
/** A drag let go slower than this (pixels a millisecond) stops where it is. */
const GLIDE_MIN = 0.2;
/** No glide is faster than this, however hard the flick. */
const GLIDE_MAX = 2.5;
/** A glide this slow has stopped. */
const GLIDE_STOP = 0.02;

const NONE: Point = { x: 0, y: 0 };

/** A camera at rest. */
export function still(camera: Camera): Motion {
  return { camera, zoomGoal: camera.zoom, anchor: NONE, pan: NONE, velocity: NONE };
}

/** Whether there's nothing left to play out: the next frame would show the same thing. */
export function atRest(m: Motion): boolean {
  return (
    m.camera.zoom === m.zoomGoal &&
    m.pan.x === 0 &&
    m.pan.y === 0 &&
    m.velocity.x === 0 &&
    m.velocity.y === 0
  );
}

/** Zooms by a factor about a screen point, eased in. Factors add up while the zoom is still easing. */
export function zoomToward(m: Motion, factor: number, anchor: Point): Motion {
  const zoomGoal = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, m.zoomGoal * factor));
  return { ...m, zoomGoal, anchor };
}

/** Pans by a distance, eased in. */
export function nudge(m: Motion, dx: number, dy: number): Motion {
  return { ...m, pan: { x: m.pan.x + dx, y: m.pan.y + dy } };
}

/** Stops everything but a zoom on its way: the map is being held. */
export function held(m: Motion): Motion {
  return { ...m, pan: NONE, velocity: NONE };
}

/** Pans by a drag's distance, at once: the map stays under the pointer. */
export function dragged(m: Motion, dx: number, dy: number, world: Bounds): Motion {
  return { ...held(m), camera: panBy(m.camera, dx, dy, world) };
}

/** Lets a drag go at a speed: fast enough, it glides on. */
export function released(m: Motion, velocity: Point): Motion {
  const speed = Math.hypot(velocity.x, velocity.y);
  if (speed < GLIDE_MIN) return { ...m, velocity: NONE };
  const capped = Math.min(1, GLIDE_MAX / speed);
  return { ...m, velocity: { x: velocity.x * capped, y: velocity.y * capped } };
}

/** Jumps to where everything is headed: the zoom at its goal, the pan done, the glide stopped. */
export function finished(m: Motion, viewport: Bounds, world: Bounds): Motion {
  const panned = panBy(m.camera, m.pan.x, m.pan.y, world);
  const zoomed = zoomAt(panned, m.zoomGoal / panned.zoom, m.anchor, viewport, world);
  return still({ ...zoomed, zoom: m.zoomGoal });
}

/** The motion `dt` milliseconds on, within the pan and zoom limits. */
export function step(m: Motion, dt: number, viewport: Bounds, world: Bounds): Motion {
  let { camera, pan, velocity } = m;

  if (pan.x !== 0 || pan.y !== 0) {
    const k = 1 - Math.exp(-dt / PAN_EASE_MS);
    // The last half pixel goes at once, so it comes to rest.
    const last = Math.hypot(pan.x, pan.y) * (1 - k) < 0.5;
    const dx = last ? pan.x : pan.x * k;
    const dy = last ? pan.y : pan.y * k;
    camera = panBy(camera, dx, dy, world);
    pan = last ? NONE : { x: pan.x - dx, y: pan.y - dy };
  }

  if (velocity.x !== 0 || velocity.y !== 0) {
    const decay = Math.exp(-dt / GLIDE_MS);
    // How far it travels while slowing from this speed, over `dt`.
    const reach = GLIDE_MS * (1 - decay);
    const moved = panBy(camera, velocity.x * reach, velocity.y * reach, world);
    // A pan limit stops the glide along it.
    velocity = {
      x: moved.x === camera.x ? 0 : velocity.x * decay,
      y: moved.y === camera.y ? 0 : velocity.y * decay,
    };
    if (Math.hypot(velocity.x, velocity.y) < GLIDE_STOP) velocity = NONE;
    camera = moved;
  }

  if (camera.zoom !== m.zoomGoal) {
    // Eased by ratio, so zooming in and out feel alike.
    const from = Math.log(camera.zoom);
    const to = Math.log(m.zoomGoal);
    const next = from + (to - from) * (1 - Math.exp(-dt / ZOOM_EASE_MS));
    const arrived = Math.abs(to - next) < 0.002;
    const zoom = arrived ? m.zoomGoal : Math.exp(next);
    camera = { ...zoomAt(camera, zoom / camera.zoom, m.anchor, viewport, world), zoom };
  }

  const next = clampCamera(camera, world);
  // The same camera object when nothing moved, so "unchanged" can be told by identity.
  const same = next.x === m.camera.x && next.y === m.camera.y && next.zoom === m.camera.zoom;
  return { ...m, camera: same ? m.camera : next, pan, velocity };
}
