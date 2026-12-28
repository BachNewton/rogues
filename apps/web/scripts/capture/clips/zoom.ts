import { clip } from "../clip.ts";

export default clip({
  about:
    "A card in the hand becoming the full card under the pointer, each step shown again 6× slower",
  slow: 6,
  start: { example: "Band/full-turn" },
  async play(d) {
    d.caption("Spider's hand, with the pointer off it.");
    await d.hold(1000);
    d.caption("Onto a card: it is there to read at once, and only the others move.");
    await d.hover("hand:Shiv", { act: true, after: 550 });
    d.caption("Onto the next: the same, at once.");
    await d.hover("hand:Lockpicks", { act: true, after: 550 });
    d.caption("Across to a card near the end, past others on the way.");
    await d.hover("hand:Hand Crossbow", { act: true, after: 550 });
    d.caption("Off the hand: it closes up.");
    await d.hover("css:.r-now", { act: true, after: 550 });
  },
});
