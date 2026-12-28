// @vitest-environment happy-dom
/** Picking up and placing with the pointer, on the real screen in a page with no layout: rooms stand in a row, and a test says what is under the pointer. */
import type { DebugChange, GameState } from "@rogues/engine";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { anchor } from "../game/motions.ts";
import { showGame, useGame } from "../game/store.ts";
import { useUi } from "../ui/store.ts";
import "../ui/sync.ts";
import { Hud } from "../view/Hud.tsx";
import { MapView } from "../view/MapView.tsx";
import { dispatch } from "./intents.ts";
import { useTaking } from "./useTaking.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const ROOM = 200;

/** Rooms in a row, each with its enemies at its right; everything else below them. */
function boxOf(this: Element): DOMRect {
  const room = this.closest(".r-room");
  if (!room) return new DOMRect(0, 600, 100, 100);
  const x = [...document.querySelectorAll(".r-room")].indexOf(room) * ROOM;
  if (this.closest('.r-piece[data-kind="enemy"]')) return new DOMRect(x + 130, 100, 24, 24);
  return new DOMRect(x, 0, ROOM - 20, ROOM - 20);
}

/** What the pointer is on, over whatever else is there. */
let under: Element | null = null;
let root: ReturnType<typeof createRoot> | null = null;

function Screen() {
  useTaking();
  return [createElement(MapView, { key: "map" }), createElement(Hud, { key: "hud" })];
}

beforeEach(() => {
  Element.prototype.getBoundingClientRect = boxOf;
  Element.prototype.animate = (() => ({
    finished: Promise.resolve(),
    cancel() {},
  })) as unknown as typeof Element.prototype.animate;
  document.elementFromPoint = () => under;
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

/** An example's game on screen, less its last `drop` steps and with `changes` made to it. */
function show(name: string, { drop = 0, changes = [] as DebugChange[], component = "Now" } = {}) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  const steps = example.steps.slice(0, example.steps.length - drop);
  const { game } = runExample({ ...example, ui: {}, steps });
  for (const change of changes) game.debug(change);
  useUi.setState({
    viewport: { width: 1280, height: 720 },
    taken: null,
    ending: false,
    menu: null,
    pileOpen: null,
    leftPanel: null,
    system: null,
  });
  showGame(game, null);
  useGame.setState({ source: "replay" });
  const app = document.createElement("div");
  document.body.appendChild(app);
  root = createRoot(app);
  act(() => root?.render(createElement(Screen)));
}

function find(selector: string): Element {
  const el = document.querySelector(selector);
  if (!el) throw new Error(`Nothing on screen is ${selector}`);
  return el;
}
const room = (cell: string) => find(`.r-room[data-motion="${anchor.room(cell as "B1")}"]`);
const action = (name: string) => find(`[data-take="action:${name}"]`);
const token = () => find('[data-take="rogue:spider"]');
const spiders = (state: GameState) => state.rogues.find((r) => r.id === "spider");
function card(defId: string): Element {
  const { state } = useGame.getState();
  const rogue = spiders(state);
  const uids = [...(rogue?.hand ?? []), ...(rogue?.inPlay.map((c) => c.uid) ?? [])];
  return find(`[data-take="card:${uids.find((u) => state.cards[u]?.defId === defId)}"]`);
}

type At = { x: number; y: number };
const middle = (el: Element): At => {
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

/** One pointer event on a thing, at its middle or at a point it lies over. */
function send(type: string, el: Element, at: At = middle(el)): void {
  under = el;
  const init = { bubbles: true, cancelable: true, button: 0, clientX: at.x, clientY: at.y };
  const event =
    type === "click"
      ? new MouseEvent(type, init)
      : new PointerEvent(type, { ...init, pointerId: 1, pointerType: "mouse" });
  act(() => void el.dispatchEvent(event));
}
const down = (el: Element, at?: At) => send("pointerdown", el, at);
const move = (el: Element, at?: At) => send("pointermove", el, at);
/** Lets go; the page hears a click after it. */
function up(el: Element, at?: At): void {
  send("pointerup", el, at);
  if (el.isConnected) send("click", el, at);
}
function click(el: Element, at?: At): void {
  down(el, at);
  up(el, at);
}
function drag(from: Element, to: Element, at?: At): void {
  down(from);
  move(to, at);
  up(to, at);
}

const taken = () => useUi.getState().taken;
const commands = () => useGame.getState().game.commands;
const last = () => commands().at(-1);

/** Locks on the rogue's room and the next: two places to pick one. */
const TWO_LOCKS: DebugChange[] = [{ op: "setLocks", cell: "B2", locks: 2 }];

describe("picking up and placing", () => {
  it("holds a thing up with a click, and does it with a click on a place it goes", () => {
    show("turn", { changes: TWO_LOCKS });
    const before = commands().length;
    click(action("pickLock"));
    expect(taken()).toMatchObject({ how: "click", source: { action: "pickLock" } });
    expect(commands()).toHaveLength(before);
    click(room("B2"));
    expect(last()).toMatchObject({ option: "pickLock:B2" });
    expect(commands()).toHaveLength(before + 1);
    expect(taken()).toBeNull();
  });

  it("does it where a drag is let go", () => {
    show("turn", { changes: TWO_LOCKS });
    down(action("pickLock"));
    move(room("B1"));
    move(room("B2"));
    expect(taken()).toMatchObject({ how: "drag", over: "pickLock:B2" });
    up(room("B2"));
    expect(last()).toMatchObject({ option: "pickLock:B2" });
  });

  it("puts a thing back on a click or a drop anywhere else", () => {
    show("turn", { changes: TWO_LOCKS });
    const before = commands().length;
    click(action("pickLock"));
    click(find(".r-map"), { x: 1100, y: 400 });
    expect(taken()).toBeNull();
    drag(action("pickLock"), find(".r-map"), { x: 1100, y: 400 });
    expect(taken()).toBeNull();
    expect(commands()).toHaveLength(before);
  });

  it("leaves the map to be dragged from a place a held thing goes", () => {
    show("turn", { changes: TWO_LOCKS });
    const before = commands().length;
    click(action("pickLock"));
    down(room("B2"));
    move(room("B2"), { x: 0, y: 0 });
    up(room("B2"), { x: 0, y: 0 });
    expect(taken()).not.toBeNull();
    expect(commands()).toHaveLength(before);
  });
});

describe("a card played anywhere on the map", () => {
  const CARD = "propose-nothing";

  it("is played by a click on a room", () => {
    show(CARD);
    click(card("hidden-cache"));
    expect(taken()?.targets).toMatchObject([
      { place: { at: "map" } },
      { place: { at: "discard" } },
    ]);
    click(room("B2"));
    expect(last()).toMatchObject({ option: expect.stringMatching(/^play:/) });
  });

  it("is played by a click between the rooms, or on the rogue's own token", () => {
    for (const on of [() => find(".r-map"), token]) {
      show(CARD);
      click(card("hidden-cache"));
      click(on());
      expect(last()).toMatchObject({ option: expect.stringMatching(/^play:/) });
      act(() => root?.unmount());
      document.body.replaceChildren();
    }
  });

  it("leaves a click on a room's own action to that action", () => {
    show(CARD, {
      changes: [
        { op: "placeRogue", rogue: "spider", cell: "C1" },
        { op: "reveal", cell: "C1" },
      ],
    });
    click(card("hidden-cache"));
    click(find('.r-room-action[data-ready="true"]'));
    expect(last()).toMatchObject({ option: "location:take" });
  });
});

describe("a drag that is cancelled", () => {
  for (const type of ["back", "systemMenu"] as const) {
    it(`stays cancelled until the button is pressed again, by ${type}`, () => {
      show("turn", { changes: TWO_LOCKS });
      const before = commands().length;
      down(action("pickLock"));
      move(room("B1"));
      act(() => dispatch({ type }));
      expect(taken()).toBeNull();
      move(room("B2"));
      expect(taken()).toBeNull();
      up(room("B2"));
      expect(commands()).toHaveLength(before);
      drag(action("pickLock"), room("B2"));
      expect(last()).toMatchObject({ option: "pickLock:B2" });
    });
  }

  it("isn't a press on the thing when it is let go without moving again", () => {
    show("turn", { changes: TWO_LOCKS });
    const tile = action("pickLock");
    down(tile);
    move(room("B1"));
    act(() => dispatch({ type: "back" }));
    up(tile);
    expect(taken()).toBeNull();
  });

  /** Spider's Shiv is in play and Encumbered's roll waits: rolled, the game asks which item to discard. */
  const roll = () => {
    const option = useGame.getState().state.pending?.options.find((o) => o.kind === "roll");
    if (!option) throw new Error("No roll waits");
    act(() => useGame.getState().choose(option));
    while (useGame.getState().step) act(() => useGame.getState().advance());
    expect(useGame.getState().state.pending?.kind).toBe("choice");
  };

  it("doesn't answer what the game goes on to ask", () => {
    show("choice-one-card", { drop: 1 });
    const shiv = card("shiv");
    down(shiv);
    // Picked up while the last thing was asked.
    const source = {
      kind: "card",
      card: Number(shiv.getAttribute("data-take")?.slice(5)),
    } as const;
    act(() => useUi.getState().setTaken({ source, targets: [], how: "drag", over: null }));
    roll();
    const before = commands().length;
    move(room("B1"));
    up(room("B1"));
    expect(commands()).toHaveLength(before);
  });

  it("nor does a press begun before it was asked", () => {
    show("choice-one-card", { drop: 1 });
    down(card("shiv"));
    roll();
    const before = commands().length;
    up(card("shiv"));
    expect(commands()).toHaveLength(before);
    click(card("shiv"));
    expect(commands()).toHaveLength(before + 1);
  });

  it("doesn't survive the turn passing to another rogue", () => {
    show("turn", { changes: TWO_LOCKS });
    down(action("pickLock"));
    move(room("B1"));
    const end = useGame.getState().state.pending?.options.find((o) => o.kind === "endTurn");
    if (!end) throw new Error("No turn to end");
    act(() => useGame.getState().choose(end));
    const before = commands().length;
    move(room("B2"));
    expect(taken()).toBeNull();
    up(room("B2"));
    expect(commands()).toHaveLength(before);
  });
});

describe("what lies over the map", () => {
  beforeEach(() => {
    show("turn", {
      changes: [...TWO_LOCKS, { op: "discardCard", rogue: "spider", defId: "shiv" }],
    });
    act(() => useUi.getState().togglePile("discard"));
  });

  it("takes a click for itself: Close closes the list, and nothing behind it is done", () => {
    const before = commands().length;
    click(action("pickLock"));
    click(find(".r-viewer button"), middle(room("B2")));
    expect(commands()).toHaveLength(before);
    expect(useUi.getState().pileOpen).toBeNull();
  });

  it("isn't a place to drop on what is behind it", () => {
    const before = commands().length;
    drag(action("pickLock"), find(".r-viewer"), middle(room("B2")));
    expect(commands()).toHaveLength(before);
    expect(taken()).toBeNull();
  });
});

describe("the acting rogue's token", () => {
  it("answers with its room when a choice picks that room", () => {
    show("choice-odds-here", { component: "Room" });
    expect(useGame.getState().state.pending?.kind).toBe("choice");
    const answer = useGame.getState().state.pending?.options.find((o) => o.cell === "C1");
    click(token());
    expect(last()).toMatchObject({ option: answer?.id });
  });

  it("is still picked up on its turn", () => {
    show("turn", { changes: [{ op: "setLocks", cell: "B1", locks: 0 }] });
    click(token());
    expect(taken()?.source).toEqual({ kind: "rogue", rogue: "spider" });
  });
});
