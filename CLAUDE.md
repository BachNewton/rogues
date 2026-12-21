# Rogues

A digital version of Rogues, a cooperative heist card game. The project has two
roles: the engineer owns engineering, and the designer owns game design, rules
and product. Each works with an AI agent, and this file is for both. If you can't
tell which role you are working for, ask.

## Who owns what

| Path | Owner | How a change lands |
|---|---|---|
| `material/` | the designer | Any change, merged without review |
| Everything else, `docs/` included | the engineer | A pull request the engineer approves |

[.github/CODEOWNERS](.github/CODEOWNERS) enforces this on `main` and the
`iterations-*` branches: the designer's changes there go through a pull request,
and the engineer, as admin, can push directly.

- **`material/` is where the design starts.** It holds the designer's original
  files, their notes and feedback, their answers to questions, and any document
  of their own, in any format and layout they like.
- **`docs/` is the game as the code implements it**: the engineer's reading of
  `material/`, kept in step with the code. It changes together with the code.

**Working with the designer:** write in `material/`. To change a rule or a card,
change it there or describe the change in a notes file; the engineer carries it
into `docs/` and the code. Answer open questions there too. A change outside
`material/` (a fix to `docs/`, code) is a pull request for the engineer to review.

**Working with the engineer:** read `material/`, never edit it. When it changes,
bring `docs/` and the code in line with it.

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

| Command | Does |
|---|---|
| `pnpm dev` | Web app at http://localhost:5173 |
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
- **Views render from props.** Each HUD part in `view/` is a pure view drawn
  from a `Scene` (`view/scene.ts`), with a thin wrapper that reads the stores, so
  it can be shown alone in any example state: the `component-screenshot` skill
  (`.claude/skills/component-screenshot/SKILL.md`) renders and screenshots one.
- **Every skin must provide the class colours** (`--r-class-*`): the designer
  requires class colour coding. Clean Dark is the default skin, with Clean (its
  light twin; both polished, but no visual direction) and Null (layout only).
  Every skin sets every token Clean sets. The visual direction is still open
  (candidates are linked in `docs/ui.md`).

## Constraints

- **Everything stays free.** Cloudflare stays on the Free plan (never Workers
  Paid), with a `workers.dev` address. No paid service, domain or tool.
- The repo is `BachNewton/rogues` on GitHub (public). The live site is
  https://rogues.shipwright-studios.workers.dev/.
