# Engine

The rules engine and all game content: pure TypeScript, no DOM. Paths here are
in `src/`.

- Rules are generator functions that `yield` a prompt when they need a player's
  answer (`engine/prompt.ts`). The `Game` driver (`game.ts`) stores the prompt in
  `state.pending` and accepts only one of its options. An option with `pick`
  is answered with any number of the cards it lists, as one command.
- A game is its setup plus its command list. All randomness comes from the RNG in
  the state (`randomInt`, `rollDie`, `shuffle` in `engine/state.ts`), never
  `Math.random`, so replaying the commands rebuilds the game exactly.
- Card, location and rogue behaviour lives in `content/` as data plus hooks.
- A card changes zone only through `moveCard` (`engine/zones.ts`), which logs one
  `cardMoved`. Never push to or splice a zone's array (`deck`, `hand`,
  `encounterDiscard`, …) anywhere else.
- Debug changes are commands too (`engine/debug.ts`), so they replay.
- Whatever a player could see changing logs an event, once the change is applied
  in full (`log` in `engine/state.ts`). The engine never decides what is worth
  showing, or how: that is the client's (`game/moments.ts` and `game/steps.ts`
  in `apps/web`).

## Tests

Targeted tests in `engine.test.ts` use the helpers in `testing.ts` (fixed
opening hands, a fixed map, debug commands for setup). `fullGames.test.ts` plays
dozens of whole games with random choices and with an exit-seeking bot, and checks
that every card is always in exactly one zone and that the logged moves account
for where it is. Any new card or rule should survive it. `replayBaseline.test.ts`
fingerprints a spread of bot games against a stored snapshot, which fails when a
change alters how the RNG is used, an option id or a prompt: recorded command
logs would no longer rebuild the same game. Update the snapshot (`vitest run -u`
here) only for a deliberate rule or content change.
