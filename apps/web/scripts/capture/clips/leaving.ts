import { clip } from "../clip.ts";

export default clip({
  about: "A rogue walks out of a room on an enemy: it attacks them, and then they go",
  start: { example: "Now/step-attack-leaving", drop: 1 },
  async play(d) {
    d.caption("Spider's turn, with a guard in the room. They are not hidden.");
    await d.hold(2400);
    d.caption("They leave. The guard attacks first, and only then do they go.");
    await d.drag("rogue:spider", "room:B2", { after: 0 });
    await d.away();
    await d.hold(5200);
  },
});
