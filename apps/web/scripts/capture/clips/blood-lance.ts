import { clip } from "../clip.ts";

export default clip({
  about: "A Spell: its roll waits with nothing done, then its damage lands, and then the dice do",
  start: {
    example: "Now/spell-waiting",
    drop: 2,
    more: [{ op: "forceDice", values: [1, 2] }],
  },
  async play(d) {
    d.caption("Whisper's turn, with Varick in the room. Varick has 8 health, Whisper has 7.");
    await d.hold(3000);
    d.caption("Whisper plays Blood Lance and picks Varick.");
    await d.click("hand:Blood Lance", { after: 900 });
    await d.click("enemy", { after: 900 });
    await d.away();
    d.caption(
      "The roll waits. Nothing has happened: Varick is unhurt, and the box says what will come of it. Back would take it all back.",
    );
    await d.hold(5200);
    d.caption("Roll: first Varick takes 2 damage, then the dice land. They fail.");
    await d.click("button:Roll", { after: 2600 });
    await d.away();
    await d.hold(2600);
    d.caption("The failure costs Whisper 1 health. The 2 damage to Varick stays.");
    await d.hold(3600);
  },
});
