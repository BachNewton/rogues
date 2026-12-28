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
  about: "The end of a round in which nothing happens: each step, at the pace the game shows it",
  start: { example: "Round/round-two", drop: 2 },
  async play(d) {
    d.caption(
      "Round 1. No enemy is on the map. Spider ends their turn, with actions left, so it asks once more.",
    );
    await d.hold(2600);
    await d.click("button:End turn", { after: 500 });
    await d.click("button:End anyway?", { after: 1400 });
    d.caption("Lydia ends theirs, the last of the round. From here the game moves by itself.");
    await d.hold(2600);
    await d.click("button:End turn", { after: 500 });
    await d.click("button:End anyway?", { after: 0 });
    await says(d, "No enemy moves");
    d.caption("THREAT 1 of 4: MOVE (passes by itself)");
    await says(d, "No enemy attacks");
    d.caption("THREAT 2 of 4: ATTACK (passes by itself)");
    await says(d, "The Alarm rises");
    d.caption("THREAT 3 of 4: ALARM (passes by itself)");
    await says(d, "Spider's encounter");
    d.caption("THREAT 4 of 4: ENCOUNTERS. Spider's card waits for a press.");
    await d.hold(2600);
    await d.click("button:Continue", { after: 0 });
    await says(d, "Lydia's encounter");
    d.caption("THREAT 4 of 4: ENCOUNTERS. Lydia's card waits for a press.");
    await d.hold(2600);
    await d.click("button:Continue", { after: 0 });
    await says(d, "Round 2 begins");
    d.caption("REFRESH, round 2 (passes by itself)");
    await says(d, "Spider's turn");
    d.caption("Spider's turn, round 2.");
    await d.hold(2600);
  },
});
