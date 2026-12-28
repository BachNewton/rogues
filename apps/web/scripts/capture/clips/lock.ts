import { clip } from "../clip.ts";

export default clip({
  about: "A lock pick from start to finish: weighed over the room, boosted, then rolled",
  start: { example: "Band/odds-boosts", drop: 1, more: [{ op: "forceDice", values: [3, 3] }] },
  async play(d) {
    d.caption("Spider's turn. She is in Cell Block A, which has 4 locks.");
    await d.hold(2400);
    d.caption("She picks up Pick lock and points at the room. The box shows what it would roll.");
    await d.click("button:Pick lock");
    await d.hover("room:B1");
    await d.hold(3400);
    d.caption("She clicks it. The roll waits, and each card that would help is lit.");
    await d.click("room:B1");
    await d.away();
    await d.hold(3000);
    d.caption("Pointing at Skillful shows what it would add. Clicking it locks that in.");
    await d.hover("hand:Skillful");
    await d.hold(2600);
    await d.click("hand:Skillful");
    await d.click("hand:Skillful", { after: 900 });
    await d.away();
    await d.hold(2800);
    d.caption("She rolls, and the dice fill the bar on from there.");
    await d.click("button:Roll", { after: 1500 });
    await d.hold(2600);
  },
});
