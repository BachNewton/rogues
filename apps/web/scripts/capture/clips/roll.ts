import { clip } from "../clip.ts";

export default clip({
  about: "Three rolls: a success, then a boost weighed, a failure, and a rescue weighed and played",
  start: {
    example: "Band/odds-after-roll",
    drop: 3,
    more: [
      { op: "giveCard", rogue: "spider", defId: "good-luck-charm" },
      { op: "setGear", rogue: "spider", value: 10 },
      { op: "forceDice", values: [5, 4, 2, 2] },
    ],
  },
  async play(d) {
    await d.drag("hand:Good Luck Charm", "css:.r-inplay", { after: 900 });
    d.caption("Spider picks a lock. They need 8, and add 2 to the dice.");
    await d.drag("button:Pick lock", "room:B1", { after: 600 });
    await d.away();
    await d.hold(4200);
    d.caption("The dice first: 9. Then the 2 goes on: Success.");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3000);
    d.caption(
      "Another lock. Pointing at the Good Luck Charm shows what it would add, and the chance then.",
    );
    await d.drag("button:Pick lock", "room:B1", { after: 600 });
    await d.hover("inplay:Good Luck Charm");
    await d.hold(3200);
    d.caption("They leave it, and roll 4. With the 2 it is 6: Failure.");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3200);
    d.caption("Pointing at All According to Plan shows that it would be enough.");
    await d.hover("hand:All According to Plan");
    await d.hold(3200);
    d.caption("They play it. It goes onto the total, and Failure becomes Success.");
    await d.drag("hand:All According to Plan", "css:.r-now", { after: 2400 });
    await d.away();
    await d.hold(3000);
  },
});
