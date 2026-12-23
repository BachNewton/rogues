import { clip } from "../clip.ts";

export default clip({
  about:
    "Holding a game in the list: a click shows no bar, a hold let go early does nothing, a full one asks to delete",
  start: { example: "Now/turn" },
  async play(d) {
    // Games made up for the film: nothing is made, joined or deleted on the server.
    const list = async () => {
      await d.page.evaluate(async () => {
        const load = (path: string) => import(/* @vite-ignore */ path);
        (await load("/src/ui/rooms.ts")).leaveGame();
        (await load("/src/ui/store.ts")).useUi.getState().setTitle("join");
      });
      await d.until("text:PX2D");
    };
    const stamp: string = await d.page.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      return (await load("/src/build.ts")).STAMP;
    });
    const room = (code: string, rogues: string[], round: number, minutes: number) => ({
      code,
      stamp,
      rogues,
      round,
      over: false,
      players: [],
      lastPlayed: Date.now() - minutes * 60_000,
      played: true,
    });
    await d.page.route("**/api/rooms", (route) =>
      route.fulfill({
        json: [
          room("K7QM", ["spider", "lydia"], 3, 4),
          room("PX2D", ["zara", "falo", "lydia"], 1, 95),
        ],
      }),
    );
    // Joining one gets no further than the wait for its room, at the same address: a new one would read as a reload.
    await d.page.evaluate(() => {
      history.pushState = () => {};
      window.WebSocket = class extends EventTarget {
        readyState = 0;
        send() {}
        close() {}
      } as unknown as typeof WebSocket;
    });
    d.caption("The list of games. A click opens one, as ever: no bar shows.");
    await list();
    await d.hold(2200);
    await d.click("button:K7QM", { after: 1800 });
    d.caption("Back at the list, she holds a game down. A bar starts to fill behind it.");
    await list();
    await d.hold(2400);
    await d.press("button:PX2D", 600, { after: 400 });
    d.caption("Let go early, the bar goes back, and nothing happens.");
    await d.hold(2400);
    d.caption("Held to the end: as the bar reaches the far side, it asks to delete the game.");
    await d.hold(1800);
    await d.press("button:PX2D", 1000, { after: 2600 });
  },
});
