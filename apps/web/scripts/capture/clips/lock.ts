import { clip } from "../clip.ts";

export default clip({
  about:
    "Odds: a room's menu shows the chance, then the roll waits and each card says what it adds",
  start: { example: "Band/odds-boosts", drop: 1, more: [{ op: "forceDice", values: [3, 3] }] },
  async play(d) {
    d.caption("Spider's turn. She is in Cell Block A, which has 4 locks.");
    await d.hold(2400);
    d.caption(
      "She clicks the room. Its menu shows what Pick a lock would roll, and the chance, before she commits.",
    );
    await d.click("room:B1");
    await d.hold(4000);
    d.caption(
      "She clicks Pick a lock. The roll waits, and each card that would help shows the chance now and with it.",
    );
    await d.click("option:Pick a lock");
    await d.away();
    await d.hold(4500);
    d.caption("She plays Skillful. The chance goes up, and the figure on the other card updates.");
    await d.click("hand:Skillful", { after: 900 });
    await d.away();
    await d.hold(3800);
    d.caption("She rolls.");
    await d.click("button:Roll", { after: 1500 });
    await d.hold(2200);
  },
});
