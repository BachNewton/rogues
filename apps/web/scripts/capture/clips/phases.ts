import { clip } from "../clip.ts";
import type { Director } from "../director.ts";

/** Waits for the lit phase in the round strip to be this one. */
const reaches = async (d: Director, phase: string) => {
  await d.page.waitForFunction(
    (id) => document.querySelector(`.r-strip [data-phase="${id}"][data-step="now"]`) !== null,
    phase,
    // Every step passes by itself, so a phase with many of them takes a while.
    { polling: "raf", timeout: 90_000 },
  );
};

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
