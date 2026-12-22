import type { Player, RoomSummary } from "@rogues/server/protocol";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Deleting } from "../ui/store.ts";
import {
  DeleteGamesView,
  JoinListActions,
  type JoinListData,
  JoinListView,
  outdatedRooms,
} from "./OnlineMenu.tsx";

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

const list = (rooms: RoomSummary[] | null): JoinListData => ({
  rooms,
  updated: NOW,
  error: null,
  stamp: "mine",
  now: NOW,
});

/** What a view says, its tags replaced by a mark between its pieces. */
const words = (html: string) =>
  html
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .split(/<[^>]*>/)
    .filter(Boolean)
    .join("|");

/** Each row's button that goes to the game: whether it can be pressed. */
const joinable = (html: string) =>
  [...html.matchAll(/<button[^>]*r-online-room[^>]*>/g)].map(
    ([tag]) => !tag.includes('aria-disabled="true"'),
  );

describe("the list of games", () => {
  const rooms = [room("K7QM", "mine", [player("Alex", ["spider"])]), room("8HTR", "older")];

  it("dims an out-of-date game, says why, and offers Delete on every row", () => {
    const html = renderToStaticMarkup(createElement(JoinListView, { list: list(rooms) }));
    expect(joinable(html)).toEqual([true, false]);
    expect(words(html).match(/Started on an older version of the game/g)).toHaveLength(1);
    expect(words(html).match(/\|Delete/g)).toHaveLength(2);
  });

  it("counts a game with another stamp, or with none, as out of date", () => {
    const { stamp: _, ...unstamped } = room("PX2D", "");
    const all = [...rooms, unstamped as RoomSummary];
    expect(outdatedRooms(list(all)).map((r) => r.code)).toEqual(["8HTR", "PX2D"]);
    expect(outdatedRooms(list(null))).toEqual([]);
  });

  it("offers to delete the outdated games only while there are any", () => {
    const actions = (all: RoomSummary[] | null) =>
      words(renderToStaticMarkup(createElement(JoinListActions, { list: list(all) })));
    expect(actions(rooms)).toBe("Delete outdated games|Refresh");
    expect(actions(rooms.slice(0, 1))).toBe("Refresh");
    expect(actions(null)).toBe("Refresh");
  });
});

describe("asking before deleting", () => {
  const asks = (deleting: Deleting) =>
    words(renderToStaticMarkup(createElement(DeleteGamesView, { deleting })));

  it("names who is in the game, and says it can't be undone", () => {
    const game = (...players: Player[]) =>
      asks({ kind: "game", room: room("K7QM", "mine", players) });
    expect(game()).toContain("Delete the game K7QM?");
    expect(game()).toContain("This can't be undone.");
    expect(game()).toContain("Nobody is in it.");
    expect(game(player("Alex"))).toContain("Alex is in it now");
    expect(game(player("Alex"), player("Alex"))).toContain("Alex is in it now");
    expect(game(player("Alex"), player("Sarah"))).toContain("Alex & Sarah are in it now");
    expect(game(player(""))).toContain("Someone is in it now");
    expect(game(player(""), player(" "))).toContain("2 players are in it now");
    expect(game(player("Alex"), player(""))).toContain("Alex & one other player are in it now");
  });

  it("says how many outdated games there are, and who is in any of them", () => {
    const text = asks({
      kind: "outdated",
      rooms: [room("8HTR", "older", [player("Tom")]), room("W3NB", "older")],
    });
    expect(text).toContain("Delete 2 outdated games?");
    expect(text).toContain("Tom is in them now");
    expect(asks({ kind: "outdated", rooms: [room("8HTR", "older")] })).toContain(
      "Delete 1 outdated game?",
    );
  });
});
