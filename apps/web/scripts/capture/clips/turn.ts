import { clip } from "../clip.ts";

export default clip({
  about:
    "A turn's end: an event held up as it's played, a card drawn, End turn asking, the hand-over",
  start: { example: "Band/full-turn" },
  async play(d) {
    d.caption("An event with nothing to aim at: one click picks it up, a second plays it.");
    await d.hold(1500);
    await d.click("hand:Hidden Cache", { after: 1700 });
    await d.click("hand:Hidden Cache", { after: 300 });
    d.caption("It is held up for everyone to read, then goes to the discard pile.");
    await d.hold(3600);
    d.caption("The deck's top card is dragged into the hand to draw it.");
    await d.drag("deck", "motion:hand:spider", { after: 2200 });
    await d.away();
    await d.hold(800);
    d.caption("End turn, with actions left, asks once more.");
    await d.click("button:End turn", { after: 2200 });
    d.caption("Then Lydia's turn: the cards change, and the plate keeps its place.");
    await d.click("button:End anyway?", { after: 600 });
    await d.away();
    await d.hold(3600);
  },
});
