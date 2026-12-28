import { clip } from "../clip.ts";

export default clip({
  about: "Lure: an enemy drawn into the room, and nobody it keeps there can leave",
  start: { example: "Room/kept", drop: 2 },
  async play(d) {
    d.caption("Lydia's turn. A guard is in the open room next door, and Lure is in her hand.");
    await d.hold(3000);
    d.caption("She picks up Lure. Everywhere it can go is lit: the guard next door is one.");
    await d.click("hand:Lure", { after: 600 });
    await d.away();
    await d.hold(3200);
    d.caption("She clicks the guard, and it comes to her room.");
    await d.click("enemy", { after: 1800 });
    await d.away();
    await d.hold(2200);
    d.caption("The anchor marks the room, and Lydia: Lure keeps her and every enemy there.");
    await d.hover("details:rogue:lydia");
    await d.hold(4200);
    d.caption(
      "The room next door is open, but she can't move there: it is chained, and its card says why.",
    );
    await d.click("rogue:lydia", { after: 1600 });
    await d.key("Escape");
    await d.hover("css:.r-room[data-motion='room:B2'] .r-room-top");
    await d.hold(4200);
  },
});
