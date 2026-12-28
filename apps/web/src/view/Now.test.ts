import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { NowView, nowData } from "./Now.tsx";
import { Room, roomData } from "./Room.tsx";

function box(name: string) {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  const data = nowData(runExample(example).scene);
  return { data, html: renderToStaticMarkup(createElement(NowView, { data })) };
}

/** The outcome at the box's top right; null for none. */
function pill(html: string): string | null {
  return html.match(/class="r-now-outcome"[^>]*>(.*?)</)?.[1] ?? null;
}

function buttons(html: string): string[] {
  return html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
}

describe("the now box", () => {
  it("is never empty: a turn with nothing waiting says whose it is, and offers End turn", () => {
    const { data, html } = box("turn");
    expect(data).toMatchObject({
      showing: "turn",
      kicker: ["Spider's turn"],
      title: "4 actions left",
    });
    const endTurn = buttons(html).at(-1);
    expect(endTurn).toContain("End turn");
    // With actions still to take, ending the turn isn't the box's main action.
    expect(endTurn).toContain('data-kind="plain"');
  });

  it("makes End turn the main action once the actions are spent", () => {
    for (const spent of ["turn-nothing-left", "turn-free-left"]) {
      const endTurn = buttons(box(spent).html).at(-1);
      expect(endTurn).toContain("End turn");
      expect(endTurn).toContain('data-kind="primary"');
    }
  });

  it("offers Hold to the left of End turn until the turn is taken, and says who it passes to", () => {
    const { data, html } = box("turn-hold");
    expect(data).toMatchObject({
      kicker: ["Spider's turn"],
      title: "4 actions left",
      summary: "Spider can act now, or hold and pass the turn to Lydia.",
    });
    const [hold, endTurn, ...rest] = buttons(html);
    expect(rest).toEqual([]);
    expect(hold).toContain("Hold");
    expect(hold).toContain('data-kind="plain"');
    expect(hold).toContain('<span class="r-key">H</span>');
    expect(endTurn).toContain("End turn");

    // Someone who doesn't hold Spider reads the same, with nothing to press.
    const partner = box("turn-hold-not-yours").data;
    expect(partner).toMatchObject({ title: data.title, summary: data.summary, buttons: [] });

    for (const taken of ["turn-actions-spent", "turn-last"]) {
      expect(box(taken).data.buttons.map((b) => b.label)).toEqual(["End turn"]);
      expect(box(taken).data.summary).toBeNull();
    }
  });

  it("shows another player's turn with nothing to press", () => {
    const { data } = box("turn-not-yours");
    expect(data.showing).toBe("turn");
    expect(data.buttons).toEqual([]);
    expect(data.hint).toBeNull();
  });

  it("says when ending the turn is all that's left, and has End turn stand out", () => {
    const { data, html } = box("turn-nothing-left");
    expect(data).toMatchObject({
      showing: "turn",
      title: "Nothing left to do",
      summary: "All that's left is for Spider to end the turn.",
      hint: null,
    });
    expect(buttons(html)).toHaveLength(1);
    expect(buttons(html)[0]).toContain('data-attention="true"');
    // Someone who doesn't hold Spider reads the same, with nothing to press.
    const partner = box("turn-nothing-left-not-yours").data;
    expect(partner).toMatchObject({ title: data.title, summary: data.summary, buttons: [] });
  });

  it("doesn't call for the end of a turn while something free can be done", () => {
    const { data, html } = box("turn-free-left");
    expect(data).toMatchObject({
      title: "No actions left",
      summary: "Spider can still do what costs no action.",
      hint: "To do it, click a card that's lit up.",
    });
    expect(buttons(html)[0]).toContain('data-attention="false"');
    const partner = box("turn-free-left-not-yours").data;
    expect(partner).toMatchObject({
      title: data.title,
      summary: data.summary,
      buttons: [],
      hint: null,
    });
  });

  it("names a room's own test once, though the test and its room share the name", () => {
    const { data, html } = box("test-room-own");
    expect(data.kicker).toEqual(["Spider", "Trapped Hallway"]);
    const heading = html.match(/<div class="r-now-kicker">(.*?)<\/div>/)?.[1] ?? "";
    expect(heading.match(/Trapped Hallway/g)).toHaveLength(1);
  });

  it("says why a test matters, in the engine's words", () => {
    const { data } = box("test");
    expect(data).toMatchObject({ showing: "test", title: "Need 8" });
    expect(data.why).toBe("A success removes a lock from Cell Block A, which has 4.");
  });
});

describe("a roll", () => {
  it("keeps its need, with the outcome beside it, from the dice to the result", () => {
    // Before the roll there is no outcome.
    expect(pill(box("test").html)).toBeNull();
    for (const [name, outcome] of [
      ["roll-landing", "Failure"],
      ["after-roll", "Failure"],
      ["after-roll-passed", "Failure"],
      ["success", "Success"],
    ] as const) {
      const { data, html } = box(name);
      expect(data.title, name).toBe("Need 8");
      expect(pill(html), name).toBe(outcome);
    }
  });

  it("fills its bar on from what the rogue brings, to the mark or past it only when it succeeds", () => {
    const fill = (name: string) => {
      const { data } = box(name);
      const parts = data.test?.bar.parts ?? [];
      return {
        data,
        kinds: parts.map((p) => p.kind),
        sum: parts.reduce((n, p) => n + p.amount, 0),
      };
    };
    expect(fill("test")).toMatchObject({ kinds: ["mine"], sum: 2 });
    for (const name of ["success", "failure", "after-roll"]) {
      const { data, kinds, sum } = fill(name);
      expect(kinds, name).toEqual(["mine", "dice"]);
      expect(sum, name).toBe(data.test?.total);
      expect(sum >= 8, name).toBe(data.test?.outcome?.success);
    }
    // Reaching the mark isn't enough with double 1s, which the words say.
    const ones = fill("double-ones");
    expect(ones.sum).toBe(8);
    expect(ones.data.test).toMatchObject({
      outcome: { success: false },
      words: "Double 1s always fail",
    });
  });

  it("has every number on its stretch of the bar", () => {
    const numbers = (name: string) =>
      [...box(name).html.matchAll(/class="r-roll-label"[^>]*>(.*?)</g)].map((m) => m[1]);
    expect(numbers("test")).toEqual(["+2"]);
    expect(numbers("test-plus-ones")).toEqual(["+1", "+1", "+1", "+1"]);
    expect(numbers("propose-boost-one")).toEqual(["+2", "+1"]);
  });

  it("says only its chance before the roll, even when what is brought reaches the mark", () => {
    expect(box("test").data.test?.words).toBe("72% chance to succeed");
    expect(box("test-covered").data.test?.words).toBe("97% chance to succeed");
    expect(box("test-covered").html).not.toContain("ouble 1s");
  });

  it("is on the tester's side of the table while it lands, whoever's turn it is", () => {
    const example = findExample("Now", "encounter-test");
    if (!example) throw new Error("No example");
    const { scene } = runExample({
      ...example,
      steps: [
        ...example.steps,
        (game) => ({
          type: "choose",
          player: game.state.pending?.players[0] ?? "",
          option: "roll",
        }),
      ],
      step: "roll",
      online: { seats: ["lydia"], players: [] },
    });
    expect(nowData(scene).table?.map((seat) => seat.who.id)).toEqual(["spider"]);
  });

  it("is only the dice while they land: nothing it did, nothing to press", () => {
    const { data } = box("roll-landing");
    expect(data).toMatchObject({ showing: "step", effects: [], why: null, hint: null });
    expect(data.buttons).toEqual([]);
    // Then what is short, and that a card can answer it.
    const window = box("after-roll").data;
    expect(window.test?.words).toBe("1 short of 8");
    expect(window.why).toBeNull();
    expect(window.hint).toMatch(/^To respond, click a card/);
  });
});

describe("a spell that does its work as it is rolled", () => {
  it("says before the roll what will happen either way, and what a failure costs", () => {
    const { data } = box("spell-waiting");
    expect(data).toMatchObject({ showing: "test", effects: [] });
    expect(data.why).toBe(
      "As Whisper rolls, Varick, the Prison Warden takes 2 damage. On a failure, Whisper takes 1 damage.",
    );
  });

  it("does it ahead of the dice, with nothing to press", () => {
    const { data, html } = box("spell-ahead");
    expect(data.effects).toEqual(["Varick, the Prison Warden took 2 damage"]);
    expect(pill(html)).toBeNull();
    expect(data.buttons).toEqual([]);
  });

  it("says on a failure that it worked, and lists only the price", () => {
    const { data, html } = box("spell-failed");
    expect(pill(html)).toBe("Failure");
    expect(data.effects).toEqual(["Whisper took 1 damage"]);
    expect(data.why).toBe("Blood Lance worked all the same. This is its price.");
  });

  it("states only the price of a test that comes later", () => {
    expect(box("owed-due").data.why).toBe(
      "On a failure, Grav loses 5 gear, or what they have if it is less.",
    );
  });
});

describe("Whisper's action for an event", () => {
  it("is told apart from the others, and keeps End turn plain while it is left", () => {
    const { data } = box("event-action-left");
    expect(data.title).toBe("1 action left, for an event");
    expect(data.buttons.find((b) => b.kind === "endTurn")).toMatchObject({ primary: false });
  });
});

describe("enemies that a hidden Grav holds back", () => {
  it("are named in the step in which no enemy moves, with why", () => {
    const { data } = box("enemies-held-back");
    expect(data.title).toBe("No enemy moves");
    expect(data.effects.join("\n")).toBe(
      "Imperial Guard stays in Trapped Hallway: Grav keeps it out of Cell Block A while hidden.",
    );
  });
});

describe("what rests on a turn that goes on", () => {
  it("has the box, with what is left of the turn and the turn's own buttons: nothing to put it away", () => {
    const { data, html } = box("success");
    expect(data).toMatchObject({ showing: "rest", title: "Need 8", left: "3 actions left" });
    expect(pill(html)).toBe("Success");
    expect(data.buttons.map((b) => b.kind)).toEqual(["endTurn"]);
    expect(html).toContain("3 actions left");
  });

  it("is there for the end of a turn whose last action it was", () => {
    const { data } = box("result-last-action");
    expect(data).toMatchObject({ showing: "rest", left: "Nothing left to do" });
    expect(data.buttons).toMatchObject([{ kind: "endTurn", primary: true }]);
  });

  it("is the same on a partner's screen, with nothing to press", () => {
    const { data, html } = box("rest-partner-turn");
    const mine = box("rest-reveal-locks").data;
    expect(data).toMatchObject({ title: mine.title, effects: mine.effects, why: mine.why });
    expect(data).toMatchObject({ left: mine.left, buttons: [] });
    expect(buttons(html)).toEqual([]);
  });
});

describe("what rests under something else", () => {
  it("is under the choice it led to, or the next rogue's turn, which has the box", () => {
    for (const [name, showing, title, kicker] of [
      [
        "rest-before-choice",
        "choice",
        "Spare Imperial Guard? (Doesn't count as a kill.)",
        "Chokehold",
      ],
      ["rest-next-turn", "turn", "4 actions left", "Sprained Ankle"],
    ] as const) {
      const { data, html } = box(name);
      expect(data, name).toMatchObject({ showing, title, test: null, effects: [] });
      expect(data.rest, name).toMatchObject({ title: null, test: { outcome: { success: true } } });
      expect(data.rest?.kicker, name).toContain(kicker);
      expect(pill(html), name).toBe("Success");
      expect(
        data.buttons.map((b) => b.label),
        name,
      ).not.toContain("Continue");
    }
  });
});

describe("a step that waits", () => {
  it("has one action for the player who leads it, Continue, with the confirm key", () => {
    for (const [name, title] of [
      ["step-encounter", "Heightened Security"],
      ["step-alarm-threshold", "Varick, the Prison Warden"],
      ["step-death", "Spider died"],
      ["step-result-killed", null],
    ] as const) {
      const { data, html } = box(name);
      expect(data.showing, name).toBe("step");
      if (title) expect(data.title, name).toBe(title);
      expect(data.waitingFor, name).toBeNull();
      expect(data.buttons, name).toMatchObject([
        { kind: "continue", label: "Continue", action: { kind: "continue" } },
      ]);
      expect(buttons(html), name).toHaveLength(1);
      expect(buttons(html)[0], name).toContain("Enter");
    }
  });

  it("says who everyone waits for to a player who doesn't lead it, with nothing to press", () => {
    for (const name of ["step-waiting-for", "step-threshold-waiting-for"]) {
      const { data, html } = box(name);
      expect(data.buttons, name).toEqual([]);
      expect(data.waitingFor, name).toMatchObject({ name: "Spider" });
      expect(html, name).toContain("Waiting for");
    }
  });

  it("has nothing to press, nor anyone to wait for, on a step that passes, whoever's screen it is", () => {
    const seats = findExample("Now", "step-waiting-for")?.online;
    if (!seats) throw new Error("No example");
    for (const name of ["step-alarm", "step-enemy-attacks", "step-phase-end"]) {
      const example = findExample("Now", name);
      if (!example) throw new Error(`No example ${name}`);
      for (const { scene } of [runExample(example), runExample({ ...example, online: seats })]) {
        const passing = { showing: "step", buttons: [], waitingFor: null };
        expect(nowData(scene), name).toMatchObject(passing);
      }
    }
  });

  it("tells a roll that killed its rogue with what it did", () => {
    const { data, html } = box("step-result-killed");
    expect(data.title).toMatch(/^Need \d+$/);
    expect(pill(html)).toBe("Failure");
    expect(data.kicker).toContain("Attack Varick, the Prison Warden");
    expect(data.effects.join("\n")).toMatch(/damage/);
  });

  it("isn't shown a result again by the encounter it belongs to, which says what came of it", () => {
    const { data } = box("step-encounter-after-result");
    expect(data).toMatchObject({ showing: "step", title: "Hail of Arrows", test: null });
    expect(data.effects.join("\n")).toMatch(/damage/);
    expect(data.buttons.map((b) => b.label)).toEqual(["Continue"]);
  });

  it("tells a threshold apart from the Alarm's own rise: the card it brought in, and the text that did", () => {
    const { data } = box("step-alarm-threshold");
    expect(data).toMatchObject({
      kicker: ["Threat", "Alarm 10"],
      stage: { kind: "card", defId: "varick" },
      summary: "Put Varick into play in the Front Office.",
    });
  });
});

describe("the Alarm reaching 20, as a step", () => {
  it("has the Alarm on stage, what it says and whom it killed", () => {
    const { data } = box("step-alarm-all-killed");
    expect(data).toMatchObject({
      kicker: ["Threat", "Alarm 20"],
      title: "Alarm 20",
      stage: { kind: "glyph", glyph: "alarm", big: "20" },
      summary: "All remaining rogues are killed.",
    });
    expect(data.effects).toEqual(expect.arrayContaining(["Spider died", "Lydia died"]));
    expect(data.buttons.map((b) => b.label)).toEqual(["Continue"]);
  });
});

describe("a part of the round that hurt someone, as a step", () => {
  it("names the card that did it, with its text and what it did, at the end of the player phase", () => {
    const { data } = box("step-phase-end");
    expect(data).toMatchObject({
      showing: "step",
      stage: { kind: "card", defId: "grasping-shadows" },
      kicker: ["Phase end"],
      title: "Grasping Shadows",
      effects: ["Spider took 2 damage from a danger", "Lydia took 2 damage from a danger"],
      why: "Lydia has 4 of 6 health left.",
    });
    expect(data.summary).toMatch(/^Attach to your location/);
    expect(data.buttons).toEqual([]);
  });

  it("says what killed the last rogue, at the phase's end and at Refresh", () => {
    const end = box("step-phase-end-last-death").data;
    expect(end.title).toBe("Grasping Shadows");
    expect(end.effects).toEqual(["Spider took 2 damage from a danger", "Spider died"]);
    const refresh = box("step-refresh-last-death").data;
    expect(refresh.effects).toEqual([
      "Spider had no card left to draw",
      "Spider took 1 damage from fatigue",
      "Spider died",
    ]);
  });
});

describe("a room's On Reveal, resting", () => {
  it("shows the room, who revealed it, its On Reveal as printed and what it did", () => {
    for (const [name, title, text, effects, why] of [
      [
        "rest-reveal-locks",
        "Sudden Portcullis",
        "On Reveal: Place 1P locks on this location.",
        ["2 locks added at Sudden Portcullis"],
        /2 locks to pick/,
      ],
      [
        "rest-reveal-guard",
        "Patrol Route",
        "On Reveal: Put an Imperial Guard into play at this location.",
        ["Imperial Guard appeared at Patrol Route"],
        /^It attacks Spider/,
      ],
      [
        "rest-reveal-guards",
        "Barracks",
        "On Reveal: Two Imperial Guards appear here.",
        ["Imperial Guard appeared at Barracks ×2"],
        /^They attack Spider/,
      ],
      [
        "rest-reveal-varick",
        "Front Office",
        "On Reveal: Imperial Guards have Hunter for the rest of the scenario. If Varick has not appeared yet, he appears here.",
        [
          "Every Imperial Guard is now a Hunter",
          "Varick, the Prison Warden appeared at Front Office",
        ],
        /^It attacks Spider/,
      ],
    ] as const) {
      const { data } = box(name);
      expect(data, name).toMatchObject({
        showing: "rest",
        stage: { kind: "location", name: title },
        kicker: ["Spider", "Room revealed"],
        title,
        summary: text,
        effects,
      });
      expect(data.why, name).toMatch(why);
      expect(
        data.buttons.map((b) => b.label),
        name,
      ).toEqual(["End turn"]);
    }
  });
});

describe("what a room says", () => {
  it("keeps its On Reveal once it's face up, on the room and for a screen reader", () => {
    const example = findExample("Room", "sudden-portcullis");
    if (!example) throw new Error("No example");
    const room = roomData(runExample(example).scene, "C4");
    expect(room.text).toBe("On Reveal: Place 1P locks on this location.");
    const html = renderToStaticMarkup(createElement(Room, { room }));
    expect(html.match(/On Reveal: Place 1P locks/g)).toHaveLength(2);
  });

  it("leaves out what only a tabletop player would do", () => {
    const example = findExample("Room", "four-rogues");
    if (!example) throw new Error("No example");
    expect(roomData(runExample(example).scene, "B1").text).toMatch(/^As an action, draw/);
  });
});

describe("a choice with one answer", () => {
  it("is asked as any other: answered on the one room, enemy or card, with no button for it", () => {
    for (const [name, title, hint] of [
      ["choice-one-room", "Pick a lock where?", "To choose, click a room that's ringed"],
      ["choice-one-enemy", "Attack which enemy?", "To choose, click an enemy on the map"],
      ["choice-one-card", "Encumbered: discard an item", "To choose, click a card that's lit up"],
    ] as const) {
      const { data } = box(name);
      expect(data, name).toMatchObject({ showing: "choice", title, hint });
      expect(
        data.buttons.filter((b) => b.kind !== "back"),
        name,
      ).toEqual([]);
    }
  });

  it("rings the one room, and makes the one enemy the thing to click", () => {
    const scene = (name: string) => {
      const example = findExample("Now", name);
      if (!example) throw new Error(`No example ${name}`);
      return runExample(example).scene;
    };
    const ringed = (name: string) =>
      scene(name).state.locations.filter((l) => roomData(scene(name), l.cell).target);
    expect(ringed("choice-one-room").map((l) => l.cell)).toEqual(["B1"]);
    const enemy = roomData(scene("choice-one-enemy"), "B1").pieces.filter(
      (p) => p.kind === "enemy" && p.answer,
    );
    expect(enemy.map((p) => p.name)).toEqual(["Imperial Guard"]);
  });

  it("gives a rogue their button, though it is the only one", () => {
    const { data } = box("choice-one-rogue");
    expect(data).toMatchObject({ showing: "choice", title: "Treat whom?" });
    expect(data.buttons).toMatchObject([
      { who: { name: "Spider" }, focused: false },
      { label: "Back" },
    ]);
  });
});

describe("the opening hands", () => {
  it("ask the rogue on screen which cards to replace, with one button that keeps the hand while none is marked", () => {
    const { data, html } = box("opening");
    expect(data).toMatchObject({
      showing: "opening",
      kicker: ["Spider's opening hand"],
      title: "Choose cards to replace",
      stage: { kind: "glyph", glyph: "swap", big: "0" },
      summary: "Click a card to mark it, and again to unmark it.",
    });
    expect(data.why).toMatch(/^Replacements are drawn before/);
    const [replace, other] = data.buttons;
    expect(replace).toMatchObject({ kind: "replace", label: "Keep hand", primary: true });
    // The player holds Lydia too: her hand is a button away.
    expect(other).toMatchObject({ view: true, label: "is still choosing" });
    expect(buttons(html).some((b) => b.includes("is still choosing"))).toBe(true);
  });

  it("count the cards marked, on the stage and on the button that replaces them", () => {
    const { data } = box("opening-marked");
    expect(data.stage).toMatchObject({ glyph: "swap", big: "2" });
    expect(data.buttons[0]).toMatchObject({ label: "Replace: 2", primary: true });
  });

  it("turn to the next hand a player holds once one is settled", () => {
    const { data } = box("opening-other-hand");
    expect(data.kicker).toEqual(["Lydia's opening hand"]);
    expect(data.buttons.map((b) => b.label)).toEqual(["Keep hand"]);
  });

  it("say who is still choosing to a player whose hand is settled, with nothing to press", () => {
    const { data } = box("opening-waiting");
    expect(data).toMatchObject({
      showing: "opening",
      kicker: ["Opening hands"],
      title: "Waiting for Spider",
      hint: null,
    });
    expect(data.buttons).toEqual([]);
  });

  it("show a replaced hand as a step that waits for the player, with where the cards went", () => {
    const { data } = box("step-hand-replaced");
    expect(data).toMatchObject({
      showing: "step",
      kicker: ["Spider's opening hand"],
      title: "Spider replaced 2 cards",
      stage: { glyph: "swap", big: "2" },
      why: "The cards given up are somewhere in the deck's 25 cards.",
    });
    expect(data.buttons.map((b) => b.label)).toEqual(["Continue"]);
  });
});

describe("backing out of an action still being built up to", () => {
  it("is Back beside Roll, to its left and never the main button, on a test the rogue chose to start", () => {
    const { data, html } = box("test-boosted");
    expect(data.buttons.map((b) => b.kind)).toEqual(["roll", "back"]);
    expect(data.buttons[1]).toMatchObject({ label: "Back", primary: false, hint: "Backspace" });
    // Drawn left to right: Back, then Roll at the box's corner.
    expect(buttons(html)[0]).toContain("Back");
    expect(buttons(html)[1]).toContain("Roll");
  });

  it("is Back on every choice the action asks: which room, which enemy, which stat, whom, which cards", () => {
    for (const name of [
      "choice-one-room",
      "choice-one-enemy",
      "choice-odds",
      "choice",
      "choice-buttons",
      "choice-pile",
      "choice-deck",
    ]) {
      const { data } = box(name);
      expect(data.showing, name).toBe("choice");
      expect(data.buttons.at(-1), name).toMatchObject({
        kind: "back",
        label: "Back",
        primary: false,
        hint: "Backspace",
      });
    }
  });

  it("isn't offered on a choice that something revealed, or the rules, led to", () => {
    for (const name of ["choice-one-card", "rest-before-choice"]) {
      expect(
        box(name).data.buttons.filter((b) => b.kind === "back"),
        name,
      ).toEqual([]);
    }
  });

  it("shows a partner what is held, with no Back", () => {
    const { data, html } = box("test-held-not-yours");
    expect(data.buttons).toEqual([]);
    expect(html).toContain('aria-label="5 gear, 1 held"');
    expect(html).toContain('aria-label="4 of 4 actions left, 1 held"');
  });

  it("marks the card played for it as held, and no card once it is spent", () => {
    const { data, html } = box("test-held");
    expect(data.stage).toMatchObject({ kind: "card", held: true });
    expect(html).toContain('<span class="r-held">Held</span>');
    expect(box("test-boosted").data.boosts).toMatchObject([{ held: true }]);
    expect(box("falo-used").data.boosts).toMatchObject([{ held: true, art: "lure" }]);
    expect(box("success").html).not.toContain("r-held");
  });

  it("isn't offered on a test the rogue didn't choose", () => {
    expect(box("encounter-test").data.buttons.map((b) => b.kind)).toEqual(["roll"]);
  });
});

describe("something being weighed", () => {
  it("shows the roll it would start, marked as only considered, with the turn's own buttons", () => {
    const { data, html } = box("propose-action");
    expect(data).toMatchObject({
      showing: "turn",
      kicker: ["You're considering", "Pick a lock", "Cell Block A"],
      title: "Need 8",
      stage: { kind: "location", name: "Cell Block A" },
      test: null,
      proposal: {
        more: 0,
        rolls: [{ head: null, numbers: { words: "72% chance to succeed", sum: "+ 2 Dexterity" } }],
      },
    });
    expect(data.buttons.map((b) => b.kind)).toEqual(["endTurn", "hold"]);
    expect(html).toContain('data-proposal="true"');
    expect(html).not.toContain("r-die");
    expect(pill(html)).toBeNull();
    // Nothing of it moves as a roll does: none of it has happened.
    expect(html).not.toContain('data-motion="roll:');
  });

  it("covers the last roll's result, which is there again once it isn't pointed at", () => {
    const { data } = box("propose-over-result");
    expect(data).toMatchObject({ title: "Need 8", test: null, effects: [] });
    expect(data.proposal?.rolls).toHaveLength(1);
    expect(data.buttons.map((b) => b.kind)).toEqual(["endTurn"]);
    const example = findExample("Now", "propose-over-result");
    if (!example) throw new Error("No example");
    const { scene } = runExample(example);
    const back = nowData({ ...scene, weighing: null });
    expect(back).toEqual({ ...box("success").data, test: back.test });
    expect(back.test?.outcome).toEqual({ success: true });
  });

  it("shows a roll for each answer that differs, when it would ask something first", () => {
    const ways = box("propose-two-ways").data;
    expect(ways.title).toBe("Convince Barlo with…");
    expect(ways.proposal?.rolls.map((r) => [r.head, r.numbers.words])).toEqual([
      ["Will: need 9", "42% chance to succeed"],
      ["Might: need 9", "58% chance to succeed"],
    ]);
    // Where they come to the same, it is one roll.
    expect(box("propose-card").data).toMatchObject({
      title: "Need 8",
      stage: { kind: "card", defId: "lockpicks" },
      proposal: { rolls: [{ head: null }] },
    });
  });

  it("shows what each way to Sneak and the crossbow roll, by the stats they use, and nothing for Lure", () => {
    const rolls = (name: string) => {
      const { kicker, stage, proposal } = box(name).data;
      const on = stage?.kind === "card" ? stage.defId : stage?.kind;
      return [kicker[1], on, ...(proposal?.rolls.map((r) => r.numbers.sum) ?? [])];
    };
    expect(rolls("propose-sneak")).toEqual(["Sneak", "location", "+ 2 Agility"]);
    expect(rolls("propose-boots")).toEqual(["Silent Boots", "silent-boots", "+ 2 Agility"]);
    expect(rolls("propose-uniform")).toEqual([
      "Stolen Uniform",
      "stolen-uniform",
      "+ 2 Agility + 2 Will (Stolen Uniform)",
    ]);
    expect(rolls("propose-crossbow")).toEqual(["Hand Crossbow", "hand-crossbow", "+ 3 Dexterity"]);
    expect(box("propose-lure").data).toMatchObject({ showing: "turn", title: "4 actions left" });
    expect(box("propose-lure").data.proposal ?? null).toBeNull();
  });

  it("keeps a choice's question, with the roll of the answer pointed at under it", () => {
    const { data } = box("propose-enemy");
    expect(data).toMatchObject({
      showing: "choice",
      title: "Attack which enemy?",
      stage: { kind: "card", defId: "shiv" },
      proposal: { rolls: [{ head: "Need 10", numbers: { words: "83% chance to succeed" } }] },
    });
    expect(data.kicker[0]).toBe("You're considering");
    expect(data.buttons.map((b) => b.kind)).toEqual(["back"]);
  });

  it("keeps a roll that waits, with what a boost would add on its bar and in words", () => {
    const { data } = box("propose-boost");
    expect(data).toMatchObject({
      showing: "test",
      kicker: ["Spider", "Pick a lock", "Cell Block A"],
      test: { weighed: true, words: "72% now, 97% with Skillful", bar: { ghost: { amount: 3 } } },
    });
    expect(data.proposal ?? null).toBeNull();
    expect(data.buttons.map((b) => b.kind)).toEqual(["roll", "back"]);
    expect(box("propose-boost-extra").data.test?.words).toBe("72% now, 83% with Finesse, +1 lock");
  });

  it("names a rogue's own ability, and not the card it asks to discard", () => {
    const example = findExample("Band", "odds-falo");
    if (!example) throw new Error("No example");
    const words = (option: string, steps = example.steps) =>
      nowData(runExample({ ...example, steps, pointing: () => ({ over: option }) }).scene).test
        ?.words;
    expect(words("rogueAbility:falo")).toBe("72% now, 92% with Falo's ability");
  });

  it("never names a card in a partner's hand that would help their roll", () => {
    const { data, html } = box("propose-partner-boost");
    expect(data.test?.words).toBe("72% now, 97% with a card in hand");
    expect(html).not.toContain("Skillful");
  });

  it("says what a card would make of a roll already failed", () => {
    const rescue = box("propose-rescue");
    expect(rescue.data.test).toMatchObject({
      words: "Would succeed with All According to Plan",
      bar: { ghost: { amount: 2 } },
    });
    // It still stands as it is until the card is played.
    expect(pill(rescue.html)).toBe("Failure");
    expect(box("propose-rescue-less").data.test?.words).toBe(
      "Would still be 1 short: 1 damage, not 2",
    );
  });

  it("changes nothing for what rolls nothing, or while a step is shown", () => {
    expect(box("propose-nothing").data).toMatchObject({ showing: "turn", title: "4 actions left" });
    const example = findExample("Now", "propose-rescue");
    if (!example) throw new Error("No example");
    const { scene } = runExample({ ...example, step: "roll" });
    expect(scene.weighing).toBeNull();
    expect(nowData(scene)).toMatchObject({ showing: "step", test: { weighed: false } });
  });

  it("is on a partner's screen the same, with who is considering it, and never which card of their hand", () => {
    const partner = box("propose-partner").data;
    expect(partner.kicker).toEqual(["Spider is considering", "Pick a lock", "Cell Block A"]);
    expect(partner.proposal).toEqual(box("propose-action").data.proposal);
    expect(partner).toMatchObject({ buttons: [], reading: null, spoken: null });
    const { data, html } = box("propose-partner-hidden");
    expect(data.kicker).toContain("A card in hand");
    expect(html).not.toContain("Chokehold");
    // With nothing weighed, the menu they have open: what each option rolls, and no odds.
    const menu = box("partner-menu");
    expect(menu.data.reading?.rows[0]).toEqual({
      label: "Attack Varick, the Prison Warden",
      side: "1 action · 2d6 + Might",
    });
    expect(menu.html).not.toMatch(/\d%</);
  });
});
