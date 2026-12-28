import { clip } from "../clip.ts";

export default clip({
  about: "An objective lost: its card is ripped in two and tossed aside",
  start: { example: "Now/result-objective-lost", drop: 1 },
  async play(d) {
    d.caption("LOST: Spider kills an Imperial Official, so the Value of Life card is ripped up.");
    await d.hold(1600);
    await d.click("button:Roll", { after: 0 });
    await d.away({ after: 0 });
    await d.hold(5600);
  },
});
