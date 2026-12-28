import { clip } from "../clip.ts";

export default clip({
  about:
    "Holding a campaign in the list: a click shows no bar, a hold let go early does nothing, a full one asks to delete",
  start: { example: "Now/turn" },
  async play(d) {
    // Campaigns made up for the film: nothing is made, joined or deleted on the server.
    const list = async () => {
      await d.page.evaluate(async () => {
        const load = (path: string) => import(/* @vite-ignore */ path);
        (await load("/src/ui/rooms.ts")).leaveGame();
        (await load("/src/ui/store.ts")).useUi.getState().setTitle("join");
      });
      await d.until("text:Sarah and you");
    };
    const stamp: string = await d.page.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      return (await load("/src/build.ts")).STAMP;
    });
    const me = await d.page.evaluate(async () => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const device = await load("/src/net/device.ts");
      device.rememberCampaign("K7QM", ["spider"]);
      device.rememberCampaign("PX2D", ["zara"]);
      return { who: device.deviceId() as string, name: "Alex" };
    });
    const room = (code: string, sarah: boolean, rogues: string[], round: number) => ({
      code,
      stamp,
      scenario: "jailbreak",
      round,
      finished: false,
      rogues,
      players: [],
      people: sarah ? [{ who: "sarah", name: "Sarah" }, me] : [me],
      lastPlayed: Date.now(),
    });
    await d.page.route("**/api/rooms?codes=*", (route) =>
      route.fulfill({
        json: [
          room("K7QM", false, ["spider", "lydia"], 3),
          room("PX2D", true, ["zara", "falo", "lydia"], 1),
        ],
      }),
    );
    // Opening one gets no further than the wait for its room, at the same address: a new one would read as a reload.
    await d.page.evaluate(() => {
      history.pushState = () => {};
      window.WebSocket = class extends EventTarget {
        readyState = 0;
        send() {}
        close() {}
      } as unknown as typeof WebSocket;
    });
    d.caption("The campaigns to join. A click opens one, as ever: no bar shows.");
    await list();
    await d.hold(2200);
    await d.click("button:Only you", { after: 1800 });
    d.caption("Back at the list, she holds a campaign down. A bar starts to fill behind it.");
    await list();
    await d.hold(2400);
    await d.press("button:Sarah and you", 600, { after: 400 });
    d.caption("Let go early, the bar goes back, and nothing happens.");
    await d.hold(2400);
    d.caption("Held to the end: as the bar reaches the far side, it asks to delete the campaign.");
    await d.hold(1800);
    await d.press("button:Sarah and you", 1000, { after: 2600 });
  },
});
