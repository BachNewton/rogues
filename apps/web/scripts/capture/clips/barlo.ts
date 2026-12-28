import { clip } from "../clip.ts";

export default clip({
  about: "A test that can be rolled two ways: both rolls are in the box before either is chosen",
  start: { example: "Now/choice-odds", drop: 1, more: [{ op: "forceDice", values: [4, 4] }] },
  async play(d) {
    d.caption(
      "Zara's turn, in Barlo's Cell. Convincing Barlo can be rolled with Will or with Might.",
    );
    await d.hold(3000);
    d.caption("Pointing at the room's action shows both rolls in the box, one under the other.");
    await d.hover("css:.r-room-action[data-ready='true']");
    await d.hold(4000);
    d.caption("She clicks it. The box asks which, and each button has its own chance.");
    await d.click("css:.r-room-action[data-ready='true']");
    await d.away();
    await d.hold(3200);
    d.caption("Pointing at Might shows its roll. She picks it, and that is the one that waits.");
    await d.hover("button:Might");
    await d.hold(2400);
    await d.click("button:Might", { after: 900 });
    await d.away();
    await d.hold(3200);
  },
});
