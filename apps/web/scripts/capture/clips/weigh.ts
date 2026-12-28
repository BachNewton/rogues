import { clip } from "../clip.ts";

export default clip({
  about:
    "Weighing a turn: the box shows the roll of whatever is pointed at, and the last result comes back",
  start: { example: "Band/odds-turn", drop: 0, more: [{ op: "forceDice", values: [5, 3] }] },
  async play(d) {
    d.caption("Spider picks a lock. Its result stays in the box while the turn goes on.");
    await d.drag("button:Pick lock", "room:B1", { after: 600 });
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(2200);
    d.caption(
      "She picks up Attack, and points at the guard: the box shows that roll. She has chosen nothing yet.",
    );
    await d.click("button:Attack");
    await d.hover("enemy");
    await d.hold(2600);
    d.caption("Sneak goes on herself, so picking it up is enough to see its roll.");
    await d.key("Escape", { after: 300 });
    await d.click("button:Sneak");
    await d.hold(2400);
    d.caption("Put down, the last result comes back.");
    await d.key("Escape", { after: 300 });
    await d.away();
    await d.hold(2400);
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
