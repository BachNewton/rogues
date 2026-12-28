/**
 * A roll's two dice: the places they lie in, and a canvas over them, over
 * everything on screen, that they are thrown across. The canvas is drawn for a
 * moment of the throw (`drawDice`); at rest it shows them lying there. The
 * motion layer runs the throw.
 */
import { useLayoutEffect, useRef } from "react";
import { anchor } from "../game/motions.ts";
import { ROLL_MS } from "../game/rollPlay.ts";
import { drawDie, drawShadow } from "./diceArt.ts";
import { pose } from "./diceThrow.ts";

/** Room round the dice's places for the throw, in pixels. */
const ROOM = { left: 50, top: 120, right: 230, bottom: 260 };

/** Draws the dice `ms` into their throw, as designed; from `ROLL_MS.throw + ROLL_MS.second` on they lie still. */
export function drawDice(canvas: HTMLCanvasElement, dice: readonly [number, number], ms: number) {
  const g = canvas.getContext("2d");
  if (!g) return;
  const css = getComputedStyle(canvas);
  const px = (name: string) => Number.parseFloat(css.getPropertyValue(name)) || 0;
  const [die, gap] = [px("--die"), px("--die-gap")];
  const from = { x: px("--throw-x"), y: px("--throw-y") };
  const colour = (name: string) => css.getPropertyValue(`--r-die-${name}`).trim();
  const colours = {
    lit: colour("lit"),
    shade: colour("shade"),
    pip: colour("pip"),
    shadow: colour("shadow"),
  };
  const w = ROOM.left + die * 2 + gap + ROOM.right;
  const h = ROOM.top + die + ROOM.bottom;
  // Never coarser than two pixels to one: the dice turn, and their edges must not crawl.
  const ratio = Math.max(2, window.devicePixelRatio);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    Object.assign(canvas.style, {
      left: `${-ROOM.left}px`,
      top: `${-ROOM.top}px`,
      width: `${w}px`,
      height: `${h}px`,
    });
  }
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, w, h);
  const thrown = dice.flatMap((value, n) => {
    const t = Math.min(1, (ms - n * ROLL_MS.second) / ROLL_MS.throw);
    if (t < 0) return [];
    const p = pose(value, n, t, die, from);
    const x = p.x + ROOM.left + die / 2 + n * (die + gap);
    return [{ ...p, x, y: p.y + ROOM.top + die / 2 }];
  });
  for (const p of thrown) drawShadow(g, p, die, colours);
  // The higher one is nearer.
  for (const p of thrown.sort((a, b) => a.h - b.h)) drawDie(g, p, colours);
}

/** `thrown`: false while they are still in the hand, so the canvas waits empty. */
export function Dice({
  dice,
  thrown,
}: {
  dice: readonly [number, number] | null;
  thrown: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [a, b] = dice ?? [0, 0];
  useLayoutEffect(() => {
    if (canvas.current && a && b && thrown)
      drawDice(canvas.current, [a, b], Number.POSITIVE_INFINITY);
  }, [a, b, thrown]);
  return (
    <span
      className="r-roll-dice"
      role="img"
      aria-label={dice && thrown ? `${a} and ${b}` : "Not rolled"}
    >
      <span className="r-roll-well" />
      <span className="r-roll-well" />
      {dice && (
        <canvas
          ref={canvas}
          className="r-roll-throw"
          data-dice={`${a},${b}`}
          data-motion={anchor.dice}
        />
      )}
    </span>
  );
}
