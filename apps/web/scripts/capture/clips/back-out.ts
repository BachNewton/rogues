import { clip } from "../clip.ts";

export default clip({
  about: "Backing out: what an action costs is held until the roll, and comes back before it",
  start: { example: "Band/held", drop: 2, more: [{ op: "forceDice", values: [5, 4] }] },
  async play(d) {
    d.caption("Spider's turn: 4 actions and 5 gear. Chokehold is in her hand.");
    await d.hold(2600);
    d.caption(
      "She plays it. An action and 1 gear are marked as held, not taken, and so is the card.",
    );
    await d.click("hand:Chokehold", { after: 900 });
    await d.away();
    await d.hold(4200);
    d.caption("She clicks the guard. The roll waits, and everything is still only held.");
    await d.click("enemy", { after: 900 });
    await d.away();
    await d.hold(3600);
    d.caption("She presses Back. The card, the action and the gear all come back.");
    await d.click("button:Back", { after: 1200 });
    await d.away();
    await d.hold(3200);
    d.caption("She chooses it again, and the guard again.");
    await d.click("hand:Chokehold", { after: 900 });
    await d.click("enemy", { after: 900 });
    await d.hold(1800);
    d.caption("She rolls. Now it is spent: the card is discarded, and Back is gone.");
    await d.click("button:Roll", { after: 1500 });
    await d.away();
    await d.hold(3600);
  },
});
