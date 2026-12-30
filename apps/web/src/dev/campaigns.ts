/** Made-up campaigns, for the examples of the screens around a game: they come from the server, not the engine. */
import { allRogueDefs } from "@rogues/engine";
import type { Player, RoomSummary, Tale } from "@rogues/server/protocol";
import { STORYBOOK } from "../ui/storybook.ts";
import type { LobbyData } from "../view/Lobby.tsx";

/** The time in every example, so what's said of a day never changes. */
export const NOW = Date.UTC(2026, 11, 22, 18, 0);
const DAY = 24 * 3_600_000;

/** This build's stamp in the examples, and an older build's. */
export const STAMP = "now";
const OLDER = "older";

export const ME = { who: "sam", name: "Sam" };
const ALEX = { who: "alex", name: "Alex" };
const SARAH = { who: "sarah", name: "Sarah" };
const TOM = { who: "tom", name: "Tom" };

function player(person: { who: string; name: string }, seats: string[]): Player {
  return { ...person, id: person.who, seats, chosen: true, build: "" };
}

function campaign(code: string, its: Partial<RoomSummary>): RoomSummary {
  return {
    code,
    stamp: STAMP,
    scenario: "jailbreak",
    round: 1,
    finished: false,
    rogues: ["spider", "lydia"],
    players: [],
    people: [ME],
    lastPlayed: NOW,
    ...its,
  };
}

/** What this device has played: one under way, one finished, one new, and one begun on an older version. */
export const MINE: RoomSummary[] = [
  campaign("K7QM", {
    round: 4,
    rogues: ["whisper", "spider", "lydia", "zara"],
    people: [ME, SARAH],
    lastPlayed: NOW - 3_600_000,
  }),
  campaign("PX2D", {
    stamp: null,
    round: null,
    finished: true,
    rogues: ["zara", "falo", "lydia"],
    people: [ME, ALEX, TOM],
    lastPlayed: NOW - DAY,
  }),
  campaign("8HTR", {
    stamp: OLDER,
    round: 5,
    rogues: ["grav", "spider"],
    lastPlayed: NOW - 3 * DAY,
  }),
  campaign("W3NB", {
    stamp: null,
    scenario: null,
    round: null,
    rogues: [],
    lastPlayed: NOW - 20 * DAY,
  }),
];

/** Thirty of them: far more than there is room for. */
export const MANY: RoomSummary[] = Array.from({ length: 30 }, (_, i) => {
  const like = MINE[i % MINE.length] as RoomSummary;
  return { ...like, code: `T${i}`, lastPlayed: NOW - i * DAY };
});

/** Those someone is in: this player's own in its lobby, one of others', and one others play on an older version. */
const PLAYING: RoomSummary[] = [
  campaign("H2VJ", {
    stamp: null,
    scenario: null,
    round: null,
    rogues: ["spider"],
    players: [player(SARAH, ["spider"])],
    people: [],
  }),
  campaign("RT5C", { round: 3, players: [player(ALEX, ["spider"]), player(TOM, ["lydia"])] }),
  campaign("Q9LD", { stamp: OLDER, round: 5, players: [player(TOM, ["spider", "lydia"])] }),
];

/** All there is to join, and which of them are this player's own. */
export const TO_JOIN: RoomSummary[] = [...PLAYING, ...MINE];
export const OWN: string[] = ["H2VJ", ...[...MINE, ...MANY].map((r) => r.code)];

/** Jailbreak as Sam and Sarah finished it. */
const PLAYED: Tale = {
  scenario: "jailbreak",
  at: Date.UTC(2026, 11, 14, 20, 0),
  rogues: ["spider", "whisper"],
  people: [ME, SARAH],
  done: ["escape", "escape-all", "value-of-life"],
};

const YOU = (...seats: string[]) => ({ id: "sam", you: true, name: "Sam", seats });
const OTHER = (name: string, ...seats: string[]) => ({ id: name, you: false, name, seats });

function lobby(its: Partial<LobbyData>): LobbyData {
  const areas = its.areas ?? [YOU(), OTHER("Sarah")];
  const taken = areas.flatMap((a) => a.seats).length;
  return {
    code: "K7QM",
    copied: false,
    pages: STORYBOOK,
    page: 0,
    bookOpen: false,
    tales: [],
    rogues: allRogueDefs().map((r) => r.id),
    areas,
    closed: taken >= 4,
    ready: taken > 0,
    note: null,
    lifted: null,
    dragged: null,
    hint: null,
    ...its,
  };
}

/** The lobby's cases, and for one of them the page of the storybook it's turning from. */
export const LOBBIES: Record<string, { lobby: LobbyData; turningFrom?: number }> = {
  book: { lobby: lobby({ bookOpen: true }) },
  turning: { lobby: lobby({ bookOpen: true, page: 1 }), turningFrom: 0 },
  "book-warrens": { lobby: lobby({ bookOpen: true, page: 1 }) },
  "page-to-come": { lobby: lobby({ bookOpen: true, page: 2 }) },
  "book-played": { lobby: lobby({ bookOpen: true, tales: [PLAYED] }) },
  pool: { lobby: lobby({}) },
  dragging: {
    lobby: lobby({ dragged: { rogue: "whisper", x: 560, y: 560, over: "area" } }),
  },
  lifted: { lobby: lobby({ lifted: "whisper" }) },
  "putting-back": {
    lobby: lobby({ areas: [YOU("whisper", "lydia"), OTHER("Sarah", "spider")], lifted: "lydia" }),
  },
  full: {
    lobby: lobby({ areas: [YOU("whisper"), OTHER("Sarah", "spider", "lydia", "zara")] }),
  },
  crowd: {
    lobby: lobby({
      areas: [
        YOU("whisper"),
        ...["Sarah", "Tom", "Alex", "Robin", "Kim", "Noor", "Jo"].map((name, i) =>
          i === 1 ? OTHER(name, "zara") : OTHER(name),
        ),
      ],
    }),
  },
};
