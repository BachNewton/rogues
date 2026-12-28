/**
 * How much of the roll on screen has been told, while the motion layer plays
 * it (`Motion.tsx`); null at rest, when all of it has. The "now" box is drawn
 * from it.
 */
import { create } from "zustand";
import type { RollMoment } from "../game/rollPlay.ts";

export const useRollMoment = create<{ at: RollMoment | null }>(() => ({ at: null }));
