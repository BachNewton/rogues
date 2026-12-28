import { clip } from "../clip.ts";

export default clip({
  about: "What a room did rests in the box while the turn goes on: Sudden Portcullis, mid-turn",
  start: {
    example: "Now/rest-reveal-locks",
    drop: 1,
    more: [{ op: "forceDice", values: [6, 5] }],
  },
  async play(d) {
    d.caption("Spider's turn. The room ahead is face down.");
    await d.hold(2400);
    d.caption(
      "They walk in. The box says what the room is once it has turned, and what it did after.",
    );
    await d.click("room:C4");
    await d.click("option:Move", { after: 4600 });
    d.caption(
      "It rests there. No Continue: the turn's own buttons are under it, and Spider can act.",
    );
    await d.away();
    await d.hold(3600);
    d.caption("So they act: a lock, straight away.");
    await d.click("room:C4");
    await d.click("option:Pick a lock", { after: 900 });
    await d.click("button:Roll", { after: 4200 });
    d.caption("Now that roll rests there, in place of the room.");
    await d.away();
    await d.hold(3200);
  },
});
