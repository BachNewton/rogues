import { clip } from "../clip.ts";

export default clip({
  about: "A lock pick from start to finish: weighed over the room, boosted, then rolled",
  start: { example: "Band/odds-boosts", drop: 1, more: [{ op: "forceDice", values: [3, 3] }] },
  async play(d) {
    d.caption(
      "Spider picks up Pick lock and points at the room. The box shows what it would roll.",
    );
    await d.click("button:Pick lock");
    await d.hover("room:B1");
    await d.hold(3000);
    d.caption("Clicked, the roll waits, and the cards that would help aren't dimmed.");
    await d.click("room:B1");
    await d.away();
    await d.hold(2400);
    d.caption("Pointing at Skillful shows what it would add. Clicking it adds it.");
    await d.hover("hand:Skillful");
    await d.hold(2600);
    await d.click("hand:Skillful");
    await d.click("hand:Skillful", { after: 900 });
    await d.away();
    await d.hold(1800);
    d.caption("Rolled: the dice are seen first, then what they come to, then each bonus.");
    await d.click("button:Roll", { after: 0 });
    await d.away();
    await d.hold(5200);
  },
});
