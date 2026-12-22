import { clip } from "../clip.ts";

export default clip({
  about: "Locks that come once a room has turned over: the marks swell and settle as they appear",
  slow: 3,
  size: { width: 1280, height: 1100 },
  // Where the room is once the map is dragged down by a row.
  crop: "room:D4",
  start: { example: "Room/sudden-portcullis", drop: 1 },
  async play(d) {
    // The room is above the one the game opens on: the map is dragged down to it first.
    const { mouse } = d.page;
    await mouse.move(730, 300);
    await mouse.down();
    await mouse.move(730, 695, { steps: 6 });
    await mouse.up();
    d.caption(
      "Spider walks into Sudden Portcullis. It turns over, then its locks come: they swell and settle.",
    );
    await d.click("room:C4");
    await d.click("option:Move", { after: 4200 });
  },
});
