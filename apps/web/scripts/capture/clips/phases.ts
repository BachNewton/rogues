import { clip } from "../clip.ts";
import { reaches } from "../waits.ts";

export default clip({
  about: "The light on the round's phases going from one to the next, through a threat phase",
  start: { example: "Round/four-threat", drop: 1 },
  async play(d) {
    d.caption("Falo ends the last turn. The light goes to Move, and then the enemies move.");
    await d.hold(2400);
    await d.click("button:End turn", { after: 500 });
    await d.click("button:End anyway?", { after: 0 });
    await reaches(d, "move");
    await reaches(d, "attack");
    d.caption("On to Attack.");
    await reaches(d, "alarm");
    d.caption("Then the Alarm, and it rises as the light gets there.");
    await reaches(d, "encounters");
    d.caption("Then Encounters.");
    await d.hold(2200);
  },
});
