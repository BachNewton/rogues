import { clip } from "../clip.ts";
import { stands } from "../waits.ts";

export default clip({
  about: "The encounters: their deck comes on, each card is pulled from it, and it goes",
  start: { example: "Now/round-to-play" },
  async play(d) {
    d.caption("Turns end. As the round reaches Encounters, the encounter deck comes down.");
    for (const after of [1900, 0]) {
      await d.click("button:End turn", { after: 400 });
      await d.click("button:End anyway?", { after });
    }
    await d.away();
    await stands(d, "Hail of Arrows");
    d.caption("Spider's card is pulled from it and turns over. The deck slips behind it.");
    await d.hold(3400);
    d.caption("It asks for a roll, which falls short.");
    await d.click("button:Roll", { after: 0 });
    await d.away();
    await d.hold(5000);
    d.caption("Lydia's card is pulled, and the guard lands on the map.");
    await d.click("button:Continue", { after: 0 });
    await d.away();
    await stands(d, "Imperial Guard");
    await d.hold(4200);
    d.caption("Encounters are over: the deck goes back up.");
    await d.click("button:Continue", { after: 0 });
    await d.away();
    await d.hold(3200);
  },
});
