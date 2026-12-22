import { clip } from "../clip.ts";

export default clip({
  about: "Odds: a card played after a failed roll says what it would do",
  start: { example: "Band/odds-after-roll", drop: 2 },
  async play(d) {
    d.caption(
      "Spider's turn. All According to Plan is in her hand: it adds 2 to a roll after the dice.",
    );
    await d.hold(3200);
    d.caption("She picks a lock. The card can't be played yet: there is no result to change.");
    await d.click("room:B1");
    await d.click("option:Pick a lock");
    await d.away();
    await d.hold(3400);
    d.caption(
      "She rolls 2 short. The card lights up and says what playing it would do: the roll would succeed.",
    );
    await d.click("button:Roll", { after: 1800 });
    await d.away();
    await d.hold(5000);
    d.caption("She plays it, and the lock opens.");
    await d.click("hand:All According to Plan", { after: 1500 });
    await d.hold(3200);
  },
});
