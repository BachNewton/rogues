# Rogues

A digital version of Rogues, a cooperative heist card game. The project has two
roles: the engineer owns engineering, and the designer owns game design, rules
and product. The designer's original files are in `material/`.

## Where the truth lives

- [docs/rules.md](docs/rules.md): the rules the engine implements.
- [docs/content.md](docs/content.md): every card, deck, location and the
  Jailbreak map, transcribed from `material/`.
- [docs/tech-stack.md](docs/tech-stack.md): stack, engine design, milestones.
- [docs/ui.md](docs/ui.md): layouts, controls and skins.

Rules and content are the designer's calls. When a card or rule is ambiguous,
implement the most reasonable reading and add it to the **Open questions** at the
end of `docs/rules.md` for the designer to confirm. Never invent rules silently.
When the designer answers, update the docs as if the answer had always been
there, and remove the question.

## Layout and commands

- `packages/engine`: rules engine and all game content, pure TypeScript, no DOM.
- `apps/web`: React + Vite client, deployed to Cloudflare Workers static assets.
- `apps/server`: the Worker and Durable Objects for online play, deployed with
  the client from `apps/web/wrangler.jsonc`.

| Command | Does |
|---|---|
| `pnpm dev` | Web app at http://localhost:5173, with the online server |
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
  `state.pending` and accepts only one of its options.
- A game is its setup plus its command list. All randomness comes from the RNG in
  the state (`randomInt`, `rollDie`, `shuffle` in `engine/state.ts`), never
  `Math.random`, so replaying the commands rebuilds the game exactly.
- Card, location and rogue behaviour lives in `content/` as data plus hooks.
- Debug changes are commands too (`engine/debug.ts`), so they replay.
- The client never re-implements a rule: anything it needs to know (legal options,
  test odds, a test's running total) comes from the engine. Add an engine helper
  (as in `preview.ts`) rather than computing a rule in `apps/web`.

Bug reports are JSON files players save from the game menu (Esc). Put them in
the gitignored `reports/` folder and read them with `pnpm report` or the dev
URL; see "Bug reports" in [docs/tech-stack.md](docs/tech-stack.md).

Tests: targeted tests in `engine.test.ts` use the helpers in `testing.ts` (fixed
opening hands, a fixed map, debug commands for setup). `fullGames.test.ts` plays
dozens of whole games with random choices and with an exit-seeking bot, and checks
that no card is ever lost or duplicated. Any new card or rule should survive it.

## Client

- Every input device (keyboard, mouse, touch, gamepad) dispatches the same intents
  (`input/intents.ts`). A new control gets an intent, not a device-specific path.
- The look is a swappable skin. `skins/base.css` holds all layout and uses only
  `--r-*` tokens and `data-*` state attributes; a skin sets the tokens under
  `[data-skin="<id>"]` and may restyle `r-*` parts. Don't put colours, fonts or
  borders anywhere else.
- **Every skin must provide the class colours** (`--r-class-*`): the designer
  requires class colour coding. Clean Dark is the default skin, with Clean (its
  light twin; both polished, but no visual direction) and Null (layout only).
  Every skin sets every token Clean sets. The visual direction is still open
  (candidates are linked in `docs/ui.md`).

## Online play

How it works is in "Online play" in [docs/tech-stack.md](docs/tech-stack.md).

- **Good faith about hidden information.** Players only look at what the UI
  shows: they don't open the console or read network traffic. Clients may hold
  the whole game; the UI must show each seat only what it should see.
- **A player acts only as the rogue they're seated as.** Online, the game
  store's state offers only the seat's options, and the screen shows the seat's
  hand whoever's turn it is. Build new controls from that state, so they follow
  the seat without knowing about it.
- **The room orders commands and never runs the engine;** every client runs it.
  The game store talks to the room only through its link (`net/online.ts`).
- **No retry loops and no waits.** Nothing retries on a timer or waits for
  timing to settle. With no heartbeat, nothing claims a connection: only a known
  failure (the connection closed, a send failed) shows, as offline, until an
  event reconnects it (network back, tab shown, the player's Reconnect).
- Every change applies locally at once; a command that loses a race is
  corrected silently from the room's log.

## Constraints

- **Everything stays free.** Cloudflare stays on the Free plan (never Workers
  Paid), with a `workers.dev` address. No paid service, domain or tool.
- The repo is `BachNewton/rogues` on GitHub (private). The live site is
  https://rogues.shipwright-studios.workers.dev/.
