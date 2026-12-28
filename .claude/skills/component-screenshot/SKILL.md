---
name: component-screenshot
description: Take a captioned still of Rogues with `pnpm shot` and show it in the chat. Either one UI component alone (a Room, the round strip, the "now" box, the log, the objectives, the band, the piles, a pile's list, a rogue's menu, a details card, the game menu and its screens, the title screen, game over, the debug panel, the room's and a report's notices) in a named example state run through the real engine, or the whole game in such a state with a menu, a panel or a details card open. Use when asked to show, review or screenshot a component, a state of one, or a screen of the game, to show a before and after of one, or to add an example state for a component. For a moving picture, use the film-clip skill.
---

# Screenshot a component, or the whole game

`pnpm shot` takes stills with a headless browser of its own and writes one PNG
per capture, its caption on a note above it:

```
pnpm shot Band/odds-boosts --caption "Spider waits to roll: each card that would help is lit."
```

It starts the dev server of the checkout it runs in, on a port of its own, and
stops it afterwards: don't start `pnpm dev`, and don't use the built-in browser
or the user's Chrome for this. Run it in the checkout you want to see (a
worktree shows itself; it needs `pnpm install` there first). `pnpm shot --help`
lists every option; how it works is in "Screenshots and recordings" in
`docs/tech-stack.md`.

## What a capture can be

- **`Component/example`**: one view alone, in an example state, centred on the
  map's background, in a window of the size that component reads well at. Every
  HUD part is a pure view that draws only its props, and the isolation route
  (`/?render=<Component>&example=<name>` in `pnpm dev`) draws one without
  loading the game, with every motion at its end. `pnpm shot --list` prints
  every component and example; `pnpm shot --list Band` prints one component's.
  If the state you need isn't there, add it first (below).
- **`game:Component/example`**: the whole game at 1280 × 720, in the state that
  example's steps leave, as a player sees it. A menu the example has open is
  open.
- **`report:<file>`**: the whole game as a saved bug report rebuilds it (a
  path, or a file name in `reports/`).

Options after a capture are that capture's; before the first, every capture's:

- `--caption "…"`: what the image shows. Always give one.
- `--do "<step>"`: a step to play before the capture, as a player would, with a
  pointer drawn where their hand is. Repeat it for several, in order: `click
  room:B1`, `hover hand:Skillful` (its details card opens), `key l`, `drag
  hand:Shiv to discard`, `carry button:Attack over enemy` (drag it there and
  don't let go), `away` (move the pointer off things), `hold 800`, `until text:No enemy moves` (wait for
  something to come on screen, for a step that passes by itself).
  A target names a thing by what it is, never by where: `room:<cell>`,
  `rogue:<id>`, `enemy`, `card:<name>`, `hand:<name>`, `inplay:<name>`, `deck`,
  `discard`, `button:<name>` (Attack, Pick lock and Sneak too),
  `motion:<data-motion anchor>`, `details:<data-details key>`, `text:<text>`;
  add ` #2` for the second match.
- `--drop <n>` and `--more '<json>'`, for a game: stop the example `n` steps
  short of its end, and make debug changes after its steps, when the state you
  want is near an example but isn't one.
- `--size 1280x720`: another window. Keep it landscape and over 500px tall, or
  the HUD switches to its phone layout.
- `--before <checkout>`: capture it in another checkout too (one with the old
  code, and `pnpm install` run), and set the two side by side as Before and
  After under the one caption.

Several captures go in one command, and come out numbered in that order:

```
pnpm shot Now/choice-odds --caption "The choice alone: each answer shows its own chance." \
  game:Band/odds-boosts --drop 1 --do "carry button:Pick lock over room:B1" --caption "In the game: holding an action over a room shows its roll in the box."
```

## Checking and showing them

1. The command prints each image's absolute path, in `reports/shots/<run>/`,
   and under it what each step did and what the "now" box said after it. A
   capture it couldn't take says why (a wrong example name, a target that isn't
   on screen) and the command exits with an error.
2. **Look at each image yourself** (`Read` the PNG) before showing it: check it
   is the state you meant and the caption is true of it.
3. **Send them to the user**: all of a request's images in one `SendUserFile`
   call, in order, with `display: "render"`.

If a line under a path says **NOT TO BE SHOWN AS IT IS**, files were saved in
that checkout while the capture was made (another session is editing it), and
the page was redrawn under it: take it again.

### Rules for showing screenshots

- **One capture per image.** Never a sheet that tiles several captures. The one
  exception is a before and after of the same screen, side by side in one
  image: `--before`.
- **All of a request's images in one send, in order, with nothing between
  them.** No text or commentary between the images.
- **Whatever needs saying about an image goes inside it, as its caption**
  (`--caption`), not in the message around it. The caption is a sticky note
  above the capture, not part of the game: under it is the whole window, at
  the size the device shows it.

## Adding an example

Examples live in `apps/web/src/dev/examples.ts`, one list per component. Each is
a game setup plus a few steps, run through the real engine:

```ts
{
  name: "test-boosted",
  about: "Skillful added as a boost, with the Good Luck Charm in play",
  setup: quiet(),
  steps: [
    ...give("spider", "good-luck-charm", "skillful"),
    debug({ op: "setGear", rogue: "spider", value: 10 }),
    play("spider", "good-luck-charm"),
    choose("spider", "pickLock:B1"),
    play("spider", "skillful"),
  ],
},
```

- **Never write a game state by hand.** Every step becomes an engine command, so
  each example is a state the rules can produce, and a rule change shows up in it.
  The steps: `choose(rogue, optionId)`, `play(rogue, defId)` (from hand), `use(rogue,
  defId)` (an ability in play), `answerCard`, `roll`, `pass()`, `ability(rogue)`
  (Falo's), `endRound([...])`, `give(rogue, ...defIds)` and `debug(change)` for the
  engine's debug ops (`setGear`, `setHealth`, `placeRogue`, `spawnEnemy`,
  `forceDice`, `setLocks`, `reveal`, `setAlarm`, `giveInjury`, `discardCard`).
- `quiet()` is a fixed map with opening hands that have no Fast cards, so no
  window opens unasked; it takes other `rogues`, `decks` and `encounters`.
- `ui` sets only what the engine doesn't own: the cursor (`cursorOnHand`,
  `cursorOnTable`, or a pile or the Look tab), an open menu, the highlighted
  button of the "now" box, the open panel at the left (`leftPanel`: the log or
  the objectives) or pile's list (`pileOpen`), the device, detail mode. `cell` names a Room's room; `rogue`
  names whose cards and piles to show. `pointing` is what the player points at, for the roll the "now" box shows of it (`onCard`, `onEnemy`, `onOption`). `details` gives the key (`view/detailsKey.ts`)
  of the thing a details card is about, and `attention` what the other players are on.
- If a state truly can't be reached, add a debug op to the engine
  (`packages/engine/src/engine/debug.ts`): plain data, recorded and replayed like
  any command.
- `apps/web/src/dev/examples.test.ts` runs every example through the engine and
  renders it; it fails on any refused step. Run it with `pnpm check`.

## Adding a component

A view that can be shown here takes everything it draws as props and reads no
store, nor imports a file that does (`net/online.ts` sets up listeners when
it's imported): data derived from a `Scene` (`apps/web/src/view/scene.ts`) by a function
beside it, cursor and selection state, and callbacks. The live game's thin
wrapper builds the scene from the stores (`useScene`) and passes the callbacks;
the wrappers of the views around the game (the game menu, game over, the
notices) are in `view/Connected.tsx`.
Register the view in `apps/web/src/dev/components.tsx` (its window size, how it
renders, and when an example can't show it) and give it examples.
