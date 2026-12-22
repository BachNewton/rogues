import { clip } from "../clip.ts";

export default clip({
  about: "Odds: a card that asks which enemy shows the chance of hitting each",
  start: {
    example: "Room/choice-odds-enemies",
    drop: 1,
    more: [{ op: "forceDice", values: [4, 4] }],
  },
  async play(d) {
    d.caption("Spider's turn. The Shiv is in play, and three enemies are in her room.");
    await d.hold(2800);
    d.caption(
      "She clicks the Shiv. It asks which enemy, and each enemy shows the chance of hitting it.",
    );
    await d.click("inplay:Shiv");
    await d.away();
    await d.hold(4800);
    d.caption("She clicks an enemy, and that attack is the roll that waits.");
    await d.click("enemy #3", { after: 900 });
    await d.away();
    await d.hold(3400);
  },
});
