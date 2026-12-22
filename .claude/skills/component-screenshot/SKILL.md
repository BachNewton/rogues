---
name: component-screenshot
description: Render one Rogues UI component (a Room, the round strip, the "now" box, the log, the objectives, the band, the piles, a pile's list, a rogue's menu, a details card, a room's or card's menu, the game menu and its screens, the title screen, game over, the debug panel, the room's and a report's notices) alone, in a named example state run through the real engine, and screenshot it to show in the chat. Use when asked to show, review or screenshot a component or a state of one, or to add an example state for a component.
---

# Screenshot a component in isolation

Every HUD part is a pure view: it draws only its props, which a function derives
from a *scene* (the game state, the last result, and UI state such as the cursor
or an open menu). In `pnpm dev`, the isolation route draws one view alone, in an
example state, centred on the map's background:

```
http://localhost:5173/?render=<Component>&example=<name>
```

Optional: `&caption=<url-encoded text>` (a note across the top of the window, styled as
dev chrome, a sticky note, so it can't be taken for part of the game),
`&width=` and `&height=` (a fixed frame, in pixels). `/?render` alone lists every
component and its examples as links, with the window size each reads well at.

The route never loads the game or its stores, so no room is made or joined, and
nothing in `apps/web/src/dev/` reaches a production build. It shows
every motion at its end (entrances, dice, outcomes), so a still is never caught
half way.

## Taking the screenshots

Use the built-in browser (`mcp__Claude_Browser__*`; load the `built-in-browser`
skill first), never the user's own Chrome.

1. **Start or reuse the dev server:** `preview_start` with `name: "web"` (from
   `.claude/launch.json`). If it's already running, it's reused.
2. **Pick the examples.** Read `apps/web/src/dev/examples.ts`, or open
   `http://localhost:5173/?render` and `get_page_text`. If the state you need
   isn't there, add it first (below).
3. **Open one tab per image**, in the order they'll be shown:
   `preview_start` with `url` set to the isolation URL, with a `&caption=` that
   says what the image shows. Then, in each tab:
   - `resize_window` to the size the index lists for that component. Keep it
     landscape and over 500px tall, or the HUD switches to its phone layout. The
     round strip, the band and a pile's list need about 1280px of width, and
     the band's cards follow the window's height, because their sizes come
     from the window, as in the game.
   - Check it rendered: `get_page_text`. A refused example or a wrong name shows
     an error instead of the view.
4. **Capture them all in one `browser_batch`** that holds nothing but one
   `computer` action per image, `action: "screenshot"`, with that tab's `tabId`
   and no `scale`. Each image is that tab's whole viewport: the caption's note
   along the top, and the component centred on the map's background. (Don't
   crop with `zoom`: under a resized viewport, the coordinates it takes don't
   match the page's pixels.)
5. **Send them to the user.** A screenshot comes back to you alone; the user
   doesn't see it until it's sent. Each one's result names the file it was
   saved to (`[Image: source: …]`): copy those, numbered in order, into the
   scratchpad, and send them all in one `SendUserFile` call with `display:
   "render"`.
6. **Clean up:** `resize_window` with `preset: "desktop"` in each tab, then close
   the tabs you opened (`tabs_close`).

### Rules for showing screenshots

- **One capture per image.** Never a sheet that tiles several captures. The one
  exception is a before and after of the same view, side by side in one image.
- **All of a request's images in one send, in order, with nothing between
  them.** That's why step 4 is a single batch of screenshots and nothing else: no
  navigation, text or commentary between the images.
- **Whatever needs saying about an image goes inside it, as its caption**
  (`&caption=`), not in the message around it. The caption is a sticky note,
  not part of the game: keep it that way, so no one reads it as UI.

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
  names whose cards and piles to show. `details` gives the key (`view/detailsKey.ts`)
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
