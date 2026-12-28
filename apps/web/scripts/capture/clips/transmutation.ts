import { clip } from "../clip.ts";

export default clip({
  about: "Transmutation: its gear now, its test at the end of the turn, and what a failure takes",
  start: {
    example: "Now/owed-turn",
    drop: 1,
    more: [{ op: "forceDice", values: [1, 2] }],
  },
  async play(d) {
    d.caption("Grav's turn, with 5 gear.");
    await d.hold(2400);
    d.caption("Grav plays Transmutation for 1 and gains 5 at once: 9 gear. No roll yet.");
    await d.click("hand:Transmutation", { after: 500 });
    await d.click("hand:Transmutation", { after: 1600 });
    await d.away();
    await d.hold(3000);
    d.caption("The test is still to come. A mark on Grav's plate and in the strip says so.");
    await d.hover("rogue:grav");
    await d.hold(4200);
    await d.away();
    d.caption("Grav ends the turn, and the test is due.");
    await d.click("button:End turn", { after: 500 });
    await d.click("button:End anyway?", { after: 1200 });
    await d.away();
    await d.hold(3600);
    d.caption("It fails: Grav loses 5 gear, and is left with 4.");
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(3800);
  },
});
