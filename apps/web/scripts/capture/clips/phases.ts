import { clip } from "../clip.ts";
import type { Director } from "../director.ts";

/** Waits for the lit phase in the round strip to be this one. */
const reaches = async (d: Director, phase: string) => {
  await d.page.waitForFunction(
    (id) => document.querySelector(`.r-strip [data-phase="${id}"][data-step="now"]`) !== null,
    phase,
    { polling: "raf" },
  );
};

export default clip({
  about: "The light on the round's phases going from one to the next, through a threat phase",
  start: { example: "Round/four-threat", drop: 1 },
  async play(d) {
    /** Presses Continue, watching each step a while, until the round is at this phase. */
    const until = async (phase: string) => {
      const there = () =>
        d.page.locator(`.r-strip [data-phase="${phase}"][data-step="now"]`).count();
      while ((await there()) === 0) await d.click("button:Continue", { after: 1200 });
    };
    d.caption("Falo ends the last turn. The light goes to Move, and then the enemies move.");
    await d.hold(2400);
    await d.click("button:End turn", { after: 0 });
    await reaches(d, "move");
    await d.hold(2600);
    d.caption("On to Attack.");
    await until("attack");
    await d.hold(1500);
    d.caption("Through the attacks, then the Alarm, and it rises as the light gets there.");
    await until("alarm");
    d.caption("Then Encounters.");
    await reaches(d, "encounters");
    await d.hold(2200);
  },
});
