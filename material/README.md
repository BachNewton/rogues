# Material: the designer's folder

This folder belongs to the designer. Add, edit, rename, reorganise or delete
anything in it, in any format. Changes here merge without the engineer's review.

## What goes here

- The original game files: rules, cards, locations, print sheets.
- Notes and feedback from playtests, like
  [Rogue Prototype Bugs and Iterations 1.md](Rogue%20Prototype%20Bugs%20and%20Iterations%201.md).
- Answers to the engineer's questions, and any document of your own.

Markdown (`.md`) is easiest for AI agents to read and for both of us to see what
changed, but any format works.

## How the game uses it

The engineer reads this folder and builds the game from it. `docs/rules.md` and
`docs/content.md` are the rules and cards as the code implements them, taken from
these files. They belong to the engineer, so they change together with the code.

To change a rule or a card, change it here, or describe the change in a notes
file. The engineer carries it into the docs and the game. Questions for you are
in `docs/rules.md` (Open questions) and in the iteration docs; answer them here.

## Making a change

Every change, even here, goes through a pull request, which you merge yourself:

1. On GitHub, open a file in this folder and click the pencil to edit it, or
   **Add file** to add one.
2. Click **Commit changes**, choose **Create a new branch** and **Propose
   changes**.
3. Click **Create pull request**, then **Merge pull request**.

An AI agent can do the same with `git` and the `gh` command line. A pull request
that changes anything outside this folder waits for the engineer's review.
