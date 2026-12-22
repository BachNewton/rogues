import { clip } from "../clip.ts";

export default clip({
  about: "Odds: a card that asks which room shows each room's own chance",
  start: { example: "Room/choice-odds", drop: 1, more: [{ op: "forceDice", values: [4, 4] }] },
  async play(d) {
    d.caption("Spider's turn. Lockpicks is in play, and two locked rooms are in reach.");
    await d.hold(2800);
    d.caption(
      "She clicks Lockpicks. It asks which room, and each room she could pick shows its own chance.",
    );
    await d.click("inplay:Lockpicks");
    await d.away();
    await d.hold(4800);
    d.caption("She clicks a room, and that roll is the one that waits.");
    await d.click("room:C2", { after: 900 });
    await d.away();
    await d.hold(3400);
  },
});
