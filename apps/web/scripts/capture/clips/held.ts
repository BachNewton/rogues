import { clip } from "../clip.ts";

export default clip({
  about:
    "Where a held thing goes is marked with one dashed edge: in play, the map, a room, the box",
  start: {
    example: "Band/odds-after-roll",
    drop: 3,
    more: [
      { op: "giveCard", rogue: "spider", defId: "good-luck-charm" },
      { op: "setGear", rogue: "spider", value: 10 },
      { op: "forceDice", values: [2, 2] },
    ],
  },
  async play(d) {
    d.caption("An item goes into play: its card is lit, and the one place it goes is dashed.");
    await d.click("hand:Good Luck Charm");
    await d.away();
    await d.hold(2600);
    await d.click("css:.r-inplay", { after: 900 });
    d.caption("An event aimed at nothing goes to the map. One click there plays it.");
    await d.click("hand:Hidden Cache");
    await d.away();
    await d.hold(2600);
    await d.click("css:.r-map", { after: 2600 });
    d.caption("Pick lock goes to a room.");
    await d.click("button:Pick lock");
    await d.away();
    await d.hold(2200);
    await d.click("room:B1", { after: 600 });
    await d.click("button:Roll", { after: 3600 });
    d.caption(
      "A failed roll. The card that answers it is dragged to the box, the only place it goes.",
    );
    await d.drag("hand:All According to Plan", "css:.r-now", { after: 2400 });
    await d.away();
    await d.hold(2400);
  },
});
