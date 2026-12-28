import { clip } from "../clip.ts";

export default clip({
  about:
    "The roll's bar: a success, then a boost weighed, a failure, and a rescue weighed and played",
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
    d.caption(
      "Spider picks a lock. Blue is what she brings, locked in. The dice have to fill the gap to the mark at 8.",
    );
    await d.drag("button:Pick lock", "room:B1", { after: 600 });
    await d.away();
    await d.hold(4200);
    d.caption("She rolls 9. The dice fill the bar on, past the mark: Success.");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3000);
    d.caption(
      "Another lock. Pointing at the Good Luck Charm shows, hollow, what it would add, and names it.",
    );
    await d.drag("button:Pick lock", "room:B1", { after: 600 });
    await d.hover("inplay:Good Luck Charm");
    await d.hold(3200);
    d.caption("She leaves it, and rolls 4. The fill stops 2 short of the mark: Failure.");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3200);
    d.caption("Pointing at All According to Plan shows that it would reach the mark, by name.");
    await d.hover("hand:All According to Plan");
    await d.hold(3200);
    d.caption("She plays it. It is locked in on the end, and Failure becomes Success.");
    await d.drag("hand:All According to Plan", "css:.r-now", { after: 2400 });
    await d.away();
    await d.hold(3000);
  },
});
