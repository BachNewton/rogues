// @vitest-environment happy-dom
/** The motion layer over the real screen, in a page with no layout: every thing is given a place of its own. */
import { type Command, type DebugChange, Game, type Uid } from "@rogues/engine";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { cardsInBox, shownDiscard } from "../game/held.ts";
import { anchor, plan, settledMs, settledTimes } from "../game/motions.ts";
import { LOCK_APART_MS, soundsOf } from "../game/sounds.ts";
import { scaled } from "../game/speed.ts";
import { showCommand, showGame, useGame } from "../game/store.ts";
import { cameraNow } from "../ui/camera.ts";
import { playSound } from "../ui/sound.ts";
import { useUi } from "../ui/store.ts";
import { GameOver } from "./Connected.tsx";
import { Hud } from "./Hud.tsx";
import { MapView } from "./MapView.tsx";
import { MotionLayer } from "./Motion.tsx";
import { nowData } from "./Now.tsx";
import { RESTING_UI, sceneOf } from "./scene.ts";
import { TEAR_BUILDS_MS } from "./settledObjectives.ts";

vi.mock("../ui/sound.ts", () => ({ playSound: vi.fn(), sampleSound: vi.fn() }));
/** The sounds played so far, in order. */
const heard = () => vi.mocked(playSound).mock.calls.map(([name]) => name);

/** A place for each element by where it is among those beside it and around it, so what moves in the page moves on screen. */
function boxOf(this: Element): DOMRect {
  let at = 0;
  for (let el: Element | null = this; el; el = el.parentElement)
    for (let side = el.previousElementSibling; side; side = side.previousElementSibling) at++;
  return new DOMRect(at * 30, at * 10, 24, 24);
}

/** Every animation started: on what, from when to when, and through what. */
const started: { el: Element; delay: number; from: number; to: number; frames: Keyframe[] }[] = [];

/** An animation that ends on the test's clock, as the browser's does on its own. */
function animate(this: Element, frames: Keyframe[], options: KeyframeAnimationOptions): Animation {
  const delay = Number(options.delay ?? 0);
  const from = Date.now() + delay;
  started.push({ el: this, delay, from, to: from + Number(options.duration), frames });
  let end: () => void = () => {};
  let cancel: () => void = () => {};
  const finished = new Promise<void>((resolve, reject) => {
    end = resolve;
    cancel = () => reject(new Error("cancelled"));
  });
  const timer = setTimeout(end, Number(options.duration) + Number(options.delay ?? 0));
  return {
    finished,
    cancel() {
      clearTimeout(timer);
      cancel();
    },
  } as unknown as Animation;
}

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: ReturnType<typeof createRoot> | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  started.length = 0;
  vi.mocked(playSound).mockClear();
  Element.prototype.getBoundingClientRect = boxOf;
  Element.prototype.animate = animate as typeof Element.prototype.animate;
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.useRealTimers();
});

/** An example's game on screen, less its last `drop` steps. */
function onScreen(component: string, name: string, drop = 0) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  const { game } = runExample({
    ...example,
    ui: {},
    steps: example.steps.slice(0, example.steps.length - drop),
  });
  useUi.setState({ viewport: { width: 1280, height: 720 } });
  showGame(game, null);
  const app = document.createElement("div");
  app.className = "r-app";
  document.body.appendChild(app);
  root = createRoot(app);
  act(() =>
    root?.render([
      createElement(MapView, { key: "map" }),
      createElement(Hud, { key: "hud" }),
      createElement(GameOver, { key: "over" }),
      createElement(MotionLayer, { key: "motion" }),
    ]),
  );
  return {
    game,
    does(command: Command) {
      const from = game.state.log.length;
      game.submit(command);
      act(() => showCommand(game, from));
    },
  };
}

const flying = () => [...document.querySelectorAll(".r-flying")];
const unseen = () =>
  [...document.querySelectorAll<HTMLElement>(".r-app *")].filter(
    (el) => el.style.visibility === "hidden",
  );

/** The clock goes on, and what waits for an animation to end hears of it. */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe("the motion layer, over a game played through its rounds", () => {
  /** Plays on, a different kind of thing each time, showing every step; `shown` after each change on screen. */
  async function playOn(changes: number, shown: () => Promise<void>): Promise<void> {
    const { game, does } = onScreen("Room", "stacked-enemies");
    does({ type: "debug", change: { op: "setLocks", cell: "B1", locks: 0 } });
    for (let i = 0; i < changes && !game.state.result; i++) {
      const options = game.state.pending?.options ?? [];
      const move = i % 3 === 0 ? options.find((o) => o.kind === "move") : undefined;
      const option = move ?? options[(i * 7) % options.length];
      if (!option) break;
      const cards = option.pick?.slice(0, option.pickMax ?? option.pick.length);
      does({ type: "choose", player: option.player, option: option.id, ...(cards && { cards }) });
      await shown();
      while (useGame.getState().step) {
        act(() => useGame.getState().advance());
        await shown();
      }
    }
  }

  it("leaves nothing hidden and no copy behind when it is cut short", async () => {
    const moved = new Set<string>();
    await playOn(60, async () => {
      for (const beat of useGame.getState().transition?.plan.beats ?? [])
        for (const m of beat.motions) moved.add(m.kind);
      await wait(200);
      act(() => useGame.setState({ transition: null }));
      expect(flying()).toEqual([]);
      expect(unseen()).toEqual([]);
    });
    expect([...moved]).toEqual(
      expect.arrayContaining([
        "card",
        "carry",
        "turn",
        "enter",
        "leave",
        "strike",
        "tally",
        "phase",
      ]),
    );
  });

  it("nor when it runs to its end", async () => {
    await playOn(40, async () => {
      // A step that passes by itself goes on to the next, until one waits for the player.
      await wait(30_000);
      expect(flying()).toEqual([]);
      expect(unseen()).toEqual([]);
    });
  });
});

describe("a card played, over whole games", () => {
  /** The cards the box shows: the one beside it, and those on a line of a roll that isn't over. */
  function inTheBox(): Uid[] {
    const screen = useGame.getState();
    const data = nowData(sceneOf(screen, RESTING_UI, null, undefined));
    const lasting = screen.state.roundTestBonuses.map((b) => b.card);
    const lines = (data?.showing === "rest" ? [] : (data?.test?.terms ?? [])).flatMap((t) =>
      t.card === undefined || lasting.includes(t.card) ? [] : [t.card],
    );
    return [...(data?.card ? [data.card.uid] : []), ...lines];
  }
  const piles = () => {
    const screen = useGame.getState();
    return new Map(screen.state.rogues.map((r) => [r.id, shownDiscard(screen, r.id)]));
  };

  it("is never both shown by the box and in a discard pile, and is seen to go into it and come out", () => {
    const seen = new Set<string>();
    // Every card these games ever show in the box has been in it by the seventh.
    for (let seed = 1; seed <= 8; seed++) {
      const rogues = seed % 2 ? ["whisper", "spider", "grav"] : ["zara", "lydia", "falo"];
      const game = new Game({ seed, rogues });
      game.keepHands();
      game.record = true;
      for (const rogue of rogues) game.debug({ op: "setGear", rogue, value: 30 });
      for (const defId of ["chokehold", "skillful", "quick", "transmutation", "cool-head"])
        game.debug({ op: "giveCard", rogue: rogues[seed % 3] ?? "", defId });
      showGame(game, null);
      let was = piles();
      const check = () => {
        const now = piles();
        const listed = [...now.values()].flat();
        const { transition, state } = useGame.getState();
        for (const uid of inTheBox()) {
          const defId = state.cards[uid]?.defId ?? "";
          expect(listed, `${defId}, seed ${seed}`).not.toContain(uid);
          if (cardsInBox(useGame.getState()).includes(uid)) seen.add(defId);
        }
        const moved = (transition?.plan.beats ?? []).flatMap((b) =>
          b.motions.flatMap((m) => (m.kind === "card" ? [m] : [])),
        );
        for (const [rogue, pile] of now) {
          const before = was.get(rogue) ?? [];
          const into = moved.filter((m) => m.to === anchor.discard(rogue)).map((m) => m.card);
          const out = moved.filter((m) => m.from === anchor.discard(rogue)).map((m) => m.card);
          const came = pile.filter((uid) => !before.includes(uid));
          const went = before.filter((uid) => !pile.includes(uid));
          expect(into.toSorted(), `into ${rogue}'s, seed ${seed}`).toEqual(came.toSorted());
          expect(out.toSorted(), `out of ${rogue}'s, seed ${seed}`).toEqual(went.toSorted());
        }
        was = now;
      };
      let pick = seed;
      for (let i = 0; i < 150 && !game.state.result; i++) {
        const options = game.state.pending?.options ?? [];
        pick = (pick * 48271) % 2147483647;
        const plays = options.filter((o) => o.kind === "play");
        const among = plays.length > 0 && pick % 3 > 0 ? plays : options;
        const option = among[pick % among.length];
        if (!option) break;
        const cards = option.pick?.slice(0, option.pickMax ?? option.pick.length);
        const from = game.state.log.length;
        game.submit({
          type: "choose",
          player: option.player,
          option: option.id,
          ...(cards && { cards }),
        });
        showCommand(game, from);
        check();
        while (useGame.getState().step) {
          useGame.getState().advance();
          check();
        }
      }
    }
    expect([...seen]).toEqual(
      expect.arrayContaining([
        "chokehold",
        "skillful",
        "quick",
        "transmutation",
        "blood-lance",
        "cool-head",
      ]),
    );
  });
});

describe("a room's locks, changed as it turns over", () => {
  it("are on its back until it has turned, then shown as they were, then as they are", async () => {
    // Sudden Portcullis: locks come as Spider walks in.
    const { game, does } = onScreen("Room", "sudden-portcullis", 1);
    /** Copies of the locks drawn by themselves, over the room. */
    const alone = () =>
      flying().filter(
        (el) => el.matches(".r-room-locks") && (el as HTMLElement).style.visibility !== "hidden",
      ).length;
    const move = game.state.pending?.options.find((o) => o.kind === "move" && o.cell === "C4");
    if (!move) throw new Error("No move into the room");
    does({ type: "choose", player: move.player, option: move.id });
    const beats = useGame.getState().transition?.plan.beats ?? [];
    const turn = beats.find((b) => b.motions.some((m) => m.kind === "turn"));
    const locks = beats.find((b) => b.motions.some((m) => m.kind === "locks"));
    if (!turn || !locks) throw new Error("The room doesn't turn, or its locks don't change");
    await wait(scaled(turn.at + turn.ms) - 20);
    expect(alone()).toBe(0);
    await wait(scaled(locks.at - turn.at - turn.ms));
    expect(alone()).toBe(1);
    await wait(100);
    expect(alone()).toBe(0);
  });
});

describe("one enemy of several sharing a token", () => {
  /** What is seen of the Guards' token in B1: how many it counts, wherever it is drawn. */
  const guards = () =>
    [...document.querySelectorAll<HTMLElement>("[data-piece-count]")]
      .filter((el) => (el.parentElement as HTMLElement).style.visibility !== "hidden")
      .map((el) => el.textContent);

  it("arrives by itself, and is counted once it lands", async () => {
    const { does } = onScreen("Room", "stacked-enemies");
    expect(guards()).toEqual(["3", "2"]);
    does({ type: "debug", change: { op: "spawnEnemy", defId: "imperial-guard", cell: "B1" } });
    expect(guards().toSorted()).toEqual(["2", "3"]);
    await wait(10_000);
    expect(guards()).toEqual(["4", "2"]);
  });
});

describe("an enemy shot out of a token it shared", () => {
  /** The health each token of the guards in sight shows, and how many it counts. */
  const guards = () =>
    [...document.querySelectorAll<HTMLElement>('.r-piece[data-kind="enemy"]')]
      .filter((el) => el.style.visibility !== "hidden")
      .map((el) => [
        el.querySelectorAll('.r-piece-pip[data-on="true"]').length,
        el.querySelector("[data-piece-count]")?.textContent ?? "1",
      ]);

  it("stands unhurt until the bolt lands, heard after the shot", async () => {
    const { game, does } = onScreen("Now", "turn");
    const debug = (change: DebugChange) => does({ type: "debug", change });
    const choose = (what: string, find: (id: string) => boolean) => {
      const option = game.state.pending?.options.find((o) => find(o.id));
      if (!option) throw new Error(`No ${what}`);
      does({ type: "choose", player: option.player, option: option.id });
    };
    debug({ op: "setGear", rogue: "spider", value: 9 });
    debug({ op: "giveCard", rogue: "spider", defId: "hand-crossbow" });
    const bow = Object.values(game.state.cards).findLast((c) => c.defId === "hand-crossbow")?.uid;
    choose("crossbow to play", (id) => id === `play:${bow}`);
    // More than fit in the row, so they share one; and few enough that all of them would attack both rogues.
    for (let i = 0; i < 6; i++) debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    choose("attack", (id) => id === `ability:${bow}:attack`);
    choose("guard", () => true);
    debug({ op: "forceDice", values: [6, 6] });
    choose("roll", (id) => id === "roll");
    vi.mocked(playSound).mockClear();
    expect(guards()).toEqual([[2, "6"]]);
    act(() => useGame.getState().advance());
    await wait(scaled(726) - 20);
    expect(heard()).toEqual(["boltShot"]);
    expect(guards().toSorted()).toEqual([
      [2, "1"],
      [2, "5"],
    ]);
    await wait(40);
    expect(heard()).toEqual(["boltShot", "boltHit"]);
    expect(guards().toSorted()).toEqual([
      [1, "1"],
      [2, "5"],
    ]);
  });
});

describe("an objective settled", () => {
  const cards = () => [...document.querySelectorAll(".r-settled-held")];
  const mark = (id: string) => {
    const el = document.querySelector<HTMLElement>(`[data-motion="objective:${id}"]`);
    if (!el) throw new Error(`No mark for ${id}`);
    return el;
  };
  /** How long until the cards of the change on screen start, as played. */
  const until = () =>
    scaled(Math.max(...(useGame.getState().transition?.plan.settled ?? []).map((s) => s.at)));
  const move = (rogue: string): Command => ({ type: "choose", player: rogue, option: "move:A4" });

  /** Spider kills a human enemy: the dice are a step of their own, then the screen shows what they did. */
  async function killsHuman() {
    const screen = onScreen("Now", "result-objective-lost", 1);
    screen.does({ type: "choose", player: "spider", option: "roll" });
    for (let i = 0; i < 500 && !useGame.getState().transition?.plan.settled; i++) await wait(10);
    return screen;
  }

  it("is seen as its card, and its mark changes as the card is dealt with", async () => {
    await killsHuman();
    await wait(until() - 20);
    expect(cards()).toHaveLength(0);
    expect(mark("value-of-life").style.visibility).toBe("hidden");
    await wait(40);
    expect(cards()).toHaveLength(1);
    const { done, gone } = settledTimes("lost", 1);
    await wait(scaled(done) - 60);
    expect(mark("value-of-life").style.visibility).toBe("hidden");
    await wait(80);
    expect(mark("value-of-life").style.visibility).toBe("");
    await wait(scaled(gone - done));
    expect(document.querySelector(".r-settled")?.childElementCount).toBe(0);
  });

  it("is heard as its card is dealt with, not when it was settled", async () => {
    await killsHuman();
    await wait(until() + 20);
    expect(heard()).toContain("enemyKilled");
    const { act: rips } = settledTimes("lost", 1);
    await wait(scaled(rips - TEAR_BUILDS_MS) - 60);
    expect(heard()).not.toContain("objectiveLost");
    await wait(80);
    expect(heard()).toContain("objectiveLost");
  });

  it("starts at once when the player moves on, and isn't cut short by it", async () => {
    const { does } = await killsHuman();
    await wait(100);
    expect(cards()).toHaveLength(0);
    does({ type: "choose", player: "spider", option: "endTurn" });
    expect(cards()).toHaveLength(1);
    does({ type: "choose", player: "lydia", option: "draw" });
    expect(cards()).toHaveLength(1);
    await wait(scaled(settledTimes("lost", 1).gone) + 20);
    expect(cards()).toHaveLength(0);
  });

  it("waits for one still on screen, its mark unchanged until its turn", async () => {
    const { does } = await killsHuman();
    await wait(until() + 20);
    for (const change of [
      { op: "placeRogue", rogue: "spider", cell: "B4" },
      { op: "reveal", cell: "B4" },
      { op: "setLocks", cell: "B4", locks: 0 },
      { op: "setLocks", cell: "A4", locks: 0 },
    ] as const)
      does({ type: "debug", change });
    does(move("spider"));
    expect(cards()).toHaveLength(1);
    await wait(scaled(settledTimes("lost", 1).gone));
    expect(cards()).toHaveLength(1);
    expect(cards()[0]?.textContent).toContain("Escape");
    expect(mark("escape").style.visibility).toBe("hidden");
    await wait(10_000);
    expect(cards()).toHaveLength(0);
    expect(mark("escape").style.visibility).toBe("");
  });

  it("goes at once when the game on screen is undone", async () => {
    await killsHuman();
    await wait(until() + 20);
    act(() => useGame.setState({ transition: null }));
    expect(document.querySelector(".r-settled")?.childElementCount).toBe(0);
    expect(mark("value-of-life").style.visibility).toBe("");
  });

  it("with the game's end is seen before the game-over screen", async () => {
    const { does } = onScreen("GameOver", "escaped", 1);
    does(move("lydia"));
    const settled = useGame.getState().transition?.plan.settled ?? [];
    expect(settled.length).toBeGreaterThan(1);
    const over = () => document.querySelector(".r-over");
    expect(over()).toBeNull();
    await wait(until() + 20);
    expect(cards()).toHaveLength(settled.length);
    await wait(scaled(settledMs(settled)) - 60);
    expect(over()).toBeNull();
    expect(heard()).not.toContain("victory");
    await wait(80);
    expect(over()).not.toBeNull();
    expect(heard().at(-1)).toBe("victory");
    expect(cards()).toHaveLength(0);
  });
});

describe("what is heard", () => {
  it("comes in time with what moves, and what is still to come is dropped when the player moves on", async () => {
    const { does } = onScreen("Now", "turn");
    const locks = (change: number) =>
      act(() => {
        const { state, transition } = useGame.getState();
        const events = [{ type: "locks", cell: "B1", change } as const];
        const p = plan(events, state);
        useGame.setState({
          transition: {
            n: (transition?.n ?? 0) + 1000,
            plan: p,
            sounds: soundsOf(events, p, state),
          },
        });
      });
    locks(-3);
    await wait(20);
    expect(heard()).toEqual(["lock"]);
    await wait(scaled(LOCK_APART_MS));
    expect(heard()).toEqual(["lock", "lock"]);
    does({ type: "choose", player: "spider", option: "draw" });
    await wait(1000);
    expect(heard()).toEqual(["lock", "lock", "draw"]);
  });
});

describe("the threat deck coming on", () => {
  it("stays where it lands until the first card has been pulled from it", async () => {
    const { does } = onScreen("Now", "round-to-play");
    does({ type: "choose", player: "spider", option: "endTurn" });
    does({ type: "choose", player: "lydia", option: "endTurn" });
    const card = () => document.querySelector(".r-now-card");
    for (let i = 0; i < 1000 && !card(); i++) await wait(20);
    await wait(5_000);
    const deck = started.filter((a) => a.el.matches(".r-threat-deck"));
    const [lands] = deck.filter((a) => a.frames.some((f) => f.transform));
    const open = deck.filter((a) => a.frames.some((f) => f.translate));
    // The card's face, the second half of its turn on the way.
    const pulled = started.find((a) => a.el.matches(".r-now-card.r-flying"));
    // Out in one stretch, from before it is seen, so it can't start back and return.
    expect(open).toHaveLength(1);
    expect(open[0]?.from).toBe(lands?.from);
    const { from = 0, to = 0, frames = [] } = open[0] ?? {};
    const leaves = from + (to - from) * Number(frames.findLast((f) => f.translate)?.offset);
    expect(leaves).toBeCloseTo(pulled?.to ?? 0, 0);
  });
});

describe("a piece dragged to where it goes", () => {
  it("sets off from where it was let go, whole, not from the shade in its room", async () => {
    const { does } = onScreen("GameOver", "escaped", 2);
    const middle = (el: Element | null) => {
      const box = el?.getBoundingClientRect() ?? new DOMRect();
      return box.left + box.width / 2;
    };
    act(() =>
      useUi.getState().setTaken({
        source: { kind: "rogue", rogue: "spider" },
        targets: [],
        how: "drag",
        over: null,
      }),
    );
    const letGo = middle(document.querySelector(".r-ghost > :first-child"));
    expect(letGo).not.toBe(middle(document.querySelector('.r-piece[data-taken="drag"]')));
    does({ type: "choose", player: "spider", option: "move:A4" });
    const copy = flying().find((el) => el.classList.contains("r-piece")) as HTMLElement;
    const world = document.querySelector(".r-world")?.getBoundingClientRect().left ?? 0;
    const zoom = cameraNow()?.zoom ?? 1;
    const { left, width, opacity } = copy.style;
    const at = world + (Number.parseFloat(left) + Number.parseFloat(width) / 2) * zoom;
    expect(at).toBeCloseTo(letGo);
    expect(opacity).toBe("1");
    act(() => useUi.getState().setTaken(null));
  });
});

describe("a token that falls", () => {
  it("is gone before the others in its room close up", async () => {
    const { game, does } = onScreen("Now", "turn");
    const debug = (change: DebugChange) => does({ type: "debug", change });
    debug({ op: "spawnEnemy", defId: "imperial-guard", cell: "B1" });
    debug({ op: "spawnEnemy", defId: "varick", cell: "B1" });
    const [guard, varick] = game.state.enemies;
    if (!guard || !varick) throw new Error("No enemies");
    debug({ op: "setGear", rogue: "spider", value: 5 });
    const fight = async () => {
      const attack = game.state.pending?.options.find((o) => o.id === `attack:${guard.uid}`);
      if (!attack) throw new Error("No attack");
      does({ type: "choose", player: "spider", option: attack.id });
      debug({ op: "forceDice", values: [6, 6] });
      does({ type: "choose", player: "spider", option: "roll" });
      act(() => useGame.getState().advance());
    };
    for (let i = 0; i < 4 && game.state.enemies.length > 1; i++) {
      started.length = 0;
      await fight();
    }
    expect(game.state.enemies.map((e) => e.uid)).toEqual([varick.uid]);
    const plan = useGame.getState().transition?.plan;
    const fall = plan?.beats.find((b) => b.motions.some((m) => m.kind === "leave"));
    if (!fall) throw new Error("Nothing fell");
    const slides = started.filter(({ el }) =>
      (el as HTMLElement).dataset.motion?.split(" ").includes(anchor.enemy(varick.uid)),
    );
    expect(slides.length).toBeGreaterThan(0);
    for (const { delay } of slides) expect(delay).toBe(scaled(fall.at + fall.ms));
  });
});
