import type { Player, RoomSummary } from "@rogues/server/protocol";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeleteGameView, type JoinListData, JoinListView } from "./OnlineMenu.tsx";

const NOW = Date.UTC(2026, 11, 22, 18, 0);

function player(name: string, seats: string[] = []): Player {
  return { id: name, name, seats, chosen: true, build: "" };
}

function room(code: string, stamp: string, players: Player[] = []): RoomSummary {
  return {
    code,
    stamp,
    rogues: ["spider", "lydia"],
    round: 2,
    over: false,
    players,
    lastPlayed: NOW,
    played: true,
  };
}

/** Each row of the list: whether it can be gone to, and whether it has the badge. */
function rows(rooms: RoomSummary[]): { open: boolean; badge: boolean }[] {
  const list: JoinListData = { rooms, updated: NOW, error: null, stamp: "mine", now: NOW };
  const html = renderToStaticMarkup(createElement(JoinListView, { list }));
  return html
    .split("<button")
    .slice(1)
    .map((row) => ({
      open: !row.includes('aria-disabled="true"'),
      badge: row.includes("Outdated"),
    }));
}

describe("the list of games", () => {
  it("closes a game with another stamp, or with none, and says it's outdated", () => {
    const { stamp: _, ...unstamped } = room("PX2D", "");
    expect(rows([room("K7QM", "mine"), room("8HTR", "older"), unstamped as RoomSummary])).toEqual([
      { open: true, badge: false },
      { open: false, badge: true },
      { open: false, badge: true },
    ]);
  });
});

describe("asking before deleting a game", () => {
  const asks = (...players: Player[]) =>
    renderToStaticMarkup(createElement(DeleteGameView, { room: room("K7QM", "mine", players) }));

  it("names the game and who is in it", () => {
    expect(asks()).toContain("Delete K7QM?");
    expect(asks()).toContain("Nobody in it");
    expect(asks(player("Alex", ["spider"]), player("Sarah"))).toContain(
      "Alex as Spider, Sarah spectating",
    );
  });
});
