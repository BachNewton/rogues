import { clip } from "../clip.ts";

export default clip({
  about: "A card that asks which room: held up, pointing at each shows the roll it would be",
  start: { example: "Room/choice-odds", drop: 1, more: [{ op: "forceDice", values: [4, 4] }] },
  async play(d) {
    d.caption("Spider's turn. Lockpicks is in play, and two locked rooms are in reach.");
    await d.hold(2400);
    d.caption("They click Lockpicks. The rooms it can go to are ringed.");
    await d.click("inplay:Lockpicks");
    await d.away();
    await d.hold(2400);
    d.caption("Pointing at a room shows what picking its lock would roll.");
    await d.hover("room:C1");
    await d.hold(2600);
    await d.hover("room:C2");
    await d.hold(2600);
    d.caption("They click one, and that roll is the one that waits.");
    await d.click("room:C2", { after: 900 });
    await d.away();
    await d.hold(2800);
  },
});
