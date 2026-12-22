import { clip } from "../clip.ts";

export default clip({
  about: "Cards leaving a deck: Crack Under Pressure is failed, and three go to the discard pile",
  start: { example: "Now/step-deck-lost", drop: 1 },
  slow: 4,
  async play(d) {
    d.caption("Spider drew Crack Under Pressure: Need 10, or lose the top 3 cards of the deck.");
    await d.hold(3000);
    d.caption(
      "The roll fails. Three cards leave the deck, face up, one after another, and each count follows.",
    );
    await d.click("button:Roll", { after: 3600 });
    await d.away();
    await d.hold(2000);
  },
});
