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
| Source and CI | **GitHub** private repo; **GitHub Actions** for tests and deploys |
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
- **CI minutes are bounded.** GitHub Actions on a private repo has a monthly
  allowance of free minutes; jobs stay small (tests, a build, a deploy) and run only
  on push.
- **Outside the free line, if it ever comes to it:**
  - Publishing on **Steam** has a one-off fee per game. **itch.io** is free, so a
    downloadable build would go there first.
  - **Code-signing** certificates for desktop builds cost money. Unsigned builds
    still run, with an OS warning.

## Repository layout

```
rogues/
  docs/             rules, content, this plan
  material/         the designer's source files (read-only reference)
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
  `const result = yield* skillTest(...)`, `if (!result.success) raiseAlarm(...)`.
  When a rule needs a player's input (a target, a card to discard, a chance to play
  a Fast card) it yields a prompt and resumes with the answer. This keeps the 40-odd
  card effects short, where an explicit step-by-step stack would need a small state
  machine per card.
- **A game is its setup plus its commands.** The `Game` driver runs the rules, stores
  the current prompt in the state, and accepts a command only if it is one of that
  prompt's options. Because dice come from a seeded PRNG in the state, replaying the
  same setup and commands rebuilds the same game exactly. That gives saving,
  restoring a server after a restart, undo for playtesting, and bug reports that are
  just a seed and a command log.
- **Prompts are the legal moves.** Every prompt lists exactly the options its
  players may choose, with who may choose each. The UI's action menu on a map
  location is built from the current prompt's options, so the client never
  re-implements a rule.
- **Reaction windows.** At each timing point (start of round, before and after a
  roll, damage incoming, encounter drawn, after moving) every rogue with something
  playable may respond. The window closes once each of them has passed since the
  last response, and a window nobody can respond to is skipped without asking.
- **Cards are data plus hooks.** Each card is a record with name, class, type,
  cost, uses and display text, plus behaviour written in TypeScript against a small
  effect API (`gainGear`, `removeLocks`, `attemptPickLock`, …). Most of the numbers
  the designer tweaks live in the data.
- **Debug changes are commands too.** Forcing dice, setting the Alarm, placing a
  rogue, giving a card or spawning an enemy are recorded in the command log like
  any other command, so a debugged game still replays. Tests and the playtest debug
  panel use the same commands.
- **Per-player views.** `viewFor(state, player)` hides what that player shouldn't
  see: the dice seed, every deck's contents and order, set-aside cards, and which
  Prison Cell is Barlo's. Hotseat play doesn't need it, but online play does.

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
