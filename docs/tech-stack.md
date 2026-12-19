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
| Client | **React** + **Vite**, styled with CSS Modules |
| Drag and drop | **dnd-kit** |
| Client state | **Zustand**, holding the engine state and the player's in-progress selections |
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

The engine is the project's main risk, so its shape is fixed up front.

- **State is plain data.** The whole game is one JSON-serializable object: decks,
  hands, the map, enemies, the Alarm, the dice RNG seed, and any pending decision.
  Saving, replaying, undo for playtesting, and sending state over the network all
  come from that.
- **Commands in, events out.** Every input is a command (`move`, `pickLock`,
  `playCard`, `chooseTarget`, `pass`, …). `apply(state, command)` returns the new
  state plus a list of events (`diceRolled`, `lockRemoved`, `enemySpawned`, …) that
  the UI animates. No randomness or I/O happens outside it.
- **Deterministic dice.** A seeded PRNG lives in the state, so the same seed and
  commands always produce the same game. A bug report is a seed plus a command log.
- **Resolution stack with decisions.** Effects resolve as steps on a stack. When a
  step needs input (a target, a card to discard, or a reaction window for Fast
  cards), the engine stops and records a pending decision: who must answer and
  which answers are legal. Reaction windows nobody can respond to are skipped
  automatically, so play doesn't stall on empty prompts.
- **Legal actions come from the engine.** `legalCommands(state, player)` drives the
  UI. The dropdown on a map location shows Move, Pick Lock, Hide, enabled or
  disabled, straight from it, so the client never re-implements a rule.
- **Cards are data plus hooks.** Each card is a record with name, class, type,
  cost, uses and display text, plus optional behaviour written in TypeScript
  against a small effect API (`gainGear`, `removeLocks`, `skillTest`, …). Most of
  the numbers the designer tweaks live in the data, so balancing changes rarely
  touch behaviour code.
- **Per-player views.** `viewFor(state, player)` hides what that player shouldn't
  see: deck order, the encounter deck, and which Prison Cell is Barlo's. Hotseat
  play doesn't need it, but online play does, and it is far easier to build in
  from the start.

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
