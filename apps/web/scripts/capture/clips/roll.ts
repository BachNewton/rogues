import { clip } from "../clip.ts";

export default clip({
  about:
    "A roll: the dice land, the pin finds its place on the bar, then Success or Failure, then what it did",
  start: {
    example: "Band/odds-after-roll",
    drop: 3,
    more: [{ op: "forceDice", values: [5, 4, 2, 2] }],
  },
  async play(d) {
    d.caption(
      "Spider picks a lock. The bar is every roll there is, best at the left: 72% of them succeed, so 72% is filled.",
    );
    await d.click("room:B1");
    await d.click("option:Pick a lock");
    await d.away();
    await d.hold(2600);
    d.caption(
      "She rolls. The dice land, the pin finds the roll's place on the same bar, then Success, then what it did.",
    );
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3400);
    d.caption("She picks another lock. Before the roll, nothing in her hand is lit.");
    await d.click("room:B1");
    await d.click("option:Pick a lock");
    await d.away();
    await d.hold(2200);
    d.caption(
      "2 short: the pin stops outside the filled part. Only after Failure shows does a card light up to answer it.",
    );
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3800);
    d.caption(
      "She plays All According to Plan. The filled part grows until it covers the pin, and Failure becomes Success.",
    );
    await d.click("hand:All According to Plan", { after: 2200 });
    await d.away();
    await d.hold(3200);
  },
});
