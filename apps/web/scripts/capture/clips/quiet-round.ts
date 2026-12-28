import { clip } from "../clip.ts";
import { reaches } from "../waits.ts";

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
    await d.away();
    await reaches(d, "move");
    d.caption("MOVE and ATTACK pass by themselves. There is nothing to say, so there is no box.");
    await reaches(d, "alarm");
    d.caption("ALARM. It rises, by itself.");
    await reaches(d, "encounters");
    d.caption("ENCOUNTERS. Spider's card waits for a press.");
    await d.hold(4600);
    await d.click("button:Continue", { after: 0 });
    d.caption("Lydia's card waits for a press.");
    await d.away();
    await d.hold(4600);
    await d.click("button:Continue", { after: 0 });
    d.caption("REFRESH, round 2, by itself.");
    await d.away();
    await reaches(d, "turns");
    d.caption("Spider's turn, round 2.");
    await d.hold(2600);
  },
});
