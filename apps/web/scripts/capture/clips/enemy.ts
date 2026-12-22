import { clip } from "../clip.ts";

export default clip({
  about:
    "A card that asks which enemy: pointing at each shows the roll it would be, under the question",
  start: {
    example: "Room/choice-odds-enemies",
    drop: 1,
    more: [{ op: "forceDice", values: [4, 4] }],
  },
  async play(d) {
    d.caption("Spider's turn. The Shiv is in play, and three enemies are in her room.");
    await d.hold(2400);
    d.caption("She clicks the Shiv. The box asks which enemy.");
    await d.click("inplay:Shiv");
    await d.away();
    await d.hold(2400);
    d.caption("Pointing at an enemy shows that attack's roll under the question.");
    await d.hover("enemy");
    await d.hold(2400);
    await d.hover("enemy #2");
    await d.hold(2200);
    d.caption("The third is harder to hit: the mark is further along.");
    await d.hover("enemy #3");
    await d.hold(2800);
    d.caption("She clicks it, and that attack is the roll that waits.");
    await d.click("enemy #3", { after: 900 });
    await d.away();
    await d.hold(2800);
  },
});
