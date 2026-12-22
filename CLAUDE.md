# Rogues

A digital version of Rogues, a cooperative heist card game. The project has two
roles: the engineer owns engineering, and the designer owns game design, rules
and product. Each works with an AI agent, and this file is for both. If you can't
tell which role you are working for, ask.

## Who owns what

| Path | Owner | How a change lands |
|---|---|---|
| `design/` | the designer | Any change, merged without review |
| Everything else, `docs/` included | the engineer | A pull request the engineer approves |

[.github/CODEOWNERS](.github/CODEOWNERS) enforces this on `main` and the
`iterations-*` branches: the designer's changes there go through a pull request,
and the engineer, as admin, can push directly.

The two sides talk through paired files. The designer writes in `design/`; the
engineer answers in `docs/` and the code:

| The designer writes | The engineer answers in |
|---|---|
| `design/material/`: the game as designed (rules, cards, locations, rogues, print files) | `docs/rules.md` and `docs/content.md`, the game as the code implements it, and the code |
| `design/feedback/iterations-N.md`: one playtest round's bugs, change requests and answers to questions | `docs/iterations-N.md`: each item's intent, cause, resolution and status |
| `design/ideas/`: designs not ready to build (scenarios, rogues, mechanics) | nothing yet: read for what's coming |

Questions for the designer go in the **Open questions** of `docs/rules.md` and in
the round's `docs/iterations-N.md`. The designer answers them in their current
feedback file.

**Working with the designer:** write only in `design/`, in any format the designer
likes (Markdown is easiest for agents and diffs). To change a rule or a card, edit
`design/material/` or ask for it in the feedback file; the engineer carries it into
`docs/` and the code. Draft new content in `design/ideas/` and move it to
`design/material/` when it's ready to build. A change outside `design/` is a pull
request for the engineer to review.

**Working with the engineer:** read `design/`. Change it only when the engineer
has explicitly approved that change: without that, never edit it. Work through a
feedback file in its paired `docs/iterations-N.md`. When `design/material/`
changes, bring `docs/` and the code in line. Don't build from `design/ideas/`, but
tell the designer early when an idea would be hard to build.

## Where the truth lives

- [docs/rules.md](docs/rules.md): the rules the engine implements.
- [docs/content.md](docs/content.md): every card, deck, location and the
  Jailbreak map, transcribed from `design/material/`.
- [docs/tech-stack.md](docs/tech-stack.md): stack, engine design, milestones.
- [docs/ui.md](docs/ui.md): layouts, controls and styles.

Rules and content are the designer's calls. When a card or rule is ambiguous,
implement the most reasonable reading and add it to the **Open questions** at the
end of `docs/rules.md` for the designer to confirm. Never invent rules silently.
When the designer answers, update the docs as if the answer had always been
there, and remove the question.

## Layout and commands

- `packages/engine`: rules engine and all game content, pure TypeScript, no DOM.
- `apps/web`: React + Vite client, deployed to Cloudflare Workers static assets.
- `apps/server`: the Worker and Durable Objects for the rooms games are played
  in, deployed with the client from `apps/web/wrangler.jsonc`.

| Command | Does |
|---|---|
| `pnpm dev` | Web app at http://localhost:5173, with the rooms' server |
| `pnpm check` | Lint (Biome), typecheck, all tests |
| `pnpm format` | Format and apply safe lint fixes |
| `pnpm run deploy` | Build and deploy the web app; refuses uncommitted changes |
| `pnpm report <file>` | Replay a bug report and print the game as text |
| `/?report=<file>` | In `pnpm dev`, open a bug report from `reports/` in the game |

`pnpm deploy` (without `run`) is pnpm's own command, not ours. pnpm only runs
dependency build scripts it has been told to allow (`allowBuilds` in
`pnpm-workspace.yaml`).

## Engine

- Rules are generator functions that `yield` a prompt when they need a player's
  answer (`engine/prompt.ts`). The `Game` driver (`game.ts`) stores the prompt in
  `state.pending` and accepts only one of its options. An option with `pick`
  is answered with any number of the cards it lists, as one command.
- A game is its setup plus its command list. All randomness comes from the RNG in
  the state (`randomInt`, `rollDie`, `shuffle` in `engine/state.ts`), never
  `Math.random`, so replaying the commands rebuilds the game exactly.
- Card, location and rogue behaviour lives in `content/` as data plus hooks.
- A card changes zone only through `moveCard` (`engine/zones.ts`), which logs one
  `cardMoved`. Never push to or splice a zone's array (`deck`, `hand`,
  `encounterDiscard`, …) anywhere else.
- Debug changes are commands too (`engine/debug.ts`), so they replay.
- Whatever a player could see changing logs an event, once the change is applied
  in full (`log` in `engine/state.ts`). The engine never decides what is worth
  showing, or how: that is the client's (`game/moments.ts`, `game/steps.ts`).
- The client never re-implements a rule: anything it needs to know (legal options,
  test odds, a test's running total) comes from the engine. Add an engine helper
  (as in `preview.ts`) rather than computing a rule in `apps/web`.

Bug reports are JSON files players save from the game menu (Esc). Put them in
the gitignored `reports/` folder and read them with `pnpm report` or the dev
URL; see "Bug reports" in [docs/tech-stack.md](docs/tech-stack.md).

Tests: targeted tests in `engine.test.ts` use the helpers in `testing.ts` (fixed
opening hands, a fixed map, debug commands for setup). `fullGames.test.ts` plays
dozens of whole games with random choices and with an exit-seeking bot, and checks
that every card is always in exactly one zone and that the logged moves account
for where it is. Any new card or rule should survive it. `replayBaseline.test.ts`
fingerprints a spread of bot games against a stored snapshot, which fails when a
change alters how the RNG is used, an option id or a prompt: recorded command
logs would no longer rebuild the same game. Update the snapshot (`vitest run -u`
in `packages/engine`) only for a deliberate rule or content change.

## Client

- **One way to commit to each action: the intuitive one.** Never add a second
  control for the same action as a fallback. An action that belongs to a card,
  a room or an enemy is done on that thing, so a card's play or a choice's
  answer that picks a card is never also a button. Buttons are for decisions
  with nothing to click (Roll, Pass, End turn, "Yes") and for picking a rogue
  (their token and name). Each input device reaches that one control its own
  way.
- **Dialogs, menus and buttons come from the kit** (`view/kit.tsx`): a
  `Panel`'s header holds its title and, at the right, Close or Back with its
  key; only its body scrolls; its footer's actions are right-aligned with the
  default rightmost and the only primary. Never write a `<button>` or
  `r-button` by hand: `kit.test.ts` names the things that are clickable on
  their own (cards, rooms, piles) and fails on anything else.
- **More about a thing is on its details card** (`DetailsCard` in
  `view/kit.tsx`): put `data-details` on the thing (`view/detailsKey.ts`) and
  the one layer shows its card and places it. Never give a view a hover card
  of its own. **No tooltips:** nothing sets a `title`, and `kit.test.ts` fails
  on any. What a thing would say on hover is on its details card; a name for
  screen readers is its `aria-label`.
- **The game is played with a keyboard and mouse, together.** A player at a
  computer always has both, so the two are one way to play and neither has to
  be complete by itself. Controllers and phones aren't supported for now: both
  are wanted later and neither is a priority, so their code is left as it is,
  neither checked nor developed, and no decision is made for their sake. A
  controller player will have only the controller, which has to reach
  everything alone. Every device dispatches the same intents
  (`input/intents.ts`): a new control gets an intent, not a device-specific
  path.
- The game has one look, in two layers. `styles/base/` holds all layout, one
  stylesheet per part of the UI (`map.css`, `band.css`, …), imported in
  cascade order by `styles/base.css`, and uses only `--r-*` tokens and
  `data-*` state attributes. `styles/look.css` sets the tokens and how each
  `r-*` part looks. Don't put colours, fonts or borders anywhere else: a change
  to how the game looks is a change to `look.css`.
- **The map moves through the camera controller** (`ui/camera.ts`): a drag, the
  wheel, keys, a gamepad and every centring call it, and nothing else sets the
  UI store's `camera`. It writes the map layer's transform once a frame, so
  moving the map never renders in React. Things on the map are positioned in
  world coordinates inside that layer. Centring puts a room in the middle of
  the map's free area, what the HUD leaves clear (`ui/freeArea.ts`), not the
  middle of the screen.
- **The screen has three fixed HUD regions**: the round strip across the top
  (`view/Round.tsx`), the "now" box in the column at the right
  (`view/Now.tsx`), and the band along the bottom with the rogue on screen's
  piles and cards (`view/Band.tsx`, `view/Pile.tsx`). The objectives and the
  log are one press away: their controls at the top left, under the round,
  open them in one place down the left side, one at a time (`view/Left.tsx`).
  What is happening now, and why, is said in the "now" box, which one function
  fills from a scene (`nowData`); nothing pops up over the map to say it.
- **Everything that moves because the game changed moves in one layer**
  (`view/Motion.tsx`), planned from the events between what the screen showed
  and what it shows now (`game/motions.ts`): the player's own click, a
  partner's command and a step alike. Views never animate a game change
  themselves; they only say what each thing is (`data-motion`, by what it is,
  not by its markup), so a redesigned token or card keeps its motion.
- **Views render from props.** Each HUD part in `view/` is a pure view drawn
  from a `Scene` (`view/scene.ts`), with a thin wrapper that reads the stores, so
  it can be shown alone in any example state: the `component-screenshot` skill
  (`.claude/skills/component-screenshot/SKILL.md`) renders and screenshots one.
- **The class colours stay** (`--r-class-*`): the designer requires class
  colour coding.

## Online play

How it works is in "Online play" in [docs/tech-stack.md](docs/tech-stack.md).

- **Every game is in a room.** There is no local game: one player holding every
  rogue is how a game is played alone. The room's code is the `room` parameter
  of the address; with none, the page is the title screen. Nothing is kept on
  the device but the player's name (localStorage) and, per tab, the seats it
  held in each room (sessionStorage). A game with no room exists only for dev
  tools and tests (`/?report=`, `/?render=`): it's detached, and its viewer
  holds every rogue.
- **Good faith about hidden information.** Players only look at what the UI
  shows: they don't open the console or read network traffic. Clients may hold
  the whole game; the UI must show each player only what they should see.
- **A player acts only for the rogues they hold.** A seat is a rogue. Seats
  are shared and permissive: a player holds any number, several players or
  devices can hold the same one, and the room never decides who holds what. It
  passes on who sits where and takes whichever command arrives first. The game
  store's state offers only the options of the rogues the player holds (`seats`
  beside it), and the screen shows the hand of one of them. Build new controls
  from that state, so they follow the seats without knowing about them.
- **The rogue on screen is decided in one place** (`ui/handOver.ts`, by
  `viewedRogue`), and a change from one rogue to another is a hand-over that a
  view presents (`view/HandOver.tsx`). Never switch the hand on screen any
  other way.
- **The room orders commands and never runs the engine;** every client runs it.
  The game store talks to the room only through its link (`net/online.ts`).
- **No retry loops and no waits.** Nothing retries on a timer or waits for
  timing to settle. With no heartbeat, nothing claims a connection: only a known
  failure (the connection closed, a send failed) shows, as offline, until an
  event reconnects it (network back, tab shown, the player's Reconnect).
- Every change applies locally at once; a command that loses a race is
  corrected silently from the room's log.
- **The game goes at the pace of understanding.** What the rules do on their
  own is shown a step at a time: a step with nothing new passes on a timer,
  and one a player needs to take in holds until they acknowledge it, on their
  own screen, with the one control that moves on (`game/steps.ts`, the queue
  in `game/store.ts`). The game store's `state` is what the screen shows; its
  `game` is the game as it stands. Never make the engine or the room wait for
  an acknowledgment.

## Constraints

- **Everything stays free.** Cloudflare stays on the Free plan (never Workers
  Paid), with a `workers.dev` address. No paid service, domain or tool.
- **No backwards compatibility.** The game is a prototype in development. A
  change never has to keep a game in progress, a room or a saved bug report
  playable on the new build: one that no longer replays is expected, not
  something to prevent or work around.
- The repo is `BachNewton/rogues` on GitHub (public). The live site is
  https://rogues.shipwright-studios.workers.dev/.
