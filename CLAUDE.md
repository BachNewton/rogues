# Rogues

A digital version of Rogues, a cooperative heist card game. The project has two
roles: the engineer owns engineering, and the designer owns game design, rules
and product. Each works with an AI agent, and this file is for both. If you can't
tell which role you are working for, ask.

## To do once: capture cleanup

For the next session working with the engineer: do this, then delete this
section in the same change.

`pnpm shot` and `pnpm film` never clear out obsolete runs, and `reports/` had
grown to over 5 GB. Most of it was single frames in `reports/film/<run>/work/`,
which stay behind when a film fails or is made with `--keep`. Make the tools
clean up after themselves, in every checkout: decide when a run and its frames
are obsolete, have the tools delete them without anyone remembering to, and say
in the two capture skills how long a capture lasts and how to keep one. Bug
reports are also in `reports/`: never delete those.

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
| `design/feedback/iterations-N.md`: one playtest round's bugs and change requests | the code, with `docs/` brought in line: what was built shows in the game |
| `design/ideas/`: designs not ready to build (scenarios, rogues, mechanics) | nothing yet: read for what's coming |

A question for the designer is a GitHub issue assigned to them (`obsidian-dice`),
never a list in the repo. See [Asking the designer](#asking-the-designer).

**Working with the designer:** write only in `design/`, in any format the designer
likes (Markdown is easiest for agents and diffs). To change a rule or a card, edit
`design/material/` or ask for it in the feedback file; the engineer carries it into
`docs/` and the code. Draft new content in `design/ideas/` and move it to
`design/material/` when it's ready to build. A change outside `design/` is a pull
request for the engineer to review.

**Working with the engineer:** read `design/`. Change it only when the engineer
has explicitly approved that change: without that, never edit it. Work through
feedback with the playtest-feedback skill. When `design/material/`
changes, bring `docs/` and the code in line. Don't build from `design/ideas/`, but
tell the designer early when an idea would be hard to build.

## Where the truth lives

- [docs/rules.md](docs/rules.md): the rules the engine implements.
- [docs/content.md](docs/content.md): every card, deck, location and the
  Jailbreak map, transcribed from `design/material/`.
- [docs/tech-stack.md](docs/tech-stack.md): stack, engine design, milestones.
- [docs/ui.md](docs/ui.md): layouts, controls and styles.

Rules and content are the designer's calls. When a card or rule is ambiguous,
implement the most reasonable reading, write it in the docs as the rule, and
raise the question with the engineer. Never invent rules silently.

### Asking the designer

1. **Try to settle it first.** Before proposing a question to the engineer, have
   subagents check that it isn't already answered in `design/`, the issues or
   the existing rules, and that it isn't stale or without effect in play.
   Propose only what survives, with the evidence, worded to be answered at a
   glance.
2. **The engineer approves each question.** Until then it stays in the
   conversation or the report: don't create the issue, and don't write the
   question in the repo.
3. **Create the issue** in `BachNewton/rogues`, one per question, assigned to
   `obsidian-dice` with the `question` label. Say what the game does now and what
   the choices are, in the game's words, not the code's.
4. **Link it** from the docs, beside the rule it's about, where a reader would
   want to know the rule isn't settled. The link is enough: the question itself
   stays in the issue.
5. **When the designer answers**, update the docs and the code as if the answer
   had always been there, remove the link, and close the issue.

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

`pnpm deploy` (without `run`) is pnpm's own command, not ours. pnpm only runs
dependency build scripts it has been told to allow (`allowBuilds` in
`pnpm-workspace.yaml`).

## Where the instructions are

This file holds only what every session needs. The rest is loaded when the work
calls for it:

- **Each of the three folders above has its own `CLAUDE.md`**, with the rules
  for the code in it: [packages/engine](packages/engine/CLAUDE.md),
  [apps/web](apps/web/CLAUDE.md), [apps/server](apps/server/CLAUDE.md). Claude
  Code loads one when it reads a file in that folder. Before changing anything
  in a folder, have its file read.
- **How to do a particular job is a skill** in `.claude/skills/`, loaded when
  the job comes up: a still of a component or of the game, a film of a clip, a
  bug report to read, a round of feedback to work through.

A new rule about some code goes in that folder's file, and a new procedure in a
skill. Add to this file only what a session needs whatever it is working on.

## Constraints

- **Everything stays free.** Cloudflare stays on the Free plan (never Workers
  Paid), with a `workers.dev` address. No paid service, domain or tool.
- **No backwards compatibility.** The game is a prototype in development. A
  change never has to keep a game in progress, a room or a saved bug report
  playable on the new build: one that no longer replays is expected, not
  something to prevent or work around.
- The repo is `BachNewton/rogues` on GitHub (public). The live site is
  https://rogues.shipwright-studios.workers.dev/.
