---
name: film-clip
description: Film a short captioned clip of the live Rogues game with `pnpm film` and show it in the chat. A clip is a player's interaction (clicking a room, playing a card, a roll, opening a panel) with captions that change as they act and a visible pointer, at the game's speed, in slow motion, or as a before and after of two checkouts. Use when asked to record, film or show a clip, a video or a recording of the game, to show how something moves or animates, or to add a clip. For a still image, use the component-screenshot skill.
---

# Film a clip of the game

`pnpm film <clip>` films the live game in a headless browser of its own and
writes one MP4 per clip:

```
pnpm film lock            one clip
pnpm film lock room       several, filmed at once, numbered in that order
pnpm film                 lists the clips
```

It starts the dev server of the checkout it runs in, on a port of its own, and
stops it afterwards: don't start `pnpm dev`, and don't use the built-in browser
or the user's Chrome for this. Run it in the checkout you want to film (a
worktree films itself; it needs `pnpm install` there first). A clip of 20
seconds takes about a minute. `pnpm film --help` lists every option; how it
works is in "Screenshots and recordings" in `docs/tech-stack.md`.

## A clip is a small file

Each clip is a file in `apps/web/scripts/capture/clips/`, named for what
`pnpm film` calls it. To film something new, add a clip: never write a
recorder. The whole of `clips/room.ts`:

```ts
import { clip } from "../clip.ts";

export default clip({
  about:
    "A card that asks which room: held up, pointing at each shows the roll it would be",
  start: { example: "Room/choice-odds", drop: 1, more: [{ op: "forceDice", values: [4, 4] }] },
  async play(d) {
    d.caption("Spider's turn. Lockpicks is in play, and two locked rooms are in reach.");
    await d.hold(2400);
    d.caption("She clicks Lockpicks. The rooms it can go to are ringed.");
    await d.click("inplay:Lockpicks");
    await d.away();
    await d.hold(2400);
    d.caption("Pointing at a room shows what picking its lock would roll.");
    await d.hover("room:C1");
    await d.hold(2600);
    await d.hover("room:C2");
    await d.hold(2600);
    d.caption("She clicks one, and that roll is the one that waits.");
    await d.click("room:C2", { after: 900 });
    await d.away();
    await d.hold(2800);
  },
});
```

- **`start`** is where the game begins, and always comes from the engine: a
  component example (`Component/name`, from `apps/web/src/dev/examples.ts`;
  `pnpm shot --list` prints them), with `drop` leaving out its last steps so
  the clip plays them by hand, and `more` adding debug changes (`forceDice`
  makes a roll come out as the caption says). Or `{ report: "<file>" }`, a
  saved bug report. If no example is near the state you need, add one (the
  component-screenshot skill says how).
- **`play(d)`** is the player's part:
  - `d.caption(text)` changes the note above the film from now on. Say what is
    about to happen, do it, then `hold` long enough to read the caption and see
    the result: about 2.5 seconds for a line, 4 or more when there is something
    to find on screen.
  - `d.click(target)`, `d.press(target, ms)` (held down that long),
    `d.hover(target)`, `d.drag(from, to)`, `d.carry(from, over)` (a drag that
    doesn't let go), `d.key("o")`:
    what a player does. The pointer glides there and shows each press. Each
    takes `{ after: ms }`, how long to watch before the next step.
  - `d.away()` moves the pointer off whatever it is on, so a details card
    doesn't cover what the caption is about.
  - `d.hold(ms)` waits, in the game's time.
  - `d.read(target)` gives a thing's text, and `d.page` is the Playwright page,
    for what nothing else covers.
- **A target names a thing by what it is, never by where it is**: `room:<cell>`,
  `rogue:<id>`, `enemy`, `card:<name>`, `hand:<name>`, `inplay:<name>`, `deck`,
  `discard`, `button:<name>` (Roll, End turn, the log, and the
  actions Attack, Pick lock and Sneak), `motion:<data-motion anchor>`, `details:<data-details key>`,
  `text:<text>`; add ` #2` for the second match. These resolve through the
  anchors and accessible names the views already carry. If a thing has none,
  give its view the attribute rather than reaching for a position or a class.
- **`slow: 4`** is for a clip about how something moves: each stretch in which
  the player acts is shown at the game's speed, then again 4× slower from just
  before the act, and the note says which. `d.hover(target, { act: true })` counts as acting, for a
  clip about what pointing at a thing does. Keep each `after` short in such a
  clip. `--slow` does the same to any clip for one run.
- **`crop: "<target>"`** keeps only the part of the window that thing covers
  (`--crop` for one run), and `size` films another window than 1280 × 720.

## Before and after

`pnpm film <clip> --before <checkout>` films the clip in another checkout too
(one with the old code, and `pnpm install` run) and shows the two together
under the same captions, each moment lined up on the player's act: side by
side when both fit the width of one window (crop to make them fit), else one
above the other.

## Checking and showing a film

You can't watch the film, so the command gives you what to check it by:

1. It prints each film's absolute path, in `reports/film/<run>/`, and under it
   every caption and step in order, with what the "now" box said after each
   step. Read that first: it shows whether each click did what the caption
   claims.
2. `reports/film/<run>/checks/` holds one still per caption, taken from the
   film itself as that caption ends. `Read` them: each should show what its
   caption says.
3. A clip that stops part way (a target that isn't on screen) is not filmed:
   the command says where it stopped, and leaves the screen as it was then in
   the run's `work/` folder.
4. If a line says **NOT TO BE SHOWN AS IT IS**, files were saved in that
   checkout while it was filmed (another session is editing it), and the page
   was redrawn under the film: film it again.
5. **Send the film to the user** with `SendUserFile`. Several films of one
   request go in one call, in order.

Whatever needs saying about a film is in its captions, not in the message
around it.
