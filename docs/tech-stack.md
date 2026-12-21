# Rogues — Tech Stack

How the digital prototype is built. The rules it implements are in
[rules.md](rules.md) and the cards in [content.md](content.md).

## What drives the choices

- **Free, entirely.** Every tool, service and host is on a free tier, with no card on
  file that a spike in usage could charge.
- **The designer's first milestone:** a first digital playable of Jailbreak. That
  means the rules engine, Spider and Lydia with their decks, the encounter deck, the map, and the
  objectives.
- **Hotseat first, online soon after:** one person controlling both rogues comes
  first, but two people playing online should follow early.
- **Fast iteration:** the designer is still changing numbers and card text, so a
  change has to be cheap and quick to playtest.
- **A long-term option on itch.io or Steam**, without building for it now.
- **Text-heavy UI:** most of the screen is cards with rules text, plus a small grid
  map, dropdown action menus, drag-to-play, and a dice confirm button. That is
  ordinary web UI, not a sprite game.

## The stack

| Layer | Choice |
|---|---|
| Language | **TypeScript** everywhere, strict mode |
| Runtime / packages | **Node 24**, **pnpm** workspaces |
| Rules engine | Our own pure-TypeScript package, with no UI or network code |
| Client | **React** + **Vite**, styled by swappable skins over one base stylesheet (see [ui.md](ui.md#skins)) |
| Client state | **Zustand**: one store for the game (the engine Game, saved to localStorage as setup plus commands), one for UI state (camera, menus, cursor) |
| Tests | **Vitest** for the engine; **Playwright** for a few end-to-end smoke tests once the UI exists |
| Lint / format | **Biome** |
| Hosting | **Cloudflare Workers** static assets on the Free plan, at a `workers.dev` address, with a preview URL per branch |
| Online play (milestone 4) | **Cloudflare Durable Objects** (SQLite-backed, the kind the Free plan allows): one object per game room, WebSockets with hibernation, running the same engine package |
| Source and CI | **GitHub** public repo; **GitHub Actions** for tests and deploys |
| Desktop (much later) | **Electron** wrapping the same web build |

### Why these, and not something else

- **Own engine, not boardgame.io.** Rogues resolves mid-action reactions: Sleight
  of Hand after a roll, All According to Plan before a failure lands, Dodge when
  damage would be dealt, Not Today when an encounter is drawn. That needs a
  resolution stack with response windows. A framework's turn/phase model would
  have to be worked around rather than used, and it would also dictate the server.
- **React DOM, not a canvas or game engine** (Phaser, Pixi, Godot, Unity). Cards
  are mostly rules text, and the interface is menus, tooltips and drag-to-play. The
  DOM does crisp text, layout and accessibility for free. Animation (cards moving,
  dice rolling) is well within CSS and a motion library. The same build ships to
  Steam inside Electron.
- **Durable Objects for online play.** A turn-based co-op game needs one
  authoritative process per room that holds state and pushes updates. A Durable
  Object is exactly that, runs our TypeScript engine unchanged, and is included in
  Cloudflare's Free plan. It lives on the same platform that already hosts the
  client, so there is no second host or account.
- **Electron over Tauri for Steam.** Steam integration (achievements, overlay) is
  better trodden with Electron. Tauri is smaller but renders with each OS's own
  webview, so there are more platforms to test. This is a decision for much later;
  nothing before it depends on it.

## Staying free

- **The Cloudflare account stays on the Free plan.** On Free, going over a limit
  makes requests fail for the rest of the day; it never produces a bill. Upgrading
  to Workers Paid is the one step that would put money at risk, so it is never part
  of this project.
- **Daily limits are per account, and shared with the account's other project.**
  The ones that matter: Worker requests (100,000 a day), Durable Object requests
  and compute, and SQLite rows written. Static files don't count against Worker
  requests, so serving the client costs almost nothing. A turn-based game sends a
  handful of WebSocket messages per action, and hibernation means an idle room uses
  no compute, so playtesting stays far below the limits. The two projects can only
  starve each other at real public-launch traffic.
- **No custom domain.** The game lives at a free `workers.dev` address; a domain
  costs a yearly fee.
- **CI is free.** GitHub Actions on a public repo has no minute limit on
  standard runners. Jobs stay small anyway (tests, a build, a deploy), so a check
  comes back fast.
- **Secrets stay out of reach of pull requests.** Anyone with write access can run
  a workflow from their own branch. A secret such as a Cloudflare token goes in a
  GitHub environment that only `main` can use, never in a plain repository secret.
- **Outside the free line, if it ever comes to it:**
  - Publishing on **Steam** has a one-off fee per game. **itch.io** is free, so a
    downloadable build would go there first.
  - **Code-signing** certificates for desktop builds cost money. Unsigned builds
    still run, with an OS warning.

## Repository layout

```
rogues/
  docs/             rules, content, this plan
  material/         the designer's folder (the engineer only reads it)
  packages/
    engine/         rules engine + all game content, pure TS, no DOM
  apps/
    web/            Vite + React client
    server/         Worker + Durable Object (milestone 4)
```

Content (cards, locations, the scenario) lives inside the engine package, because
card behaviour is code that hooks into the engine, and engine tests need real
cards to run against.

## Engine design

The engine (`packages/engine`) is the project's main risk, so its shape is fixed up
front.

- **State is plain data.** The whole game is one JSON-serializable object: decks,
  hands, the map, enemies, the Alarm, the dice RNG seed, the question currently
  waiting for an answer, and a log of events (`rolled`, `locks`, `enemySpawned`, …)
  that the UI animates.
- **Rules are generator functions.** Each rule reads like the rulebook:
  `const result = yield* skillTest(...)`, `if (!result.success) yield* raiseAlarm(...)`.
  When a rule needs a player's input (a target, a card to discard, a chance to play
  a Fast card) it yields a prompt and resumes with the answer. This keeps the 40-odd
  card effects short, where an explicit step-by-step stack would need a small state
  machine per card.
- **A game is its setup plus its commands.** The `Game` driver runs the rules, stores
  the current prompt in the state, and accepts a command only if it is one of that
  prompt's options. Because dice come from a seeded PRNG in the state, replaying the
  same setup and commands rebuilds the same game exactly. That gives saving,
  restoring a server after a restart, undo for playtesting, and bug reports that
  carry the setup and command log (see [Bug reports](#bug-reports)).
- **Prompts are the legal moves.** Every prompt lists exactly the options its
  players may choose, with who may choose each. The UI's action menu on a map
  location is built from the current prompt's options, so the client never
  re-implements a rule. A prompt is one of four kinds: `action` (the active
  rogue's turn), `window` (a chance to react), `test` (a skill test waiting for
  its roll) and `choice` (a card or rule needs an answer). A choice's answers
  name the map cell, enemy, rogue or card each one picks, when it picks one, so
  the UI can offer the answer on that thing.
- **Reaction windows.** At each timing point (start of round, after a roll,
  damage incoming, encounter drawn, after moving) every rogue with something
  playable may respond. The window closes once each of them has passed since the
  last response, and a window nobody can respond to is skipped without asking.
- **No die rolls without the player.** Every skill test, from an action, a card,
  an item or an encounter card, first stops on a `test` prompt for the testing
  rogue (`awaitRoll` in `engine/skillTest.ts`). It carries the test in its
  `beforeTest` trigger and offers that rogue's boosts (Fast cards and item
  abilities that apply before the roll, and their own rogue ability as a
  `rogueAbility` option, such as Falo's) and **Roll**. Playing a boost keeps the
  prompt open with the test updated; Roll rolls. Any other rogue with a
  before-the-roll response is offered it with Pass, and their chance ends when the
  tester rolls. The window after the roll is an ordinary reaction window.
- **Tests explain themselves.** A test records where it happens (`cell`, and
  `enemy` for an attack) and where its bonuses came from (`boosts`: the card that
  started it, each boost added before or after the roll, a rogue's own ability).
  `testStatus(state, test)` (`preview.ts`) turns that into what a UI shows: the
  terms added to the dice (each stat, each boost, the round bonus), their sum,
  the total, the odds before the roll and the outcome after it. The client
  shows these numbers; it never adds them up itself.
- **Card states.** `cardStates(state, rogue)` (`cardStates.ts`) gives the state
  of every card in a rogue's hand and of every ability of their cards in play:
  `ready` (an option for it is in the pending prompt), `waiting` (a Fast card or
  item ability whose moment hasn't come, with the trigger and a plain label such
  as "an attack"), or `blocked` with a structured reason (`notYourTurn`,
  `noActionsLeft`, `notEnoughGear {need, have}`, `exhausted`, `noUsesLeft`,
  `turnPhase`, `conditionNotMet`). Each state also carries a `plain` line for
  players and a `detail` line naming the rule and the facts, for the designer and
  the engineer; the engine words both, so the client only shows them. A card with
  a condition explains it with a `whyNot` hook beside its `canPlay` or `canUse`,
  and a Fast card or ability whose trigger alone would mislabel its moment sets
  `waitsFor` (Brute Force waits for "an attack").
- **Cards are data plus hooks.** Each card is a record with name, class, type,
  cost, uses and display text, plus behaviour written in TypeScript against a small
  effect API (`gainGear`, `removeLocks`, `attemptPickLock`, …). Most of the numbers
  the designer tweaks live in the data.
- **Debug changes are commands too.** Forcing dice, setting the Alarm, placing a
  rogue, giving a card or spawning an enemy are recorded in the command log like
  any other command, so a debugged game still replays. Tests and the playtest debug
  panel use the same commands.
- **Per-player views.** `viewFor(state, player)` hides what that player shouldn't
  see: the dice seed, every deck's contents and order, the other rogues' hands
  (and their card options in a pending prompt), set-aside cards, and which Prison
  Cell is Barlo's. Hotseat play doesn't need it, but online play does.

## Bug reports

Playtesters file reports from the game menu (see [ui.md](ui.md#game-menu)). A
report is one JSON file:

```json
{
  "format": "rogues-report",
  "version": 1,
  "kind": "bug",
  "text": "Lydia's gear went to 0 after Hidden Cache.",
  "filedAt": "2026-12-20T15:42:53.001Z",
  "build": { "commit": "9891463bdaedf2d1f563ab876e7627225b4fa3f8", "dirty": false },
  "replay": {
    "setup": { "seed": 12345, "rogues": ["spider", "lydia"] },
    "commands": [{ "type": "choose", "player": "spider", "option": "pickLock:B1" }]
  },
  "client": {
    "skin": "clean-dark", "device": "mouse", "viewport": { "width": 1440, "height": 900 },
    "userAgent": "…", "camera": { "x": 552, "y": 631, "zoom": 0.7 },
    "cursor": { "zone": "map", "cell": "B1" }, "cursorVisible": false,
    "open": { "menu": null, "prompt": null, "debug": false, "log": false, "gameOver": false },
    "error": null,
    "recent": ["Round 2", "Spider's turn"]
  }
}
```

- `replay` is the engine's own record of the game (`toReplay`), the same data
  the client saves to localStorage, so the game rebuilds exactly.
- `build` is stamped into every build by `apps/web/vite.config.ts`: the git
  commit, and whether the working tree had uncommitted changes that could reach
  the build (docs, `material/`, `reports/` and Markdown don't count).
- `client` is what the screen showed when the game menu was opened: the open
  card or location menu, the pending prompt, the panels, the last refused
  command and the last lines of the log.
- `version` changes whenever the file's shape does. The format is in
  `apps/web/src/report/format.ts`.

### Versions

The build's git commit is its version. `pnpm run deploy` refuses to run with
uncommitted changes that would reach the build, and warns when the commit isn't
pushed to its upstream yet, so every live build maps to a commit anyone can
check out. Reports from a local dev build can still be dirty, and say so.

A replay is only exact on the code that recorded it. Rebuilding a report
(`rebuildGame` in the engine) applies the commands in order and stops at the
first one the engine refuses, such as an option that is no longer offered,
keeping the game as it was up to there. Rather than throwing, it reports
**"Replay diverged at command N of M"** with that command and the prompt the
engine offered instead.

Both ways of reading a report label its build against the code reading it:

- **same build**: the same commit, both clean. The replay is exact.
- **different build**: another commit. The replay may play out differently.
- **dirty build**: the same commit, but one side had uncommitted changes.

### Reading a report

Put report files in `reports/` at the repository root. It is gitignored:
reports stay on the engineer's machine.

- **`pnpm report <file>`** (a path, or a file name in `reports/`) replays the
  report through the engine and prints it as text: the report's text and kind,
  the report's commit next to the current HEAD with the build label, where the
  replay diverged if it did, the round, phase and Alarm, each rogue (location,
  health, gear, hand, items in play, hidden), enemies, locations with their
  locks, the pending prompt with its options, what the player's screen showed,
  and the last 30 lines of the log. On a different build it prints the steps to
  replay the report on its own code: `git worktree add` to a sibling folder at
  the report's commit, `pnpm install` there, then `pnpm report` there.
- **`http://localhost:5173/?report=<file>`**, in `pnpm dev` only, loads
  `reports/<file>` into the game: the rebuilt game, the card or location menu the
  player had open, and a banner with the report's text, the build label, and any
  divergence. The dev server serves `reports/` itself, and nothing from it
  reaches a production build. Loading a report replaces the dev game saved in
  that browser.

Both are made for an agent as much as a person: one reads the text summary, the
other opens the URL and takes a screenshot.

## Views in isolation

Each part of the HUD (a room, the Resolution panel, the hand, the left column,
status, the Alarm, Recent, the other rogues) is a pure view in `apps/web/src/view/`:
it draws only its props, which a function beside it derives from a *scene* (the
game state, the last result, and UI state such as the cursor or an open menu).
The live game builds the scene from its stores; a thin wrapper passes the
callbacks.

In `pnpm dev`, **`http://localhost:5173/?render=<Component>&example=<name>`**
draws one view alone in a named example state, centred on the map's background,
with optional `&skin=`, `&caption=`, `&width=` and `&height=`; `/?render` lists
them all. Each example (`apps/web/src/dev/examples.ts`) is a setup plus commands
run through the engine, never a hand-written state, and a test runs every one of
them. The route never loads the game, so the saved game is untouched, and nothing
from it reaches a production build. The `component-screenshot` skill
(`.claude/skills/component-screenshot/SKILL.md`) says how an agent screenshots one.

## Milestones

1. **Repository and tooling.** Workspaces, TypeScript, Biome, Vitest, a deployed
   "hello" page on Cloudflare.
2. **Headless engine.** All of Jailbreak's rules and content, covered by tests that
   play scripted games from a seed. Done when a full game can be played through
   commands alone.
3. **Hotseat client.** The UI from the game documentation's wireframe. One person
   controls both rogues. A debug panel (set the Alarm, draw a specific card,
   reveal the map) speeds up playtesting. Done when the designer can play Jailbreak
   from a URL.
4. **Online two-player.** Room codes, no accounts. Each player controls one rogue,
   with the server running the engine.
5. **Later:** campaign progression and XP spending, more scenarios, desktop builds.

## Questions for the designer before online play

- In co-op, can players see each other's hands? Does Fast-card timing allow both
  players to respond in the same window, and in what order?
