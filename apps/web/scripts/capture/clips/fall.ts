import { clip } from "../clip.ts";

export default clip({
  about:
    "An enemy defeated with others in its room: its token falls, and only then does the row close up",
  slow: 4,
  crop: "room:B1",
  start: {
    example: "Now/turn",
    more: [
      { op: "spawnEnemy", defId: "imperial-guard", cell: "B1" },
      { op: "spawnEnemy", defId: "shadow-servitor", cell: "B1" },
      { op: "spawnEnemy", defId: "imperial-official", cell: "B1" },
      { op: "forceDice", values: [6, 6] },
    ],
  },
  async play(d) {
    d.caption("Spider attacks the Imperial Official, at the end of the row. It has 1 health left.");
    await d.hold(1500);
    await d.click("room:B1");
    await d.click("option:Attack Imperial Official", { after: 600 });
    d.caption("It falls, all the way. Only then do the other two close up.");
    await d.click("button:Roll", { after: 4200 });
  },
});
