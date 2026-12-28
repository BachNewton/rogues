import { clip } from "../clip.ts";

export default clip({
  about: "The last rogue out: two objectives achieved and two lost, then the game is over",
  start: { example: "GameOver/escaped", drop: 1 },
  async play(d) {
    d.caption("GAME OVER: Lydia, the last rogue, walks out. Two achieved, two lost.");
    await d.hold(1600);
    await d.click("room:A4", { after: 300 });
    await d.click("option:Move to Escape", { after: 0 });
    await d.away({ after: 0 });
    await d.hold(6400);
  },
});
