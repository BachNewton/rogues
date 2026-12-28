import type { Player, RoomSummary } from "@rogues/server/protocol";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CampaignListView, DeleteCampaignView, howFar, lastPlayed } from "./Campaigns.tsx";
import { playedBy } from "./People.ts";

const NOW = new Date(2026, 11, 22, 18, 0).getTime();
const ME = { who: "me", name: "Sam" };

function room(its: Partial<RoomSummary> = {}): RoomSummary {
  return {
    code: "K7QM",
    stamp: "mine",
    scenario: "jailbreak",
    round: 2,
    finished: false,
    rogues: ["spider"],
    players: [],
    people: [ME],
    lastPlayed: NOW,
    ...its,
  };
}

const sarah: Player = {
  id: "s",
  who: "s",
  name: "Sarah",
  seats: ["spider"],
  chosen: true,
  build: "",
};

describe("who a campaign was played by", () => {
  it("names the others, and this player as you, by their device or their name", () => {
    const alex = { who: "a", name: "Alex" };
    expect(playedBy([ME], ME)).toBe("Only you");
    expect(playedBy([], ME)).toBe("Only you");
    expect(playedBy([ME, sarah], ME)).toBe("Sarah and you");
    expect(playedBy([alex, { who: "phone", name: "Sam" }, sarah], ME)).toBe("Alex, Sarah and you");
    expect(playedBy([alex, sarah], ME)).toBe("Alex and Sarah");
    expect(playedBy([{ who: "x", name: " " }, ME], ME)).toBe("Someone and you");
  });
});

describe("when and how far", () => {
  it("says the day as people do", () => {
    const ago = (days: number) => lastPlayed(new Date(2026, 11, 22 - days, 23, 0).getTime(), NOW);
    expect([0, 1, 3].map(ago)).toEqual(["Today", "Yesterday", "Saturday"]);
    expect(ago(8)).toBe("14 Dec");
    expect(ago(365)).toBe("22 Dec 2025");
  });

  it("says the round, or that it's finished, not started, or has to start over", () => {
    const far = (its: Partial<RoomSummary>) => howFar(room(its), "mine");
    expect(far({})).toBe("Round 2");
    expect(far({ stamp: "older" })).toBe("Has to start over");
    expect(far({ stamp: null, round: null, finished: true })).toBe("Finished");
    expect(far({ stamp: null, round: null })).toBe("Not started");
    expect(far({ players: [sarah] })).toBe("Round 2");
    expect(far({ stamp: "older", players: [sarah] })).toBe("On another version");
    expect(far({ stamp: null, round: null, finished: true, players: [sarah] })).toBe(
      "In the lobby",
    );
  });
});

describe("a row of the list", () => {
  /** The list with one campaign in it, as it's drawn. */
  function row(mine: boolean, its: Partial<RoomSummary>): string {
    const rooms = [room(its)];
    const list = {
      rooms,
      mine: mine ? ["K7QM"] : [],
      error: null,
      stamp: "mine",
      now: NOW,
      me: ME,
    };
    return renderToStaticMarkup(createElement(CampaignListView, { list }));
  }
  const shut = (html: string) => html.includes('aria-disabled="true"');

  it("names whoever is in a campaign, and this player too in their own", () => {
    expect(row(false, { people: [], players: [sarah] })).toContain(">Sarah<");
    expect(row(true, { people: [], players: [sarah] })).toContain(">Sarah and you<");
    expect(row(true, {})).toContain(">Only you<");
  });

  it("says it's being played now, or when it last was", () => {
    expect(row(true, { players: [sarah] })).toContain("Playing now");
    expect(row(true, {})).toContain("Today");
  });

  it("is there for a campaign with a rogue this version doesn't have", () => {
    expect(row(true, { rogues: ["spider", "renamed"] })).toContain(
      'aria-label="Spider and renamed"',
    );
  });

  it("can't be pressed when others play it on another version, unless it's the player's own", () => {
    expect(shut(row(false, { stamp: "older", players: [sarah] }))).toBe(true);
    expect(shut(row(true, { stamp: "older", players: [sarah] }))).toBe(false);
    expect(shut(row(true, { stamp: "older" }))).toBe(false);
    expect(shut(row(false, { players: [sarah] }))).toBe(false);
    expect(shut(row(false, { stamp: null, round: null, players: [sarah] }))).toBe(false);
  });
});

describe("asking before deleting a campaign", () => {
  it("says whose it is, and who is playing now", () => {
    const asks = (its: Partial<RoomSummary>) =>
      renderToStaticMarkup(createElement(DeleteCampaignView, { room: room(its), me: ME }));
    expect(asks({ people: [ME, sarah] })).toContain("Sarah and you");
    expect(asks({})).not.toContain("Playing now");
    expect(asks({ players: [sarah] })).toContain("Playing now: Sarah");
  });
});
