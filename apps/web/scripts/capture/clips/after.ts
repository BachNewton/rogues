import { clip } from "../clip.ts";

export default clip({
  about: "A card that answers a failed roll: pointed at, then played",
  start: { example: "Band/odds-after-roll", drop: 2 },
  async play(d) {
    d.caption(
      "Spider picks a lock. All According to Plan is in her hand: it adds 2 after the dice.",
    );
    await d.drag("button:Pick lock", "room:B1", { after: 600 });
    await d.away();
    await d.hold(3000);
    d.caption("She rolls 2 short, and the card lights up: it can answer this roll.");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3400);
    d.caption("Pointing at it shows that it would reach the mark.");
    await d.hover("hand:All According to Plan");
    await d.hold(3000);
    d.caption("She plays it, and the lock opens.");
    await d.drag("hand:All According to Plan", "css:.r-now", { after: 2200 });
    await d.away();
    await d.hold(3200);
  },
});
