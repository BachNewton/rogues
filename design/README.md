# Design: the designer's folder

This folder belongs to the designer. Add, edit, rename, reorganise or delete
anything in it, in any format. Changes here merge without the engineer's review.
Markdown (`.md`) is easiest for AI agents to read and for both of us to see what
changed, but any format works.

## What goes where

| Folder | What it holds | Where the engineer answers |
|---|---|---|
| [material/](material/) | The game as designed: what the digital version is built from | [docs/rules.md](../docs/rules.md), [docs/content.md](../docs/content.md) and the code |
| [feedback/](feedback/) | One file per playtest round: bugs, change requests, answers to questions | The code and the same docs: what was built shows in the game |
| [ideas/](ideas/) | Designs that aren't ready to build: scenarios, rogues, mechanics, notes | Nowhere yet; the engineer reads it to see what's coming |

### material/

- `rules/`: the rules and the game's overview
  ([*Rogues Rules*](material/rules/rogues-rules.md),
  [*Rogues Game Documentation*](material/rules/rogues-game-documentation.md)).
- `cards/`: card and location text
  ([*Rogues Prototype Cards*](material/cards/rogues-prototype-cards.md)) and the
  print files ([*Prototype Print*](material/cards/prototype-print.md),
  [*Prototype Print Test*](material/cards/prototype-print-test.md),
  [*Prototype Locations Print*](material/cards/prototype-locations-print.md)),
  whose card images are in `cards/images/`.
- `rogues/`: the rogues' stats and abilities
  ([*Rogues PCs Print*](material/rogues/rogues-pcs-print.md) and the
  [*Rogues PCs*](material/rogues/rogues-pcs.md) spreadsheet).

Where two files disagree, [docs/rules.md](../docs/rules.md) says which one wins.
If you change which file is current, say so in your feedback file.

### feedback/

Each round of playtesting gets a file: `iterations-1.md`, `iterations-2.md`, and
so on. Write bugs and requests as you find them, and answer the engineer's
questions here. The engineer works through the file one item at a time and
builds what comes of it, so the answer is the game itself, with `docs/rules.md`
and `docs/content.md` brought in line.

The engineer's questions for you are GitHub issues in `BachNewton/rogues`, assigned
to you with the `question` label; the docs link each one beside the rule it's about.

### ideas/

Anything you're still working out. Nothing here gets built. When an idea is ready,
move it into `material/` or ask for it in a feedback file.

## Making a change

Every change, even here, goes through a pull request, which you merge yourself:

1. On GitHub, open a file in this folder and click the pencil to edit it, or
   **Add file** to add one.
2. Click **Commit changes**, choose **Create a new branch** and **Propose
   changes**.
3. Click **Create pull request**, then **Merge pull request**.

An AI agent can do the same with `git` and the `gh` command line. A pull request
that changes anything outside this folder waits for the engineer's review.
