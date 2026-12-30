import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Example, findExample, runExample } from "../dev/examples.ts";
import { rolled, UNROLLED } from "../game/rollPlay.ts";
import { type NowData, NowView, nowData } from "./Now.tsx";
import { Room, roomData } from "./Room.tsx";

function example(name: string, component = "Now"): Example {
  const found = findExample(component, name);
  if (!found) throw new Error(`No example ${name}`);
  return found;
}

const sceneOf = (name: string, more: Partial<Example> = {}) =>
  runExample({ ...example(name), ...more }).scene;

/** What the box shows of an example; null when it is gone. */
const shown = (name: string, more: Partial<Example> = {}) => nowData(sceneOf(name, more));

const drawn = (data: NowData | null, props: Partial<Parameters<typeof NowView>[0]> = {}) =>
  renderToStaticMarkup(createElement(NowView, { data, ...props }));

/** An example whose box is there, and how it is drawn. */
function box(name: string, more: Partial<Example> = {}): { data: NowData; html: string } {
  const data = shown(name, more);
  if (!data) throw new Error(`${name} has no box`);
  return { data, html: drawn(data) };
}

/** The game as Lydia's player sees it, with Spider's a partner. */
const AS_LYDIA = {
  online: { seats: ["lydia"], players: [{ name: "Alex", seats: ["spider"] }] },
} satisfies Partial<Example>;

const buttons = (html: string): string[] => html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
const kinds = (data: NowData | null) => data?.buttons.map((b) => b.kind);
const labels = (data: NowData) => data.buttons.map((b) => b.label);

/** Words on the box itself, without the card beside it. */
const words = (html: string) =>
  (html.match(/<section.*<\/section>/s)?.[0] ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("a danger in front of the rogue", () => {
  it("says before the roll that the lower die counts twice, and takes it off after", () => {
    expect(words(box("test-worse-odds").html)).toContain("The lower die counts twice");
    const { html } = box("result-worse-odds");
    expect(words(html)).toMatch(/Loaded Dice −\s?3/);
    expect(words(html)).not.toContain("The lower die counts twice");
  });

  it("is named where what it did is told with something else", () => {
    expect(words(box("result-two-graves").html)).toContain("Dig Two Graves: −2 health");
    expect(words(box("step-razor-wire").html)).not.toContain("Razor Wire");
  });
});

describe("the box and its card", () => {
  it("are the only two things there are, and gone on a turn with nothing waiting, whoever's it is", () => {
    for (const name of [
      "turn",
      "turn-hold",
      "turn-nothing-left",
      "propose-lure",
      "turn-not-yours",
      "turn-hold-not-yours",
      "turn-nothing-left-not-yours",
      "turn-free-left-not-yours",
    ])
      expect(shown(name), name).toBeNull();
    expect(drawn(null)).not.toContain("<section");
    expect(drawn(null)).not.toContain("r-now-card");
  });

  it("have the card outside the box, and it is what the moment is about, never the room", () => {
    for (const [name, defId] of [
      ["threat-test", "hail-of-arrows"],
      ["enemy-drawn", "imperial-guard"],
      ["attack", "imperial-guard"],
      ["damage-window", "imperial-guard"],
      ["choice-one-enemy", "shiv"],
      ["spell-waiting", "blood-lance"],
      ["owed-due", "transmutation"],
    ] as const) {
      const { data, html } = box(name);
      expect(data.card?.defId, name).toBe(defId);
      expect(html.indexOf("r-now-card"), name).toBeLessThan(html.indexOf("<section"));
    }
    for (const name of ["test", "test-room-own", "rest-reveal-locks"])
      expect(box(name).data.card, name).toBeNull();
  });

  it("don't say what the card does: a card drawn, or one that asks for a roll, is only its rogue's", () => {
    expect(words(box("enemy-drawn").html).trim()).toBe("S Spider Pass Enter");
    const { data } = box("threat-test");
    expect(data).toMatchObject({ who: { name: "Spider" }, about: "", title: null, says: [] });
    // What no card says is beside the rogue's name, once.
    expect(box("test").data.about).toBe("Pick a lock");
    expect(words(box("test-room-own").html).match(/Trapped Hallway/g)).toHaveLength(1);
  });

  it("never tell the player how to play", () => {
    for (const name of ["test", "after-roll", "choice-one-room", "choice-pile", "opening"])
      expect(words(box(name).html), name).not.toMatch(/click|\bTo \w+,/i);
  });
});

describe("a roll", () => {
  it("shows what is added, what it needs and the chance, with no track until there are dice", () => {
    const { data, html } = box("test");
    expect(data.test).toMatchObject({ target: 8, dice: null, success: null });
    expect(html).toContain("<em>72%</em>");
    expect(html).toContain('class="r-roll-track" data-on="false"');
    expect(html).not.toContain("r-roll-outcome");
  });

  it("names each thing added, however many there are", () => {
    const { data, html } = box("boosts-most");
    expect(data.test?.terms).toHaveLength(7);
    expect(html.match(/class="r-roll-term"/g)).toHaveLength(7);
    expect(html).toContain("Falo&#x27;s ability");
    expect(box("test-lent-stat").html).toContain("Might");
  });

  it("is told in order: the dice alone, their sum, each thing added, and only then the outcome", () => {
    const { data } = box("after-roll");
    const at = (moment: Parameters<typeof NowView>[0]["at"]) =>
      drawn(data, moment === undefined ? {} : { at: moment });
    const landing = at({ thrown: true, summed: false, added: 0, settled: false });
    expect(landing).not.toContain("r-roll-sum");
    expect(landing).not.toContain("r-roll-outcome");
    const summed = at({ thrown: true, summed: true, added: 0, settled: false });
    expect(summed).toMatch(/class="r-roll-sum"[^>]*>5</);
    expect(summed).toMatch(/class="r-roll-now"[^>]*>5</);
    expect(summed).not.toContain("r-roll-outcome");
    for (const html of [at(rolled(1)), at(undefined)]) {
      expect(html).toMatch(/class="r-roll-now"[^>]*>7</);
      expect(html).toMatch(/class="r-roll-outcome"[^>]*>Failure</);
    }
    expect(at(UNROLLED)).not.toContain("r-roll-sum");
  });

  it("says only whether it was made, as the engine has it", () => {
    expect(box("success").data.test?.success).toBe(true);
    expect(box("failure").data.test?.success).toBe(false);
    // The total reaches what it needs, and it fails all the same.
    expect(box("double-ones").data.test).toMatchObject({
      total: 8,
      target: 8,
      success: false,
    });
  });

  it("is only the roll while its dice land, on every screen: nothing it did, nothing to press", () => {
    for (const data of [shown("roll-landing"), shown("roll-landing", AS_LYDIA)])
      expect(data).toMatchObject({
        showing: "step",
        who: { name: "Spider" },
        test: { dice: [2, 3] },
        says: [],
        buttons: [],
      });
  });

  it("says what a success would settle, and what is added to what it does", () => {
    expect(box("test-held").data.says).toEqual(["+1 damage", "Kills it"]);
    expect(box("attack").data.says).toEqual([]);
    expect(box("boosts-most").data.says).toEqual(["+1 lock"]);
  });

  it("has what it did in figures: what it cost, and a lock less", () => {
    expect(box("success").data.says).toEqual(["−1 lock"]);
    expect(box("failure").data.says).toEqual([]);
    expect(box("spell-failed").data.says).toEqual(["−1 health"]);
    expect(box("step-deck-lost").data.says).toEqual(["−3 cards"]);
    expect(box("step-result-killed").data.says).toEqual(["−2 health", "Died"]);
  });

  it("of a Spell is on screen while the Spell does what it does ahead of the dice", () => {
    expect(box("spell-ahead").data).toMatchObject({
      showing: "step",
      card: { defId: "blood-lance" },
      test: { dice: null },
      buttons: [],
    });
  });
});

describe("a partner's roll", () => {
  const watched = (name: string) => box(name, AS_LYDIA);

  it("is the same box, with nothing to press and nobody else to wait for", () => {
    const mine = box("test-boosted").data;
    const { data } = watched("test-boosted");
    expect(data).toMatchObject({ who: mine.who, test: mine.test, buttons: [], waitingFor: null });
  });

  it("says when nobody holds them", () => {
    const { data } = box("test-no-player");
    expect(data).toMatchObject({ waitingFor: { name: "Spider" }, vacant: true, buttons: [] });
  });

  it("lists what they could still add from what they have in play, and nothing of their hand", () => {
    const { data, html } = box("test-partner");
    expect(data.helps).toEqual([{ label: "Good Luck Charm", value: "+1", odds: "72% → 83%" }]);
    expect(html).not.toContain("Skillful");
    expect(html).not.toContain("Finesse");
    // Their own player sees those light up where they are.
    expect(box("propose-boost", { pointing: () => ({ over: null }) }).data.helps).toEqual([]);
  });

  it("shows what is held on their plate, with no Back", () => {
    const { data, html } = box("test-held-not-yours");
    expect(data.buttons).toEqual([]);
    expect(html).toContain('class="r-roll-term" data-waiting="false"');
  });
});

describe("what rests on a turn that goes on", () => {
  it("has the box, with nothing to press or put away: what ends the turn is on the plate", () => {
    for (const name of ["success", "result-last-action"])
      expect(box(name).data, name).toMatchObject({ showing: "rest", buttons: [] });
  });

  it("has a Spell's roll without its card, which is done with, and says its name instead", () => {
    expect(box("spell-failed", { step: "roll" }).data).toMatchObject({ about: "" });
    expect(box("spell-failed").data).toMatchObject({
      showing: "rest",
      card: null,
      about: "Blood Lance",
      says: ["−1 health"],
    });
  });

  it("is the same on a partner's screen, with nothing to press", () => {
    const partner = box("rest-partner-turn").data;
    expect(partner).toMatchObject({ says: box("rest-reveal-locks").data.says, buttons: [] });
  });

  it("is what a room did only where the map doesn't show it: locks, and not who came in", () => {
    expect(box("rest-reveal-locks").data).toMatchObject({ showing: "rest", says: ["+2 locks"] });
    for (const name of ["rest-reveal-guard", "rest-reveal-guards", "rest-reveal-varick"])
      expect(shown(name), name).toBeNull();
  });

  it("is a step that passes, when something else is asked next: a choice, or the next rogue's turn", () => {
    for (const name of ["result-before-choice", "result-before-turn"])
      expect(box(name).data, name).toMatchObject({
        showing: "step",
        test: { success: true },
        buttons: [],
      });
    expect(box("choice-spare").data).toMatchObject({ showing: "choice", test: null });
  });
});

describe("a step that waits", () => {
  it("has one action for the player who leads it, Continue, with the confirm key", () => {
    for (const name of [
      "step-threat",
      "step-threat-after-result",
      "step-alarm-threshold",
      "step-death",
      "step-result-killed",
      "step-hand-replaced",
    ]) {
      const { data, html } = box(name);
      expect(data, name).toMatchObject({ showing: "step", waitingFor: null });
      expect(labels(data), name).toEqual(["Continue"]);
      expect(buttons(html)[0], name).toContain("Enter");
    }
  });

  it("highlights Continue while the keyboard's cursor is on screen", () => {
    const focused = (cursorVisible: boolean) =>
      box("step-threat", { ui: { cursorVisible, device: "keyboard" } }).data.buttons;
    expect(focused(true)).toMatchObject([{ kind: "continue", focused: true, hint: "Enter" }]);
    expect(focused(false)).toMatchObject([{ kind: "continue", focused: false }]);
  });

  it("has nothing to press for anyone else, who is told who they wait for unless it is already whose moment it is", () => {
    const { data: threat, html } = box("step-waiting-for");
    expect(threat).toMatchObject({ who: { name: "Spider" }, buttons: [], waitingFor: null });
    expect(html).not.toContain("Waiting for");
    const threshold = box("step-threshold-waiting-for");
    expect(threshold.data).toMatchObject({
      who: null,
      buttons: [],
      waitingFor: { name: "Spider" },
    });
    expect(threshold.html).toContain("Waiting for");
  });

  it("says when nobody holds the rogue it waits for, though it is their moment, and still has nothing to press", () => {
    for (const name of ["step-no-player", "step-death-no-player"]) {
      const { data, html } = box(name);
      expect(data, name).toMatchObject({
        who: { name: "Spider" },
        waitingFor: { name: "Spider" },
        vacant: true,
        buttons: [],
      });
      expect(words(html), name).toMatch(/Waiting for S Spider No player/);
    }
    const threshold = box("step-threshold-waiting-for", {
      online: { seats: ["lydia"], players: [] },
    });
    expect(threshold.data).toMatchObject({ waitingFor: { name: "Spider" }, vacant: true });
    // Someone holds him, or it isn't known who is there: nothing is said of his seat.
    expect(box("step-threshold-waiting-for").html).not.toContain("No player");
    const unknown = { ...sceneOf("step-no-player"), online: null };
    expect(nowData(unknown)).toMatchObject({ waitingFor: null, vacant: false });
    // Whoever takes his seat has Continue.
    const taken = box("step-no-player", { online: { seats: ["lydia", "spider"], players: [] } });
    expect(taken.data).toMatchObject({ waitingFor: null });
    expect(labels(taken.data)).toEqual(["Continue"]);
  });

  it("is an Alarm threshold's with its level, its text and the card it brought in, whatever reached it", () => {
    for (const name of ["step-alarm-threshold", "step-threshold-test"])
      expect(box(name).data, name).toMatchObject({
        title: "Alarm 10",
        card: { defId: "varick" },
        test: null,
        says: ["Put Varick into play in the Front Office."],
      });
  });

  it("doesn't show a threat's roll again once it is resolved, only what came of it", () => {
    expect(box("step-threat-after-result").data).toMatchObject({
      card: { defId: "hail-of-arrows" },
      test: null,
      says: ["−2 health"],
    });
  });
});

describe("a step that passes", () => {
  it("has no box when the map, the round or a plate shows all there is to it", () => {
    for (const name of ["step-enemy-moves", "step-alarm", "step-refresh", "step-nothing"])
      expect(shown(name), name).toBeNull();
  });

  it("says what a blow did, with the enemy that struck it, and nothing to press on any screen", () => {
    for (const data of [
      shown("step-enemy-attacks"),
      shown("step-enemy-attacks", AS_LYDIA),
      shown("step-attack-leaving"),
    ])
      expect(data).toMatchObject({
        who: { name: "Spider" },
        card: { defId: "imperial-guard" },
        says: ["−1 health"],
        buttons: [],
        waitingFor: null,
      });
  });

  it("names whom the end of the player phase hurt, and Refresh, with the card that did it", () => {
    expect(box("step-phase-end").data).toMatchObject({
      card: { defId: "grasping-shadows" },
      says: ["Spider −2 health", "Lydia −2 health"],
    });
    expect(box("step-phase-end-last-death").data.says).toEqual(["Spider −2 health", "Spider died"]);
    expect(box("step-refresh-last-death").data.says).toEqual(["Spider −1 health", "Spider died"]);
  });

  it("names an enemy that is held where it is, and what holds it, which the map can't show", () => {
    expect(box("enemies-held-back").data).toMatchObject({
      title: "Imperial Guard stays",
      says: ["Grav keeps it out of Cell Block A while hidden."],
      buttons: [],
    });
  });
});

describe("what a room says", () => {
  it("keeps its On Reveal once it's face up, on the room and for a screen reader", () => {
    const room = roomData(runExample(example("sudden-portcullis", "Room")).scene, "C4");
    expect(room.text).toBe("On Reveal: Place 1P locks on this location.");
    const html = renderToStaticMarkup(createElement(Room, { room }));
    expect(html.match(/On Reveal: Place 1P locks/g)).toHaveLength(2);
  });

  it("leaves out what only a tabletop player would do", () => {
    const { scene } = runExample(example("four-rogues", "Room"));
    expect(roomData(scene, "B1").text).toMatch(/^As an action, draw/);
  });
});

describe("a choice", () => {
  it("with one answer is asked as any other: answered on the one room, enemy or card, with no button for it", () => {
    for (const [name, title] of [
      ["choice-one-room", "Pick a lock where?"],
      ["choice-one-enemy", "Attack which enemy?"],
      ["choice-one-card", "Encumbered: discard an item"],
    ] as const) {
      const { data } = box(name);
      expect(data, name).toMatchObject({ showing: "choice", title });
      expect(
        data.buttons.filter((b) => b.kind !== "back"),
        name,
      ).toEqual([]);
    }
  });

  it("rings the one room, and makes the one enemy the thing to click", () => {
    const rooms = sceneOf("choice-one-room");
    const ringed = rooms.state.locations.filter((l) => roomData(rooms, l.cell).target);
    expect(ringed.map((l) => l.cell)).toEqual(["B1"]);
    const enemy = roomData(sceneOf("choice-one-enemy"), "B1").pieces.filter(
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
      who: { name: "Spider" },
      title: "Choose cards to replace",
    });
    const [replace, other] = data.buttons;
    expect(replace).toMatchObject({ kind: "replace", label: "Keep hand", primary: true });
    // The player holds Lydia too: her hand is a button away.
    expect(other).toMatchObject({ view: true, label: "is still choosing" });
    expect(buttons(html).some((b) => b.includes("is still choosing"))).toBe(true);
  });

  it("count the cards marked on the button that replaces them", () => {
    expect(box("opening-marked").data.buttons[0]).toMatchObject({
      label: "Replace: 2",
      primary: true,
    });
  });

  it("turn to the next hand a player holds once one is settled", () => {
    const { data } = box("opening-other-hand");
    expect(data.who?.name).toBe("Lydia");
    expect(labels(data)).toEqual(["Keep hand"]);
  });

  it("say who is still choosing to a player whose hand is settled, with nothing to press", () => {
    expect(box("opening-waiting").data).toMatchObject({
      showing: "opening",
      who: null,
      title: "Waiting for Spider",
      buttons: [],
    });
  });

  it("show a replaced hand as a step that waits for its player", () => {
    const { data } = box("step-hand-replaced");
    expect(data).toMatchObject({ who: { name: "Spider" }, says: ["2 new cards"] });
    expect(labels(data)).toEqual(["Continue"]);
  });
});

describe("backing out of an action still being built up to", () => {
  it("is Back beside Roll, to its left and never the main button, on a test the rogue chose to start", () => {
    const { data, html } = box("test-boosted");
    expect(kinds(data)).toEqual(["roll", "back"]);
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

  it("isn't offered on a test or a choice the rogue didn't choose", () => {
    expect(kinds(shown("threat-test"))).toEqual(["roll"]);
    expect(kinds(shown("choice-one-card"))).toEqual([]);
  });

  it("has the card played for it marked as held, beside the box or in the sum, and none once it is spent", () => {
    expect(box("spell-waiting").html).toContain('class="r-now-card" data-held="true"');
    expect(box("spell-failed", { step: "roll" }).html).toContain(
      'class="r-now-card" data-held="false"',
    );
    const scene = sceneOf("test-held");
    const html = drawn(nowData(scene), { held: scene.held });
    expect(html).toMatch(/data-held="true"[^>]*><span>Chokehold/);
    expect(html).toMatch(/data-held="false"[^>]*><span>Might/);
  });

  it("isn't shown a second time while the player points at it in hand", () => {
    const pointing = box("propose-spell");
    expect(pointing.data.showing).toBe("weighed");
    expect(pointing.data.card).toBeNull();
  });
});

describe("something being weighed", () => {
  it("is the roll it would start, in the box, with nothing to press and no dice", () => {
    const { data, html } = box("propose-action");
    expect(data).toMatchObject({
      showing: "weighed",
      who: { name: "Spider" },
      about: "Pick a lock",
      test: { target: 8, chance: expect.closeTo(0.72, 2), dice: null, weighed: null },
      buttons: [],
    });
    expect(html).toContain('data-showing="weighed"');
  });

  it("covers the last roll's result, which is there again once it isn't pointed at", () => {
    expect(box("propose-over-result").data).toMatchObject({ showing: "weighed", says: [] });
    const back = nowData({ ...sceneOf("propose-over-result"), weighing: null });
    expect(back).toEqual({ ...box("success").data, test: back?.test });
    expect(back?.test?.success).toBe(true);
  });

  it("is a roll for each answer that differs, when it would ask something first", () => {
    const ways = box("propose-two-ways").data;
    expect(ways).toMatchObject({ title: "Convince Barlo with…", test: null, more: 0 });
    expect(ways.rolls).toEqual([
      { label: "Mind", target: 9, chance: "42%" },
      { label: "Might", target: 9, chance: "58%" },
    ]);
    // Where they come to the same, it is one roll.
    expect(box("propose-card").data).toMatchObject({ rolls: [], test: { target: 8 } });
  });

  it("is what each way to Sneak and the crossbow roll, by the stats they use, and nothing for Lure", () => {
    const sum = (name: string) => {
      const { about, test } = box(name).data;
      return [about, ...(test?.terms.map((t) => `${t.label} ${t.value}`) ?? [])];
    };
    expect(sum("propose-sneak")).toEqual(["Sneak", "Agility 2"]);
    expect(sum("propose-boots")).toEqual(["Silent Boots", "Agility 2"]);
    expect(sum("propose-uniform")).toEqual(["Stolen Uniform", "Agility 2", "Mind 2"]);
    expect(sum("propose-crossbow")).toEqual(["Hand Crossbow", "Dexterity 3"]);
    expect(shown("propose-lure")).toBeNull();
  });

  it("is the roll of the answer pointed at, with the card that asks and the choice's Back", () => {
    expect(box("propose-enemy").data).toMatchObject({
      showing: "weighed",
      card: { defId: "shiv" },
      test: { target: 10, chance: expect.closeTo(0.83, 2) },
      buttons: [{ kind: "back" }],
    });
  });

  it("leaves a choice's own buttons where they are, so the one pointed at can be pressed", () => {
    const asked = box("choice-odds").data;
    for (const answer of asked.buttons) {
      if (answer.action.kind !== "entry" || answer.action.entry.kind !== "option") continue;
      const { option } = answer.action.entry;
      const { data } = box("choice-odds", { pointing: () => ({ over: option.id }) });
      expect(data).toMatchObject({ showing: "weighed", test: { dice: null } });
      expect(data.buttons).toEqual(asked.buttons);
    }
    expect(labels(asked)).toEqual(["Mind", "Might", "Back"]);
  });

  it("shows the roll that Pass leads to, and leaves Pass there to be pressed", () => {
    const asked = box("pass-odds").data;
    const { data } = box("pass-odds", {
      pointing: ({ pending }) => ({
        over: pending?.options.find((o) => o.kind === "pass")?.id ?? null,
      }),
    });
    expect(data).toMatchObject({ showing: "weighed", test: { chance: expect.closeTo(0.08, 2) } });
    expect(data.buttons).toEqual(asked.buttons);
    expect(labels(data)).toEqual(["Pass"]);
  });

  it("is the same with the keyboard's cursor on an answer", () => {
    const { scene } = runExample({
      ...example("choice-odds"),
      ui: { cursorVisible: true, device: "keyboard", menuIndex: 1 },
    });
    expect(nowData(scene)).toMatchObject({
      showing: "weighed",
      test: { target: 9, chance: expect.closeTo(0.58, 2) },
    });
  });

  it("says what else a card adds to a success, beside the chance it leaves", () => {
    expect(box("propose-boost-extra").data.test?.weighed).toEqual({
      label: "Finesse",
      value: 1,
      text: "72% → 83%, +1 lock",
    });
  });

  it("stays on a roll that waits as one more line, with what it makes of the chance", () => {
    const { data, html } = box("propose-boost");
    expect(data).toMatchObject({
      showing: "test",
      test: { weighed: { label: "Skillful", value: 3, text: "72% → 97%" } },
    });
    expect(kinds(data)).toEqual(["roll", "back"]);
    expect(html).toContain('class="r-roll-term" data-weighed="true"');
    expect(html).toContain("<em>72% → 97%</em>");
  });

  it("names a rogue's own ability, and not the card it asks to discard", () => {
    const { scene } = runExample({
      ...example("odds-falo", "Band"),
      pointing: () => ({ over: "rogueAbility:falo" }),
    });
    expect(nowData(scene)?.test?.weighed).toMatchObject({
      label: "Falo's ability",
      value: 2,
      text: "72% → 92%",
    });
  });

  it("says what a card would make of a roll already failed, which stands until the card is played", () => {
    const { data, html } = box("propose-rescue");
    expect(data.says).toEqual(["Succeeds"]);
    expect(data.test?.weighed).toMatchObject({ label: "All According to Plan", value: 2 });
    expect(html).toContain(">Failure</span>");
    expect(box("propose-rescue-less").data.says).toEqual(["Fails, damage 2 → 1"]);
  });

  it("changes nothing for what rolls nothing, or while a step is shown", () => {
    expect(shown("propose-nothing")).toBeNull();
    const scene = sceneOf("propose-rescue", { step: "roll" });
    expect(scene.weighing).toBeNull();
    expect(nowData(scene)).toMatchObject({ showing: "step", test: { weighed: null } });
  });

  it("is only its own player's: a partner's screen is as it was", () => {
    const attention = {
      spider: { player: "a", on: { kind: "location" as const, cell: "B1" as const } },
    };
    expect(shown("turn", { ...AS_LYDIA, attention })).toBeNull();
  });
});
