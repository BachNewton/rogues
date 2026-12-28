import { clip } from "../clip.ts";

export default clip({
  about: "An objective achieved: a sticker is slapped on its card, and it is tossed aside",
  start: { example: "GameOver/escaped", drop: 2 },
  async play(d) {
    d.caption("ACHIEVED: Spider walks out, so the Escape card gets its sticker.");
    await d.hold(1600);
    await d.click("room:A4", { after: 300 });
    await d.click("option:Move to Escape", { after: 0 });
    await d.away({ after: 0 });
    await d.hold(5200);
  },
});
