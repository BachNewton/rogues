import { clip } from "../clip.ts";

export default clip({
  about:
    "Acting: an item and an action dragged onto what they are for, and an attack by two clicks",
  start: {
    example: "Band/full-turn",
    more: [{ op: "forceDice", values: [5, 5] }],
  },
  async play(d) {
    d.caption(
      "Spider's turn. The card pointed at is there to read at once, and the others move aside.",
    );
    await d.hold(1800);
    await d.hover("hand:Crowbar", { after: 1100 });
    await d.hover("hand:Shiv", { after: 1100 });
    await d.hover("hand:Hand Crossbow", { after: 1400 });
    d.caption("An item goes to the cards in play.");
    await d.drag("hand:Hand Crossbow", "motion:inplay:spider", { after: 1200 });
    await d.away();
    await d.hold(1200);
    d.caption(
      "Pick lock is dragged to a room: those it can go to are ringed, and the box has the roll.",
    );
    await d.carry("button:Pick lock", "motion:locks:C2", { after: 2600 });
    await d.page.mouse.up();
    await d.hold(1500);
    d.caption("Let go there, it is done, and the roll waits.");
    await d.hold(1600);
    await d.click("button:Roll", { after: 2800 });
    d.caption("Attack, clicked: it glows, and the guard it can go to is ringed.");
    await d.click("button:Attack", { after: 2600 });
    d.caption("A click on the guard is the attack.");
    await d.click("enemy", { after: 2600 });
    await d.away();
    await d.hold(1200);
  },
});
