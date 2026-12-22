---
name: bug-report
description: Read a Rogues bug report or feedback file that a player saved from the game menu (a rogues-report-*.json file). Replay it through the engine and print the game as text with `pnpm report`, open it in the game, take a still of it, and tell whether it replays on this build. Use when given a report file, asked what a report shows or says, or asked to reproduce or fix a bug a player reported.
---

# Read a bug report

Players save reports from the game menu (Esc) as JSON files: what they wrote,
the build they were playing, the game's replay (its setup and every command, so
it rebuilds exactly) and what their screen was showing. The format, and what
each part means, is in "Bug reports" in `docs/tech-stack.md`.

Report files go in `reports/` at the repository root. It is gitignored, so they
stay on the engineer's machine, and a worktree has none of its own: give a path
to the main checkout's file from there.

## Reading one

1. **As text:** `pnpm report <file>` (a path, or a file name in `reports/`)
   replays the report through the engine and prints the report's text and
   kind, its build beside the current one, where the replay diverged if it
   did, the round, phase and Alarm, each rogue (location, health, gear, hand,
   cards in play), the enemies, the locations and their locks, the pending
   prompt with its options, what the player's screen showed, and the last 30
   lines of the log. Start here: it is usually enough to see what happened.
2. **As the player saw it:** `pnpm shot report:<file> --caption "…"` writes a
   still of the rebuilt game (the component-screenshot skill says how to check
   and show it; `--do` plays steps first). In `pnpm dev`,
   `http://localhost:5173/?report=<file>` opens the same game to play on from
   there, with the menu the player had open and a notice of the report's text
   and build. That game is detached: it is in no room, and whoever opens it
   plays every rogue.

## Whether the replay can be trusted

A replay is exact only on the code that recorded it. Both ways of reading a
report label its build against the code reading it:

- **same build**: the same commit, both clean. The replay is exact.
- **different build**: another commit. The replay may play out differently.
- **dirty build**: the same commit, but one side had uncommitted changes.

Rebuilding applies the commands in order and stops at the first one the engine
refuses, keeping the game as it was up to there, and says **"Replay diverged at
command N of M"** with that command and what the engine offered instead. A
report that diverges on today's code is expected, not a bug: nothing keeps old
reports replaying.

To see a report on its own code, `pnpm report` prints the steps when the build
differs: `git worktree add` a sibling folder at the report's commit, `pnpm
install` there, then `pnpm report` there. Remove the worktree when done. A
report whose build was dirty may not replay exactly even there.
