import { clip } from "../clip.ts";

export default clip({
  about: "The objectives and the log: two panels that open in the same place at the top left",
  start: { example: "Objectives/late" },
  async play(d) {
    d.caption(
      "Late in a game. The objectives are at the top left, with the log button under them.",
    );
    await d.hold(2600);
    d.caption("Click the objectives: the panel slides open.");
    await d.click("button:the objectives", { after: 300 });
    await d.away();
    await d.hold(3600);
    d.caption("Click them again: it slides shut.");
    await d.click("button:the objectives", { after: 300 });
    await d.away();
    await d.hold(2200);
    d.caption("Click the log button: the log opens in the same place.");
    await d.click("button:the log", { after: 300 });
    await d.away();
    await d.hold(3200);
    d.caption("With the log open, click the objectives: the two swap.");
    await d.click("button:the objectives", { after: 300 });
    await d.away();
    await d.hold(3200);
    d.caption("Press O: the panel closes.");
    await d.key("o");
    await d.hold(2400);
  },
});
