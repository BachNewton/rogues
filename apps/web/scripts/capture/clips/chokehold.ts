import { clip } from "../clip.ts";

export default clip({
  about:
    "Chokehold with a boost: each card is in the box until it is done there, then in the discard pile",
  start: {
    example: "Now/test-held",
    drop: 2,
    more: [
      { op: "giveCard", rogue: "spider", defId: "skillful" },
      { op: "setGear", rogue: "spider", value: 9 },
      { op: "forceDice", values: [6, 5] },
    ],
  },
  async play(d) {
    d.caption("Spider's turn, with a guard in the room. The discard pile is empty.");
    await d.hold(2400);
    d.caption("Spider plays Chokehold on the guard, then Skillful. Each is a line of the roll.");
    await d.click("hand:Chokehold", { after: 900 });
    await d.click("enemy", { after: 1200 });
    await d.drag("hand:Skillful", "css:.r-now", { after: 1200 });
    await d.away();
    await d.hold(2000);
    d.caption("Roll. Both stay on the roll until it is over. Then Skillful goes to the pile.");
    await d.click("button:Roll", { after: 5200 });
    await d.away();
    await d.hold(3400);
    d.caption("Chokehold still asks a question, so it is beside the box and not in the pile.");
    await d.hold(3400);
    d.caption("Answered, it goes to the pile.");
    await d.key("Enter", { after: 2400 });
    await d.away();
    await d.hold(2400);
  },
});
