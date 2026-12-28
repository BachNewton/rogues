import { clip } from "../clip.ts";

export default clip({
  about: "A roll with seven bonuses: the box keeps its size, and each still goes on in turn",
  start: { example: "Now/boosts-most", more: [{ op: "forceDice", values: [2, 3] }] },
  async play(d) {
    d.caption("Seven bonuses on one roll. The box keeps its one size, and the lines close up.");
    await d.away();
    await d.hold(3200);
    d.caption("Rolled: each bonus still goes on in turn, only quicker.");
    await d.click("button:Roll", { after: 0 });
    await d.away();
    await d.hold(5600);
  },
});
