/** Which event is heard as which sound, and when: planned from the same events as the motions. */
import { type Game, type GameEvent, heldCosts } from "@rogues/engine";
import { describe, expect, it } from "vitest";
import {
  newGame,
  onlyAnswer,
  passWindows,
  pending,
} from "../../../../packages/engine/src/testing.ts";
import { pose } from "../view/diceThrow.ts";
import { CARD_FIRST_MS, DECK_MS, MOTION_MS, plan } from "./motions.ts";
import { ROLL_MS } from "./rollPlay.ts";
import {
  DICE_TOUCH_MS,
  EQUIP_LEAD_MS,
  FALL_AFTER_MS,
  LOCK_APART_MS,
  type SoundName,
  type Sounds,
  soundsOf,
} from "./sounds.ts";

function recorded(): Game {
  const game = newGame({});
  game.record = true;
  return game;
}

/** What the screen would sound like as it shows what a few commands logged. */
function heard(game: Game, act: () => void): Sounds {
  const from = game.state.log.length;
  const was = heldCosts(game);
  act();
  const events = game.state.log.slice(from);
  return soundsOf(events, plan(events, game.state, { was, now: heldCosts(game) }), game.state);
}

/** The same, for events as given. */
function heardOf(game: Game, events: GameEvent[]): Sounds {
  return soundsOf(events, plan(events, game.state), game.state);
}

const names = ({ cues }: Sounds): SoundName[] => cues.map((c) => c.sound);

function play(game: Game, defId: string, kind = "play"): void {
  const option = pending(game).options.find(
    (o) => o.kind === kind && o.card !== undefined && game.state.cards[o.card]?.defId === defId,
  );
  if (!option) throw new Error(`No ${kind} for ${defId}`);
  game.choose("spider", option.id);
}

function guard(game: Game) {
  game.debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
  const enemy = game.state.enemies[0];
  if (!enemy) throw new Error("No enemy");
  return enemy;
}

describe("a card", () => {
  it("drawn is heard as it leaves its deck", () => {
    const game = recorded();
    const sounds = heard(game, () => game.choose("spider", "draw"));
    expect(sounds.cues).toEqual([{ sound: "draw", at: 0, pitch: 0 }]);
  });

  it("that is an item is heard as it lands in play", () => {
    const game = recorded();
    game.debug({ op: "setGear", rogue: "spider", value: 10 });
    const sounds = heard(game, () => play(game, "crowbar"));
    expect(sounds.cues).toEqual([{ sound: "equip", at: MOTION_MS.card - EQUIP_LEAD_MS, pitch: 0 }]);
  });

  it("pulled from the encounter deck is heard as it comes out from behind the last", () => {
    const game = recorded();
    const card = game.state.encounterDeck[0] ?? 0;
    const events: GameEvent[] = [
      {
        type: "cardMoved",
        card,
        from: { kind: "encounterDeck" },
        to: { kind: "resolving" },
      },
    ];
    const pulled = plan(events, game.state, undefined, { was: "encounters", now: "encounters" });
    expect(soundsOf(events, pulled, game.state).cues).toEqual([
      { sound: "draw", at: DECK_MS.out, pitch: 0 },
    ]);
  });

  it("going to a discard pile makes no sound", () => {
    const game = recorded();
    expect(names(heard(game, () => play(game, "shiv", "scrap")))).toEqual([]);
  });
});

describe("locks", () => {
  it("coming off together are heard one after another", () => {
    const sounds = heardOf(recorded(), [{ type: "locks", cell: "B1", change: -3 }]);
    expect(sounds.cues).toEqual(
      [0, 1, 2].map((i) => ({ sound: "lock", at: i * LOCK_APART_MS, pitch: 0 })),
    );
  });

  it("coming off two rooms at once are heard one after another too", () => {
    const sounds = heardOf(recorded(), [
      { type: "locks", cell: "B1", change: -1 },
      { type: "locks", cell: "B2", change: -1 },
    ]);
    expect(sounds.cues.map((c) => c.at)).toEqual([0, LOCK_APART_MS]);
  });

  it("added make no sound", () => {
    expect(names(heardOf(recorded(), [{ type: "locks", cell: "B1", change: 2 }]))).toEqual([]);
  });
});

describe("a rogue", () => {
  it("moving is heard, and an enemy moving isn't", () => {
    const game = recorded();
    const { uid } = guard(game);
    expect(
      names(heardOf(game, [{ type: "moved", rogue: "spider", from: "A1", to: "B1" }])),
    ).toEqual(["move"]);
    expect(
      names(heardOf(game, [{ type: "enemyMoved", enemy: uid, from: "A1", to: "B1" }])),
    ).toEqual([]);
  });

  it("struck is heard as the blow lands, once the enemy has been seen and has reached them", () => {
    const game = recorded();
    const { uid } = guard(game);
    const sounds = heardOf(game, [
      { type: "enemyAttacked", enemy: uid, rogue: "spider" },
      { type: "damage", rogue: "spider", amount: 1, source: "enemy" },
    ]);
    const at = CARD_FIRST_MS.brought + MOTION_MS.strike;
    expect(sounds.cues).toEqual([{ sound: "rogueHurt", at, pitch: 0 }]);
  });

  it("whose damage was prevented isn't hurt", () => {
    expect(names(heardOf(recorded(), [{ type: "damagePrevented", rogue: "spider" }]))).toEqual([]);
  });
});

describe("an enemy", () => {
  const goes = (uid: number, how: GameEvent[]): GameEvent[] => [
    ...how,
    {
      type: "cardMoved",
      card: uid,
      from: { kind: "enemies", cell: "B1" },
      to: { kind: "encounterDiscard" },
    },
  ];

  it("hit, killed, spared or only discarded each sounds as what happened", () => {
    const game = recorded();
    const { uid } = guard(game);
    const hit: GameEvent = { type: "enemyDamaged", enemy: uid, amount: 1 };
    expect(names(heardOf(game, [hit]))).toEqual(["enemyHit"]);
    const killed = goes(uid, [hit, { type: "enemyDefeated", enemy: uid, killed: true }]);
    expect(heardOf(game, killed).cues).toEqual([
      { sound: "enemyHit", at: 0, pitch: 0 },
      { sound: "enemyKilled", at: FALL_AFTER_MS, pitch: 0 },
    ]);
    const spared = goes(uid, [hit, { type: "enemyDefeated", enemy: uid, killed: false }]);
    expect(names(heardOf(game, spared))).toEqual(["enemyHit"]);
    const discarded = goes(uid, [{ type: "enemyDiscarded", enemy: uid }]);
    expect(names(heardOf(game, discarded))).toEqual([]);
  });

  /** A game with a weapon in play and a guard to use it on, and what an attack with it, or with none, sounds like once its dice have been heard. */
  function armed(weapon: string, dice: number[]) {
    const game = newGame({ dice });
    game.record = true;
    game.debug({ op: "setGear", rogue: "spider", value: 10 });
    game.debug({ op: "giveCard", rogue: "spider", defId: weapon });
    play(game, weapon);
    const { uid } = guard(game);
    const item = game.state.rogues[0]?.inPlay[0]?.uid;
    const attack = (option: string) => {
      const [dice, ...rest] = heard(game, () => {
        game.choose("spider", option);
        if (pending(game).kind === "choice") onlyAnswer(game);
        passWindows(game);
      }).cues.map((c) => [c.sound, c.at]);
      expect(dice).toEqual(["dice", DICE_TOUCH_MS]);
      return rest;
    };
    return {
      weapon: () => attack(`ability:${item}:attack`),
      plain: () => attack(`attack:${uid}`),
    };
  }

  /** When the first is heard: the roll's own motion comes before it. */
  const starts = (cues: (string | number)[][]): number => Number(cues[0]?.[1]);

  it("struck with the Shiv is heard as a knife, and with a plain attack after it isn't", () => {
    const { weapon, plain } = armed("shiv", [6, 6, 6, 6]);
    expect(weapon().map(([sound]) => sound)).toEqual(["knife"]);
    expect(plain().map(([sound]) => sound)).toEqual(["enemyHit", "enemyKilled"]);
  });

  it.each([
    ["varicks-silver-sword", "swordSwing", "swordHit", 160],
    ["hand-crossbow", "boltShot", "boltHit", 726],
  ])("struck with %s is heard as a %s, then a %s", (weapon, swing, hit, lead) => {
    const cues = armed(weapon, [6, 6]).weapon();
    expect(cues).toEqual([
      [swing, starts(cues)],
      [hit, starts(cues) + lead],
    ]);
  });

  it("killed is heard falling once the blow has landed", () => {
    const cues = armed("rusty-sword", [6, 6]).weapon();
    expect(cues).toEqual([
      ["swordSwing", starts(cues)],
      ["swordHit", starts(cues) + 160],
      ["enemyKilled", starts(cues) + 160 + FALL_AFTER_MS],
    ]);
  });

  it("struck by Blood Lance is heard as a spell, then the lance coming and striking, before the dice are thrown", () => {
    const game = newGame({ dice: [6, 6] });
    game.record = true;
    game.debug({ op: "setGear", rogue: "spider", value: 10 });
    game.debug({ op: "giveCard", rogue: "spider", defId: "blood-lance" });
    guard(game);
    const cues = heard(game, () => {
      play(game, "blood-lance");
      if (pending(game).kind === "choice") onlyAnswer(game);
      passWindows(game);
    }).cues.map((c) => [c.sound, c.at]);
    expect(cues).toEqual([
      ["lanceCast", starts(cues)],
      ["lanceHit", starts(cues) + 980],
      ["enemyKilled", starts(cues) + 1206 + FALL_AFTER_MS],
      ["dice", expect.any(Number)],
    ]);
    expect(Number(cues.at(-1)?.[1])).toBeGreaterThan(starts(cues) + 1206 + FALL_AFTER_MS);
  });

  it.each([
    ["rusty-sword", ["swordSwing"]],
    ["varicks-silver-sword", ["swordSwing"]],
    ["hand-crossbow", ["boltShot"]],
    ["shiv", []],
  ])("missed with %s is heard as its swing or shot alone, if it has one", (weapon, sounds) => {
    const cues = armed(weapon, [1, 1]).weapon();
    expect(cues.map(([sound]) => sound)).toEqual(sounds);
  });
});

describe("a roll", () => {
  it("is heard as each die lands, every time it bounces", () => {
    const start = { x: 200, y: 200 };
    /** Each time a die comes down on the table. */
    const lands = (die: number) => {
      const height = (ms: number) => pose(3, die, ms / ROLL_MS.throw, 40, start).h;
      const times = Array.from({ length: ROLL_MS.throw - 1 }, (_, i) => i + 1);
      const down = times.filter(
        (ms) => height(ms) <= height(ms - 1) && height(ms) < 0.005 && height(ms - 1) >= 0.005,
      );
      return down.map((ms) => ms + die * ROLL_MS.second);
    };
    /** Where the recording has its hits, from its start. */
    const hits = [14, 140, 280, 410, 540].map((ms) => DICE_TOUCH_MS + ms);
    const landings = [...lands(0), ...lands(1)];
    expect(landings).toHaveLength(6);
    for (const at of landings)
      expect(Math.min(...hits.map((hit) => Math.abs(hit - at)))).toBeLessThan(25);
  });
});

describe("the Alarm", () => {
  it("rising is heard as its number changes, whether or not anything moves", () => {
    const game = recorded();
    expect(heardOf(game, [{ type: "alarm", level: 1 }]).cues).toEqual([
      { sound: "alarm", at: 0, pitch: 0 },
    ]);
    const after = heardOf(game, [
      { type: "moved", rogue: "spider", from: "A1", to: "B1" },
      { type: "alarm", level: 1 },
    ]);
    expect(after.cues).toContainEqual({ sound: "alarm", at: MOTION_MS.carry, pitch: 0 });
  });

  it("reaching a threshold strikes the hour, in place of the chime when it comes with the rise", () => {
    const game = recorded();
    const reached: GameEvent = { type: "alarmThreshold", level: 10 };
    expect(names(heardOf(game, [{ type: "alarm", level: 10 }, reached]))).toEqual(["threshold"]);
    expect(names(heardOf(game, [reached]))).toEqual(["threshold"]);
  });
});

describe("the Alarm killing whoever is left", () => {
  it("tolls the death bell once as they fall, and the game-over panel is quiet", () => {
    const game = recorded();
    game.debug({ op: "setAlarm", value: 19 });
    const sounds = heard(game, () => {
      game.choose("spider", "endTurn");
      game.choose("lydia", "endTurn");
    });
    expect(game.over).toBe(true);
    expect(names(sounds).filter((name) => name === "defeat")).toHaveLength(1);
    expect(sounds.ending).toBeNull();
  });

  it("tolls it, then is a victory, when someone had escaped", () => {
    const result = { escaped: ["spider"], dead: ["lydia"] };
    const sounds = heardOf(recorded(), [
      { type: "alarmThreshold", level: 20 },
      { type: "died", rogue: "lydia" },
      { type: "gameOver", result } as unknown as GameEvent,
    ]);
    expect(sounds.cues).toEqual([{ sound: "defeat", at: 0, pitch: 0 }]);
    expect(sounds.ending).toBe("victory");
  });
});

describe("the game's end", () => {
  const over = (escaped: string[]): GameEvent[] => [
    {
      type: "gameOver",
      result: { escaped, dead: [] } as unknown as Extract<
        GameEvent,
        { type: "gameOver" }
      >["result"],
    },
  ];

  it("is a victory when anyone escaped, as the game-over panel says", () => {
    expect(heardOf(recorded(), over(["spider"])).ending).toBe("victory");
    expect(heardOf(recorded(), over([])).ending).toBe("defeat");
    expect(heardOf(recorded(), []).ending).toBeNull();
  });
});
