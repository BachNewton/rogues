/** A choice about a pile's cards: its list opens, is answered in, and goes. */
import { type GameState, toReplay } from "@rogues/engine";
import { beforeEach, describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { useGame } from "../game/store.ts";
import { activateCard, answerOption } from "../view/cardActions.ts";
import { nowData } from "../view/Now.tsx";
import { pilesData, pileViewerData } from "../view/Pile.tsx";
import type { Scene } from "../view/scene.ts";
import "./pileList.ts";
import { useUi } from "./store.ts";

function show(name: string): void {
  const example = findExample("Now", name);
  if (!example) throw new Error(`No example ${name}`);
  useGame.getState().loadReplay(toReplay(runExample(example).game));
}
const spider = (): GameState["rogues"][number] => {
  const rogue = useGame.getState().state.rogues[0];
  if (!rogue) throw new Error("No rogue");
  return rogue;
};
/** The live game's scene, as the views are drawn from it. */
const scene = (): Scene => {
  const { state, seats, previews } = useGame.getState();
  const ui = useUi.getState();
  const rest = { step: null, lastResult: null, online: null, canBackOut: false };
  return { state, seats, previews, ui, ...rest };
};
const list = () => pileViewerData(scene(), spider());
const buttons = () => nowData(scene()).buttons.map((b) => b.label);

beforeEach(() => {
  show("turn");
  useUi.setState({ pileOpen: null, marked: [], menuIndex: 0 });
});

describe("Cool Head's cards", () => {
  it("are marked in the discard pile's list, which opens with the question, and go in one answer", () => {
    show("choice-pile");
    expect(useUi.getState().pileOpen).toBe("discard");
    expect(nowData(scene())).toMatchObject({ title: "Shuffle up to 3 cards back" });
    expect(nowData(scene()).hint).toMatch(/click cards in the list/);
    expect(buttons()).toEqual(["Shuffle none back"]);
    expect(list()?.cards.every((c) => c.pick?.ready && !c.pick.marked)).toBe(true);

    const pile = [...spider().discard];
    const four = pile.slice(0, 4);
    for (const uid of four) activateCard(uid);
    // The fourth is one too many: it's dimmed, and takes no mark.
    expect(useUi.getState().marked).toEqual(four.slice(0, 3));
    expect(list()?.cards.filter((c) => c.pick?.ready)).toHaveLength(3);
    expect(buttons()).toEqual(["Shuffle back: 3"]);

    const option = useGame.getState().state.pending?.options[0];
    if (!option) throw new Error("Nothing asked");
    // There is no page here for the cards to fly across.
    Object.assign(globalThis, { document: { querySelector: () => null } });
    answerOption(option);
    Reflect.deleteProperty(globalThis, "document");
    expect(useGame.getState().game.commands.at(-1)).toMatchObject({
      option: "choice:cards",
      cards: four.slice(0, 3),
    });
    expect(spider().discard).toEqual(pile.slice(3));
    expect(useUi.getState()).toMatchObject({ pileOpen: null, marked: [] });
  });

  it("can wait while the list is closed: the pile is ringed, and opens it again", () => {
    show("choice-pile");
    const discard = () => pilesData(scene(), spider()).discard;
    expect(discard().asked).toBe(false);
    useUi.getState().togglePile(null);
    expect(list()).toBeNull();
    expect(discard().asked).toBe(true);
    // Nothing brings it back but the player.
    useGame.setState({});
    expect(useUi.getState().pileOpen).toBeNull();
    useUi.getState().togglePile("discard");
    expect(list()?.cards.every((c) => c.pick)).toBe(true);
  });

  it("are nothing for a partner to press: they read the question", () => {
    const { state } = useGame.getState();
    show("choice-pile");
    const asked = useGame.getState().state;
    const watching: Scene = {
      ...scene(),
      state: { ...asked, pending: asked.pending && { ...asked.pending, options: [] } },
      seats: ["lydia"],
    };
    expect(state).not.toBe(asked);
    expect(nowData(watching)).toMatchObject({ title: "Shuffle up to 3 cards back", buttons: [] });
  });
});

describe("Holding Cells' item", () => {
  it("is picked in the deck's list, where only items are lit; 5 gear is a button", () => {
    show("choice-deck");
    expect(useUi.getState().pileOpen).toBe("deck");
    expect(buttons()).toEqual(["Gain 5 gear"]);
    expect(nowData(scene()).hint).toBe("To choose, click a card in the list");
    const cards = list()?.cards ?? [];
    const items = cards.filter((c) => c.pick?.ready);
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThan(cards.length);
    const uid = items[0]?.uid ?? -1;
    activateCard(uid);
    expect(spider().hand).toContain(uid);
    expect(useUi.getState().pileOpen).toBeNull();
  });
});
