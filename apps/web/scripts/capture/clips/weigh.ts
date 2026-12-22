import { clip } from "../clip.ts";

export default clip({
  about:
    "Weighing a turn: the box shows the roll of whatever is pointed at, and the last result comes back",
  start: { example: "Band/odds-turn", drop: 0, more: [{ op: "forceDice", values: [5, 3] }] },
  async play(d) {
    d.caption("Spider picks a lock. Its result stays in the box while the turn goes on.");
    await d.click("room:B1");
    await d.click("option:Pick a lock");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(2200);
    d.caption("She opens the room's menu. Each option says what it rolls, with no odds.");
    await d.click("room:B1");
    await d.hold(2600);
    d.caption("Pointing at one shows its roll in the box. She has chosen nothing yet.");
    await d.hover("option:Attack");
    await d.hold(2600);
    await d.hover("option:Sneak");
    await d.hold(2400);
    d.caption("Off the menu, the last result comes back.");
    await d.away();
    await d.hold(2400);
    await d.key("Backspace", { after: 300 });
    d.caption("A card that would lead to a roll does the same: Lockpicks, then the Shiv.");
    await d.hover("inplay:Lockpicks");
    await d.hold(2400);
    await d.hover("inplay:Shiv");
    await d.hold(2400);
    d.caption("Away from the cards, the result is there again.");
    await d.away();
    await d.hold(2400);
  },
});
