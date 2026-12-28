import { clip } from "../clip.ts";
import type { Director } from "../director.ts";

/** Waits for the "now" box to say this, looking on every frame so the caption changes with it. */
const says = async (d: Director, text: string) => {
  await d.page.waitForFunction(
    (t) => document.querySelector(".r-now")?.textContent?.includes(t),
    text,
    { polling: "raf" },
  );
};

export default clip({
  about: "The end of a round with an enemy and Varick's arrival: what passes by itself, what waits",
  start: {
    example: "Now/step-enemy-attacks",
    drop: 1,
    more: [{ op: "setAlarm", value: 9 }],
  },
  async play(d) {
    d.caption("Lydia ends the round's last turn, with the Alarm at 9 and a guard next door.");
    await d.hold(2800);
    await d.click("button:End turn", { after: 500 });
    await d.click("button:End anyway?", { after: 0 });
    await d.away();
    await says(d, "moves to");
    d.caption("The guard moves, on a timer: there is nothing to press.");
    await says(d, "attacks Spider");
    d.caption("It attacks Spider. By itself.");
    await says(d, "attacks Lydia");
    d.caption("It attacks Lydia. By itself.");
    await says(d, "The Alarm rises");
    d.caption("The Alarm rises to its threshold. By itself.");
    await says(d, "Varick, the Prison Warden");
    d.caption("What that brought in waits, for Spider: they draw the first encounter.");
    await d.hold(4200);
    await d.click("button:Continue", { after: 0 });
    await d.away();
    await says(d, "Spider's encounter");
    d.caption("Spider's encounter waits for Spider.");
    await d.hold(3600);
    await d.click("button:Continue", { after: 0 });
    await d.away();
    await says(d, "Lydia's encounter");
    d.caption("Lydia's waits for Lydia.");
    await d.hold(3600);
    await d.click("button:Continue", { after: 0 });
    await d.away();
    await says(d, "Round 2 begins");
    d.caption("Refresh. By itself.");
    await says(d, "actions left");
    d.caption("Spider's turn.");
    await d.hold(2200);
  },
});
