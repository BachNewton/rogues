import { clip } from "../clip.ts";

export default clip({
  about: "Odds: a test that can be rolled two ways shows each way's chance",
  start: { example: "Now/choice-odds", drop: 1, more: [{ op: "forceDice", values: [4, 4] }] },
  async play(d) {
    d.caption(
      "Zara's turn, in Barlo's Cell. Convincing Barlo can be rolled with Will or with Might.",
    );
    await d.hold(3000);
    d.caption("She clicks the room. The option shows the range of its two answers.");
    await d.click("room:A1");
    await d.hold(4000);
    d.caption("She clicks it. It asks Will or Might, and each button shows its own chance.");
    await d.click("option:Convince");
    await d.away();
    await d.hold(4500);
    d.caption("She picks Might, and that roll is the one that waits.");
    await d.click("button:Might", { after: 900 });
    await d.away();
    await d.hold(3200);
  },
});
