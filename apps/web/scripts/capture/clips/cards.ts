import { clip } from "../clip.ts";

export default clip({
  about: "How cards move: drawn, played, put in play and scrapped, each shown again 4× slower",
  start: { example: "Band/odds-boosts", drop: 2 },
  slow: 4,
  async play(d) {
    d.caption("Spider's turn, with four actions and 10 gear.");
    await d.hold(1500);
    d.caption("Draw a card: click the deck, and again.");
    await d.click("deck", { after: 300 });
    await d.click("deck", { after: 1500 });
    d.caption("Play an action card: it is held up to read, then goes to the discard pile.");
    await d.click("hand:Hidden Cache");
    await d.click("hand:Hidden Cache", { after: 1500 });
    d.caption("Play an item: it joins the cards in play.");
    await d.drag("hand:Crowbar", "css:.r-inplay", { after: 1500 });
    d.caption("Scrap a card: drag it to the discard pile.");
    await d.drag("hand:Shiv", "discard", { after: 1500 });
  },
});
