/** The basic actions with a button of their own, in the order they stand in the band: moving is the rogue's piece, drawing is the deck. */
export type BasicAction = "attack" | "pickLock" | "sneak";
export const BASIC_ACTIONS: readonly BasicAction[] = ["attack", "pickLock", "sneak"];
