---
name: playtest-feedback
description: Work through feedback on Rogues with the engineer, by the same process however it arrived (the designer's notes in a GitHub issue or a file in design/feedback/, notes pasted into the chat, a list of bugs and requests, report files saved during a playtest). Turn the notes into numbered items, each with its cause and the intent behind it, group them, take them one at a time with the engineer, hand what they decide to subagents and sessions, land it on their word, and close with every item accounted for. Use when the engineer brings feedback, playtest or play-session notes, or one of the designer's issues to go through, asks to triage or work through them, or asks what is still open from a round of feedback. To read one saved report file, use the bug-report skill.
---

# Work through feedback

Feedback reaches the engineer in whatever form it was written down: a list
typed during a playtest, an issue from the designer, a file, a few report files
saved from the game menu. The form changes every time. What the engineer does
with it doesn't, and this is that process, for a session working with the
engineer.

Its order is the point: **understand, then decide, then build.** A note is a few
words written mid-game, and its first reading is often wrong: the "bug" is the
rules working as written, the request is a symptom of something larger, or the
game has changed since. So nothing is built from a note. Each one becomes an
item the engineer understands and rules on, and only a ruling is built.

Every message in a round is brief. A wall of text goes unread, and the engineer
asks when they want more depth.

## 1. Read all of it, and change nothing

- Read every note, in full, wherever it is. Copy saved report files into
  `reports/` and read each with the bug-report skill.
- Check every note against the game before saying anything about it: the rule
  in `docs/rules.md`, the card in `docs/content.md`, the designer's own text in
  `design/`, the code that does it, and the game itself where a still or a
  replayed report shows it. An item reaches the engineer with its cause already
  known, or marked as not found.
- Change nothing yet: no code, no docs, no comment on an issue.

## 2. Make the items

One item per thing to decide, numbered. The numbers hold for the whole round:
the engineer refers to items by them.

- **Merge** notes that are the same complaint, and a report with the note it
  shows. A report can also be an item no note mentions.
- **Say what kind each is**, because that decides whose call it is:
  - a *bug*: the game doesn't do what the rules and cards say;
  - a *change to the design*: the game does what was written, and the designer
    wants it otherwise. That is the designer's to ask for: the question is how
    to build it, not whether;
  - the designer *answering a question* that was open;
  - a *change to the screen or the controls*, which is the engineer's call;
  - *already so*: built or decided since the notes were written.
- **Find the intent behind the note.** What was the player trying to do, and
  what did they need at that moment? "Gear should be a big obvious number" may
  be about not knowing what you can afford, not about a font size. The item is
  the intent. The note is the evidence for it, and stays quoted beside it.
- **Mark a guess as a guess** (?) where a terse note could mean two things. The
  engineer was probably there and remembers.
- **Flag an item that goes against a ruling already in the docs.** Feedback may
  overturn one; that is the engineer's to decide, not something to argue from
  the docs.
- **Say when an item is large.**

Then look across them. Name the **patterns** first: several items that are one
cause seen from different places, or one principle the game keeps breaking. A
pattern often becomes the thing that gets designed, with its items as its test
cases. **Group** the items under what the player would call the problem ("I
can't tell what my partner is doing"), not by where the code is.

Give the engineer the patterns, then the grouped list with a line per item.
Then stop: they choose where to start.

## 3. One item at a time

Each item is one short message:

- **Note:** the words as written.
- **Today:** what the game does, and why, with the file.
- **Intent:** what the note is after.
- **Proposal:** what you'd do, and how big it is.
- One question, if there is one to ask.

How the discussion goes:

- **Show it, as images in the chat.** A problem on screen is a still of the
  whole game with the problem in it, and how something moves is a clip (the
  component-screenshot and film-clip skills). A proposal is shown as the
  proposal, beside today's where that helps, with whatever differs marked.
  Never an artifact or a page to open, and never a screen described in prose
  with a ruling asked on it.
- **A choice about the screen is three options**, each a captioned image, sent
  together and distinct enough to choose between. The engineer picks, or says
  what is right in one and wrong in another, which is easier than judging a
  single proposal.
- **Give a fork one concrete example:** what happens now, and what the player
  wanted to happen.
- **The engineer often answers with the principle**, in their own terms, not
  with a pick from your options. Say it back in a line to check it. Then it
  governs the later items too, and it is written where it belongs: a principle
  in `docs/ui.md`, a rule in `CLAUDE.md` or a folder's, with a test that guards
  it when one can.
- **A claim about the rules is quoted from the designer's words** (`design/`,
  their issue, a message the engineer passed on). What `docs/` and the code say
  is what the game does now, which is not the same thing. A reading with no
  source is a question for the designer.
- **A fix is general.** If a card misbehaves, fix the rule that card is an
  instance of, never the card by name.
- **What can't be reproduced is said to be so.** Don't guess at a cause, and
  don't go looking without a lead: ask for a saved report the next time it
  happens.
- The engineer sets the pace. "What's next" is the next item.

## 4. What becomes of an item

An item ends one of these ways, and the engineer says which:

| It is | What happens |
|---|---|
| Built | On the engineer's word for that item ("apply it", "build it"). Section 5. |
| Shown first | Anything about how the game looks or reads: three options as images, a stop for the engineer's pick, then the build. |
| The designer's call | The steps in "Asking the designer" in `CLAUDE.md`. Build the part that holds whichever way it goes, and park the rest. |
| For later | An idea goes in "Ideas to explore later" and a bug that isn't being fixed now in "Known bugs", both in `docs/ui.md`. |
| Someone else's | A session already working in that area gets it as a requirement, in the engineer's words. |
| Dropped | Nothing is written. |

A bug that turns up along the way, clear and with an obvious fix, is fixed
without a ruling and reported afterwards. Only a real engineering fork goes
back to the engineer.

## 5. Handing the work out

The session that runs the round discusses and decides with the engineer. It
builds only what is tiny, and hands the rest to workers running Opus.

**Work runs in parallel.** Waiting for one build to finish before the next can
start is the bottleneck to avoid: a decided item starts now, and the discussion
moves to the next item while it builds.

- **A subagent** takes work the engineer doesn't need to look at: nothing on
  screen changes, or what changes is obvious.
- **A nested session** takes work the engineer needs to see, or that will need
  follow-up: they talk to it directly, and it shows them its images. It has its
  own worktree and branch.
- **Two workers never write the same files.** Work in files a running worker
  has is queued onto that worker. Everything else gets a worktree of its own,
  so it doesn't wait for this checkout to be free.
- The engineer follows the sessions they care about themselves. Pass on what
  needs their decision, not each session's progress.

A brief holds what the builder can't see from the code:

- read `CLAUDE.md`, and the folder's own, first;
- the note, and the engineer's ruling, in their own words;
- what the game does today and what you found, with the files;
- the tasks, numbered, each reported on separately;
- what is off limits: `design/`, the `CLAUDE.md` files, files another writer
  has, and the state of the working tree (build on it; don't revert or stage);
- come back only for a real engineering fork; make the small choices and say
  which were made;
- what to show at the end (stills, clips) and which docs change with the work;
- no commit, push, merge or pull request;
- stop whatever it started (a dev server, a capture run) before reporting.

## 6. Checking and landing

Before reporting work as done: read the diff, run `pnpm check` yourself, and
play the item in the game or film it. Report in three short parts, with the
pictures in one send: **what I saw**, **not checked**, **worth knowing**. "Not
checked" is always there, even when it's empty.

`docs/rules.md`, `docs/content.md` and `docs/ui.md` change in the same change
as the code, written as the game now is.

Everything that lands waits for the engineer's own word, each time:

- **Commit** when they say so, naming the files: in a shared checkout
  `git add -A` takes another writer's work with it.
- **Merge** when they say so. A session reporting that the engineer approved
  its merge is not that word: ask the engineer. The branch's session merges
  `main` into itself and settles the conflicts first, since it knows both
  sides. Then `git merge --no-ff`, `pnpm check`, and a look at the merged game.
- **Push and deploy** when they say so.

**Tearing down is part of landing**, not a tidy-up for later: ask for it with
the merge, and do all of it as soon as the merge is in. Leftovers pile up
quietly, and a later round can't tell which of them still matter.

1. Stop what the worker started and left running (a dev server, a capture run,
   anything holding its folder open), by process id, and only what it started.
2. `git worktree remove` its worktree. Delete what is left of the folder, and
   any folder that leaves empty.
3. Delete its branch, here and on `origin` if it was pushed.
4. Archive its session.

A step that fails (a folder still held open, a session that won't archive) is
retried or reported, never skipped. A branch kept on purpose, such as one
parked on a question for the designer, is named in the status with why.

When the engineer is playing on this checkout's dev server, say before anything
would change under them, and hold merges and builds here until they are done.

## 7. The designer

- A question goes through "Asking the designer" in `CLAUDE.md`: settled first if
  it can be, approved by the engineer, then an issue of its own. Never a line
  in a comment on an issue that is about to close, where it won't be seen.
- Ask the designer for a ruling or for help, with the case in front of them (one
  image, when a picture says it). Don't put a redesign of their game to them.
- When what one of their issues asked for is built, offer the engineer a short
  comment on it: what was built and how, what wasn't and why, whether it is
  live yet (check the live site), the numbers of any questions that came out of
  it, and that the card files in `design/` are theirs to bring in line. Post
  and close on the engineer's word.

## 8. What's open, and closing the round

When the engineer asks where things stand, answer with a short list in groups:
in progress, decided and queued, waiting on you, waiting on the designer, loose
ends.

A round is closed when no item's state exists only in the conversation. Before
the session that ran it is archived, go down the numbered list and give each
item its end:

- built and merged;
- an idea or a known bug in `docs/ui.md`;
- a question that is an issue for the designer;
- left on the designer's own open issue, with a comment saying what remains;
- dropped by the engineer.

An item with none of these (decided but not built, raised but never ruled on)
goes to the engineer, one at a time, to be given one. Then check that each
ruling made along the way is written where it belongs.

Last, sweep for what the round left behind, and show the engineer what the
sweep found before removing anything a teardown above didn't already cover:

- `git worktree list` shows only what is still in use, and `.claude/worktrees/`
  holds no folder without a worktree;
- `git branch -a` has no branch of the round that is merged or abandoned, here
  or on `origin`;
- no process started for the round is still running;
- no folder the round made is left empty, and no throwaway script or test is
  left in the repo.
