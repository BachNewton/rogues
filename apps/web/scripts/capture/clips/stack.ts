import { clip } from "../clip.ts";

export default clip({
  about:
    "A crowded room, where identical enemies share a token: one joins the stack, and one falls out of another",
  slow: 3,
  crop: "room:B1",
  start: {
    example: "Room/stacked-enemies",
    more: [
      { op: "giveCard", rogue: "spider", defId: "lure" },
      { op: "setGear", rogue: "spider", value: 10 },
      { op: "reveal", cell: "B2" },
      { op: "spawnEnemy", defId: "imperial-guard", cell: "B2" },
      { op: "forceDice", values: [6, 6] },
    ],
  },
  async play(d) {
    d.caption("Three Guards share a token. Spider lures a fourth in: it joins them.");
    await d.click("hand:Lure", { after: 600 });
    await d.click("enemy #4", { after: 2000 });
    d.caption("She attacks one of the two Officials, and it falls out of their stack.");
    await d.click("room:B1");
    await d.click("option:Attack Imperial Official", { after: 600 });
    await d.click("button:Roll", { after: 3500 });
  },
});
