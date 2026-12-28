/** How an option's roll and its odds are worded, and that odds are shown nowhere but in the "now" box's own row. */
import type { Option } from "@rogues/engine";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findExample, runExample } from "../dev/examples.ts";
import { BandView, bandData } from "../view/Band.tsx";
import { NowView, nowData } from "../view/Now.tsx";
import { Room, roomData } from "../view/Room.tsx";
import { viewerOf } from "../view/scene.ts";
import { viewedRogue } from "./describe.ts";
import { oddsOf } from "./odds.ts";

function scene(component: string, name: string) {
  const example = findExample(component, name);
  if (!example) throw new Error(`No example ${name}`);
  return runExample(example).scene;
}

/** An option of an example's prompt, with its preview. */
function preview(component: string, name: string, match: (o: Option) => boolean) {
  const s = scene(component, name);
  const option = s.state.pending?.options.find(match);
  if (!option) throw new Error(`No such option in ${name}`);
  return { option, preview: s.previews(option) };
}

describe("an option's odds, in words", () => {
  const card = (example: string, defId: string) => {
    const s = scene("Band", example);
    const isCard = (o: Option) =>
      o.kind !== "scrap" && o.card !== undefined && s.state.cards[o.card]?.defId === defId;
    return oddsOf(preview("Band", example, isCard).preview);
  };

  it("go from what they are to what a boost makes them", () => {
    expect(card("odds-boosts", "good-luck-charm")).toMatchObject({ text: "72% → 83%" });
    expect(card("odds-boosts", "skillful")?.label).toBe(
      "Pick a lock: 2d6 + 5 against 8, 97% (now 72%)",
    );
  });

  it("say when nothing changes, or what does instead", () => {
    expect(card("odds-no-change", "good-luck-charm")?.text).toBe("Still 97%");
    expect(card("odds-no-change", "finesse")?.text).toBe("97%, +1 lock");
    expect(card("odds-after-roll-double-ones", "all-according-to-plan")?.text).toBe("Still fails");
  });

  it("are how a roll already made would come out", () => {
    expect(card("odds-after-roll", "all-according-to-plan")).toMatchObject({ text: "Succeeds" });
    expect(card("odds-after-roll-less", "sleight-of-hand")).toMatchObject({
      text: "Fails",
      damage: "2 → 1",
    });
  });
});

describe("the odds of something that asks first", () => {
  it("are none when an answer rolls nothing: then only the answers can say", () => {
    const { option, preview: test } = preview("Band", "ready", (o) => o.kind === "pickLock");
    const answers = [
      { option, preview: test },
      { option, preview: null },
    ];
    expect(oddsOf({ kind: "choice", message: "", answers })).toBeNull();
  });
});

describe("outside the now box's row", () => {
  it("no odds show: on a room, an enemy, a room's own action, a card or a basic action", () => {
    const rooms = ["choice-odds", "choice-odds-here", "choice-odds-enemies", "own-action-odds"];
    const html = [
      ...rooms.map((name) => {
        const s = scene("Room", name);
        const cell = findExample("Room", name)?.cell ?? "";
        const drawn = renderToStaticMarkup(createElement(Room, { room: roomData(s, cell) }));
        // Its name for screen readers says the roll; nothing drawn does.
        return drawn.replace(/aria-label="[^"]*"/g, "");
      }),
      ...["odds-boosts", "odds-turn", "odds-falo", "odds-after-roll", "full-turn"].map((name) => {
        const s = scene("Band", name);
        const band = bandData(s, viewedRogue(s.state, viewerOf(s)));
        return renderToStaticMarkup(createElement(BandView, { band }));
      }),
    ];
    for (const drawn of html) expect(drawn).not.toMatch(/\d%[^;"]*</);
  });

  it("a room or an enemy that answers says its roll to a screen reader", () => {
    expect(roomData(scene("Room", "choice-odds"), "C2").roll).toMatch(/against 8, 92%$/);
    const { pieces } = roomData(scene("Room", "choice-odds-enemies"), "B1");
    const rolls = pieces.filter((p) => p.kind === "enemy").map((p) => p.roll?.slice(-3));
    expect(rolls).toEqual(["97%", "97%", "83%"]);
  });
});

describe("the now box's own buttons", () => {
  const drawn = (name: string) => {
    const s = scene("Now", name);
    const html = renderToStaticMarkup(createElement(NowView, { data: nowData(s) }));
    const buttons = html.match(/<button[^>]*>.*?<\/button>/g) ?? [];
    return { html, buttons: buttons.map((b) => b.replace(/<kbd.*?<\/kbd>|<[^>]*>/g, "")) };
  };

  it("say only the answer, pointed at or not", () => {
    for (const name of ["choice-odds", "choice-odds-pointed", "pass-odds", "test"])
      expect(drawn(name).buttons.join(), name).not.toMatch(/\d/);
    expect(drawn("choice-odds").html).not.toContain("%");
    // The chance of the one pointed at is in the row, once.
    expect(drawn("choice-odds-pointed").html.match(/58%/g)).toHaveLength(1);
  });
});
