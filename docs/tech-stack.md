# Rogues — Tech Stack

How the digital prototype is built. The rules it implements are in
[rules.md](rules.md) and the cards in [content.md](content.md).

## What drives the choices

- **Free, entirely.** Every tool, service and host is on a free tier, with no card on
  file that a spike in usage could charge.
- **The designer's first milestone:** a first digital playable of Jailbreak. That
  means the rules engine, Spider and Lydia with their decks, the threat deck, the map, and the
  objectives.
- **One game, alone or together:** every game is an online room. One person can
  play every rogue, or up to four people can share them out, in the same game.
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
| Client | **React** + **Vite**, styled in two layers, layout and the look (see [ui.md](ui.md#styles)) |
| Client state | **Zustand**: one store for the game (the engine Game, which lives in its room and is never saved on the device), one for UI state (menus, cursor, the rogue on screen, the map's camera at rest; while the map moves its camera lives in a controller outside React, `ui/camera.ts`, see [ui.md](ui.md#screen-layout)), one for the room (its code, how its lobby stands, the seats this tab holds, who's connected) |
| Tests | **Vitest** for the engine; **Playwright** for a few end-to-end smoke tests once the UI exists |
| Lint / format | **Biome** |
| Screenshots and recordings | **playwright-core** driving its own headless Chromium, and **ffmpeg** (see [Screenshots and recordings](#screenshots-and-recordings)) |
| Hosting | **Cloudflare Workers** static assets on the Free plan, at a `workers.dev` address, with a preview URL per branch |
| Rooms | **Cloudflare Durable Objects** (SQLite-backed, the kind the Free plan allows): one object per campaign and one for the list of them, WebSockets with hibernation. The room orders and stores commands; every client runs the engine (see [Online play](#online-play)) |
| Source and CI | **GitHub** public repo; **GitHub Actions** for tests and deploys |
| Desktop (much later) | **Electron** wrapping the same web build |

### Why these, and not something else

- **Own engine, not boardgame.io.** Rogues resolves mid-action reactions: Sleight
  of Hand after a roll, All According to Plan before a failure lands, Dodge when
  damage would be dealt, Not Today when a threat is drawn. That needs a
  resolution stack with response windows. A framework's turn/phase model would
  have to be worked around rather than used, and it would also dictate the server.
- **React DOM, not a canvas or game engine** (Phaser, Pixi, Godot, Unity). Cards
  are mostly rules text, and the interface is menus, details cards and drag-to-play. The
  DOM does crisp text, layout and accessibility for free. Animation (cards moving,
  dice rolling) is well within CSS and a motion library. The same build ships to
  Steam inside Electron.
- **Durable Objects for online play.** A turn-based co-op game needs one
  authoritative place per room that holds the game and pushes updates. A Durable
  Object is exactly that, keeps its own SQLite database, and is included in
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
- **Daily limits are per account, and shared with the account's other
  project.** They reset at 00:00 UTC. The ones that matter (checked December
  2026): Worker requests (100,000 a day, 10 ms of CPU each), Durable Object
  requests (100,000 a day; each incoming WebSocket message counts as 1/20 of
  one, outgoing messages are free), Durable Object compute (13,000 GB-s a day),
  and SQLite rows written (100,000 a day) and read (5 million a day), with 5 GB
  of storage in all. Static files never reach the Worker, so serving the client
  costs almost nothing, and the title screen costs nothing until the list of
  campaigns is opened: two requests, and a row read for each campaign on it.
- **Every campaign is a room, so every one spends from those limits,** one that a
  single person plays alone included. Rows written run out first:
  - *Making a campaign* is one Worker request, three Durable Object requests (a
    code from the list, the room, its listing) and four rows (the listing's
    code is indexed, which is a row of its own).
  - *Being in it* is two requests to connect, and one request and two rows each
    time the list's entry changes: someone joins, leaves or changes seats, a
    round starts, a scenario starts or ends.
  - *The lobby* is one row and 1/20 of a request each time someone turns the
    storybook's page, opens or closes it. Starting a scenario writes the
    campaign's row twice (the scenario, then who plays in it), and ending one
    writes it once. Picking rogues costs only the list's entry. A session's
    lobby comes to some 20 to 30 rows.
  - *Playing* is one row and 1/20 of a request per command, and the same for
    each press of a leader's that moves everyone on. A new round writes the
    campaign's row, beside the list's entry. An undo or a back-out is a row for
    each command it drops and one for the campaign's.
  - *Attention* (the room or enemy a player holds something over, passed on to the others) is
    1/20 of a request each time it changes, and stores nothing. A player alone
    in a room sends none.
  - *Rows read* are two each time a room wakes, one or two for each change to
    the list's entry, and the whole log, a row per command, for each client that
    joins or reloads and each undo or back-out.

  An idle room is hibernated and costs no compute.

  A whole scenario of 500 commands with four players comes to about 630 rows:
  500 for the commands, about 55 for the leaders' presses, 45 for some 15 rounds
  at three each, and 30 for its lobby. (The presses and rounds are what bot games
  have for that many commands; fewer players take more rounds over them, so one
  playing alone comes to about 800.) So about 160 of them a day fit. Each is
  about 60 requests before attention. Rows written still run out first until
  a scenario has some 11,000 changes of attention. Rows read come to some
  10,000 with 20 joins, reloads and undos between them, a third of what 160
  scenarios a day leave for each.

  A day that runs out stops new commands until 00:00 UTC; campaigns stay in their
  rooms. A finished scenario's commands are left where they are, since deleting
  a row costs as much as writing it. A room stays until a player deletes its
  campaign: a scenario is about 50 KB, so 5 GB holds some 100,000 of them.
  Deleting a campaign is one Worker request and two Durable Object requests.
  The two projects can only starve each other at real public-launch traffic.
- **No custom domain.** The game lives at a free `workers.dev` address; a domain
  costs a yearly fee.
- **CI is free.** GitHub Actions on a public repo has no minute limit on
  standard runners. Jobs stay small anyway (tests, a build, a deploy), so a check
  comes back fast.
- **Secrets stay out of reach of pull requests.** Anyone with write access can run
  a workflow from their own branch. A secret such as a Cloudflare token goes in a
  GitHub environment that only `main` can use, never in a plain repository secret.
- **Outside the free line, if it ever comes to it:**
  - Publishing on **Steam** has a one-off fee per game. **itch.io** is free, so a
    downloadable build would go there first.
  - **Code-signing** certificates for desktop builds cost money. Unsigned builds
    still run, with an OS warning.

## Repository layout

```
rogues/
  docs/             rules, content, this plan
  design/           the designer's folder (the engineer's side reads it, and changes it only with the engineer's explicit approval)
  packages/
    engine/         rules engine + all game content, pure TS, no DOM
  apps/
    web/            Vite + React client; wrangler.jsonc deploys it with the server
    server/         Worker + Durable Objects for online play (rooms, the list of campaigns)
```

Content (cards, locations, the scenarios) lives inside the engine package, because
card behaviour is code that hooks into the engine, and engine tests need real
cards to run against.

## Engine design

The engine (`packages/engine`) is the project's main risk, so its shape is fixed up
front.

- **State is plain data.** The whole game is one JSON-serializable object: decks,
  hands, the map, enemies, the Alarm, the dice RNG seed, the question currently
  waiting for an answer, and a log of events (`rolled`, `locks`, `cardMoved`, …)
  that the UI animates.
- **Every card is in one zone, and one function moves it.** A `Zone` (`types.ts`)
  names each place a card can be: a rogue's `deck`, `hand`, `discard` or `inPlay`,
  the `threatDeck`, the `threatDiscard`, `resolving` (the threat card
  drawn and not landed yet), `setAside`, `enemies` (on the map, with the cell),
  `attached` (to a location) and `removed` (out of the game). The state keeps
  each zone as an array in the order cards arrived, and `engine/zones.ts` is
  the only code that changes those arrays: `createCard` brings a card into the
  game, `moveCard(state, uid, to, from?)` takes it from the zone it is in to
  another, and `shufflePile` shuffles a deck. Rules and card hooks call those
  (or the helpers over them: `drawCards`, `toDiscard`, `spawnEnemy`) and never
  push to or splice a zone themselves.
- **A move is one event.** `moveCard` logs `cardMoved` with the card, the zone it
  left and the zone it reached, so the moves of a game, applied in order to its
  opening (every card in its owner's deck, the threat deck or set aside),
  give where every card is. The opening hands are the first moves of every
  game. A move says where, not why: the events that say why (`played`,
  `threatDrawn`, `threatCancelled`, `enemyDefeated`, `enemyDiscarded`)
  are logged just before the move they explain, and what is only a change of
  zone has no event of its own. Deck to hand is a draw, a card reaching a
  discard pile with no such event before it is a discard, and a card reaching
  `enemies` is an enemy appearing at that cell. `shuffled` marks a deck being
  shuffled and `cardCreated` a debug copy coming into the game. An enemy
  walking between cells stays in its zone and logs `enemyMoved`.
- **Piles for the UI.** `piles.ts` gives what a UI shows of a pile: the cards left
  in a rogue's deck in deck-list order (`deckContents`), which is the same all
  game and says nothing about the draw order, a discard pile in the order its
  cards arrived (`discardPile`, `threatDiscardPile`), and the counts. A UI
  reads piles through these, never from the state's arrays.
- **Rules are generator functions.** Each rule reads like the rulebook:
  `const result = yield* skillTest(...)`, `if (!result.success) yield* raiseAlarm(...)`.
  When a rule needs a player's input (a target, a card to discard, a chance to play
  a Fast card) it yields a prompt and resumes with the answer. This keeps the 40-odd
  card effects short, where an explicit step-by-step stack would need a small state
  machine per card.
- **A game is its setup plus its commands.** The `Game` driver runs the rules, stores
  the current prompt in the state, and accepts a command only if it is one of that
  prompt's options. Because dice come from a seeded PRNG in the state, replaying the
  same setup and commands rebuilds the same game exactly. That gives saving,
  restoring a server after a restart, undo for playtesting, backing out of an
  action, and bug reports that carry the setup and command log (see
  [Bug reports](#bug-reports)).
- **Backing out of an action is dropping commands.** `backOut` (`backOut.ts`)
  decides, from the pending prompt and the marks `Game` keeps for each command
  (the log's length, the RNG, the prompt and the option chosen), whether the
  prompt is part of an action the acting rogue is still building up to, and how
  many commands that drops: back over their own answers to the choice that
  started it. It refuses unless everything logged since that choice is the rogue
  paying for the action, saying what it is about or adding to its test (a list
  of what is allowed, so a new kind of event is final until it is put there),
  and when the RNG moved. The client drops the commands the way it undoes.
- **What such an action costs is held.** The rules pay costs when an action is
  chosen, so the state has them paid already. `heldCosts(game)`, beside
  `backOut`, reads from the log what backing out would give back: actions
  (Whisper's for an event counted apart), gear,
  the uses and exhausts of items, and the cards that go back to the hand. The
  client shows those as held (`game/held.ts`) and works out none of it.
- **An action for an event is counted apart.** A rogue has `actionsLeft` and
  `eventActionsLeft`, and the engine alone decides which an option spends: the
  option says so (`eventAction`), and `actionsSpent` says which it was. The
  client shows both and never works out which goes first. `rogueActions(rogue)`
  gives how many of each kind a turn holds and how many are left, and every row of
  pips is drawn from it: the client has no number of its own for a turn's actions.
- **A Spell's effect and its price.** A test may carry a `price` (`SkillTest`):
  what happens as it is rolled, which the test applies once the rogue commits
  and before any die is thrown, and what a failure costs, each a clause in words
  for the client to show. A card with
  `endOfTurn` leaves something `owed` on the rogue instead: it is in the state
  until their turn ends, and its coming and going are events.
- **Prompts are the legal moves.** Every prompt lists exactly the options its
  players may choose, with who may choose each. Where the UI lets a card, an
  action or a piece be put is built from the current prompt's options, so the client never
  re-implements a rule. A prompt is one of five kinds: `action` (the active
  rogue's turn), `window` (a chance to react), `test` (a skill test waiting for
  its roll), `choice` (a card or rule needs an answer) and `mulligan` (the
  opening hands). A choice's answers name the map cell, enemy, rogue or card
  each one picks, when it picks one, so the UI can offer the answer on that
  thing. A choice with one answer is asked like any other (`choose` in
  `engine/prompt.ts`), so the same action always takes the same commands; a rule
  with no answers to offer asks nothing.
- **An answer can carry cards.** An option with `pick` is answered with any
  number of the cards it lists, none included and `pickMax` at most, as one
  command (`cards` in the command; the rule receives them as `picked`). The
  driver refuses a card the option doesn't list, a card named twice and a card
  too many. A rule asks for cards this way with `chooseCards`
  (`engine/prompt.ts`), as Cool Head does. Which cards a player has in mind
  before answering is the UI's business: the game hears only the answer.
- **The opening hands.** Round 1 begins with a `mulligan` prompt in place of a
  Refresh (`engine/openingHands.ts`, phase `openingHands`). It asks every rogue
  at once and stays open until each has answered its `replace` option, in any
  order, with the cards of their hand to give up. For each answer the rule logs
  `handReplaced`, draws that many cards, moves the cards given up into the deck
  (in hand order, so the same set always makes the same game) and shuffles it.
  `Game.keepHands()` answers for every rogue still deciding with no cards, for
  tests and arranged setups.
- **Reaction windows.** At each timing point (after a roll, damage incoming,
  threat drawn) every rogue with something playable may
  respond. The window closes once each of them has passed since the last
  response, or as soon as a response settles it (the damage is prevented, the
  threat card cancelled), and a window nobody can respond to is skipped
  without asking.
- **No die rolls without the player.** Every skill test, from an action, a card,
  an item or a threat card, first stops on a `test` prompt for the testing
  rogue (`awaitRoll` in `engine/skillTest.ts`). It carries the test in its
  `beforeTest` trigger and offers that rogue's boosts (Fast cards and item
  abilities that apply before the roll, and their own rogue ability as a
  `rogueAbility` option, such as Falo's) and **Roll**. Playing a boost keeps the
  prompt open with the test updated; Roll rolls. Any other rogue with a
  before-the-roll response is offered it with Pass, and their chance ends when the
  tester rolls. The window after the roll is an ordinary reaction window.
- **Tests explain themselves.** A test records where it happens (`cell`, and
  `enemy` for an attack) and where its bonuses came from (`boosts`: the card that
  started it, each boost added before or after the roll, a rogue's own ability;
  `lentBy`: the card that adds a second stat). Every term names its source: a
  bonus none accounts for throws. A result records the round's bonuses it
  counted (`roundBonuses`), so a test can be told again after the round.
  `testStatus(state, test)` (`preview.ts`) turns that into what a UI shows: the
  terms added to the dice (each stat, each boost, each card's bonus for the
  round from `state.roundTestBonuses`), their sum,
  the total, the odds before the roll and the outcome after it. A term added
  once the dice were down is marked (`afterRoll`) and comes last, so the terms
  are in the order they are told, and `totals` is the running total: after the
  dice, then after each term. `resolvedTestTerms` and `resolvedTestTotals` say
  the same of a test the log has resolved. The client shows these numbers; it never adds them up itself.
- **What an option would do to a roll.** `optionPreviews(game)`
  (`optionPreview.ts`) answers, for any option of the pending prompt, what
  choosing it leads to: a test waiting for its roll, with where it stands now if
  the option only changes it; the outcome of a roll already made, with the
  damage it deals, as it stands and with the option; or another choice, with a
  preview for each of its answers. It is built on replay: a copy of the game
  takes the option and the test is read from it, so it is exact for every card
  with nothing written per card. It looks one choice ahead at most. An
  option has no preview when anything random or hidden comes out before the
  roll (`reveals` in `backOut.ts`, and the RNG), so none tells that a face-down
  room is a trap. A replay takes a millisecond or two, so the game store makes
  the previews once for each prompt, and each option is worked out the first
  time it is asked about: a choice's answers as it
  is asked, and anything else only once a player points at it or picks it up.
  `optionAsks(game)` works out in the same way what an option would ask next, so
  a card that asks which room can be put straight on the room.
- **The round as steps.** `roundProgress(state)` (`round.ts`) lays the round
  out for a UI: Refresh (`opening` says when it is the opening hands in its
  place: round 1), the end of the player phase and the threat phase, each
  done, now or still to come, and the threat phase's own steps (Move,
  Attack, Alarm, Draw threats), which the engine logs as it reaches each
  (`threatStep`). With `turnState` for each rogue's turn and `nextRogue` for
  who it goes to next, that is the whole order of play. `roundOutlook(state)`
  says what the end of the player phase and each of the threat phase's steps
  will do as things stand, or why it will do nothing ("No one in reach"), and
  `PHASE_RULES` what each part of the round is. The client never works out what
  comes next.
- **Updates: what a command did, one event at a time.** With `record` on, a
  `Game` keeps an update for each event the last command logged
  (`Game.updates`): the event, and a copy of the state just after it, with
  `pending` null. Whoever drives the game reads them after `submit`; the next
  command replaces them. A debug command leaves none, and recording changes
  nothing: not the state, the log or the RNG.
  - *An event is logged once its change is applied,* in full and before anything
    else changes, so the state beside `damage` has the health it left. Some
    events announce what comes next, and are logged before it: those that say
    why a card moves (`played`, `threatDrawn`, `threatCancelled`,
    `enemyDefeated`, `enemyDiscarded`), `handReplaced` before the cards change
    places, and `enemyAttacked` and `fatigue` before the damage. `types.ts` says
    what each event means.
  - *Whatever a player could see changing logs an event.* That is the one thing
    presentation asks of a rule: a turn held or taken (`turnHeld`, `turnTaken`),
    actions paid (`actionsSpent`), an item ready
    again (`readied`), the round's test bonus (`roundTestBonus`) and a room's
    ability lost (`abilityLost`) each have one, as does an objective secured or
    lost (`objectiveSettled`, after what settled it), and `revealResolved` and
    `threatResolved` say that a reveal or a threat is over.
    `updates.test.ts` plays whole games and fails on a visible change with no
    event to account for it.
  - *The engine never decides what is worth showing,* nor how the screen moves
    from one state to the next. That is the client's, and changing it never
    touches the engine.
- **Moments: how the client divides the updates.** `moments(game)`
  (`apps/web/src/game/moments.ts`) divides the last command's updates into
  stretches that are each one thing to a player, with the events in each and the
  state at its end. Its `ROUND` table says how each part of the round divides:
  each rogue's opening hand, Refresh, the end of the player phase, each enemy's
  move and each attack (or one for a step in which nothing moves or attacks),
  the Alarm, each threat. A turn has no moments but the tests, the reveals and
  what hurts a rogue for what they did in it, which are moments wherever they
  happen: a reveal from the move into the room to `revealResolved`, a test from
  its start to all it did, unless it is told as part of something larger, such
  as the threat that asked for it, and each attack on a rogue leaving a room
  (`leaving` on its `enemyAttacked`) or danger taking effect (`dangerActed`) up
  to the next one or the move, with an Alarm threshold it reached told apart.
  What a Spell does as it is rolled is shown as a step of its own ahead of the
  dice (`ahead`, in `game/steps.ts`): the game store plays it, then the roll.
  A moment ends only where the rules have finished something, so its state is
  whole, and it may have begun before a prompt it asked on the way. All of it is
  read from the game alone (the log, the prompts its commands answered, the
  updates), so a game rebuilt from its commands divides the same way.
  `playback` (`game/steps.ts`) chooses which moments are shown, which of those
  wait and who leads each, and which one rests beside what is asked next (see
  [Online play](#online-play)).
- **Motion: how the screen moves from one state to the next.** The game store
  presents one thing at a time (a step, or the game as it stands), and with
  each a `transition`: `plan(events, state)` (`apps/web/src/game/motions.ts`)
  turns the events logged between what the screen showed and what it shows now
  into motions in beats, each naming what it moves by what it is (a card's uid,
  a rogue's deck, a piece, a room), and which numbers keep their old look until
  a beat lands. The one motion layer (`view/Motion.tsx`) notes where every
  anchored thing is just before the store's state changes (`data-motion` on
  whatever shows it), and plays the plan over the new state once it is drawn.
  Own input, a partner's command and a step all reach the screen that way, so
  they all move the same way; a cut (`showGame`: a game rebuilt, an undo, a
  debug change) has no transition. The "now" box is held the same way as
  everything else: it and its card keep their old look until a new card has landed
  or a room has turned, and what something did is blank until the last beat ends. What an action held (`heldCosts`) is planned
  from what the screen held before and holds now, since no event says that a cost
  became final: `plan` spends it, and `planBack` gives it back when the game
  shown is the one on screen backed out of, whoever backed out. A passing step's timer includes its motion
  (all but the light going to its phase, `leadMs`),
  and the store's `acknowledge` moves on from a step that waits only once its
  motion has ended. How it looks is in [ui.md](ui.md#motion).
- **Sound goes with motion.** Each `transition` also carries its sounds:
  `soundsOf(events, plan, state)` (`apps/web/src/game/sounds.ts`) gives each a
  moment in the plan, so it is planned from the same events and tested the same
  way. The motion layer plays them in its own time, an objective's card plays
  its own (`view/settledObjectives.ts`), and `ui/sound.ts` is the one place that
  makes a sound, through the Web Audio API, which can also play a clip higher
  or lower. The clips are short MP3s in
  `apps/web/src/assets/sounds/`, about 490 KB in all, fetched on the player's
  first click or key press and served as static assets, which are free. All are
  CC0; each one's source is in `sources.txt` beside them. What is heard and when
  is in [ui.md](ui.md#sound).
- **Objectives.** A scenario's `objectives` (`content/jailbreak.ts`) are data
  (id, name, what it takes, XP, the card it also earns) and one hook,
  `check(state)`, which says where it stands: `done`, `open` or `lost`, and its
  progress in words. `missionScore(state)` (`engine/objectives.ts`) reads them
  all, with the XP found along the way (`bonusXp`, the Barracks) and the XP
  secured so far. The game's result is that same score, taken when the last
  rogue is out, so what a player reads during play and at the end can't
  disagree. A change that can settle one (a death, an escape, an enemy leaving
  play) is made inside `settlingObjectives`, which compares the standings
  before and after it and logs an `objectiveSettled` for each that is no longer
  open. An objective is settled once and for good. Everything outside the
  scenario names an objective by its id.
- **Offering and holding a turn.** Each rogue's `turn` in the state says where
  they stand in the round's turns: `waiting`, `offered` it, `acting`, `held` or
  `done`. `offerTurn` (`engine/flow.ts`) gives the turn to one rogue
  (`activeRogue`), `offered` while another is still to act, and the turn prompt
  then has a `hold` option. Choosing it logs `turnHeld` and passes the turn to
  `nextRogue(state)`; any other answer logs `turnTaken` and makes them `acting`.
  `turnStarted` is logged each time the turn comes to a rogue, so one who holds
  has several in a round. A UI reads `turnState(state, rogue)`, which adds
  `out` for the dead and the escaped, and `nextRogue` (`preview.ts`).
- **What is left of a turn.** A turn ends only when its rogue chooses End turn
  or is out of the game, so with nothing else to do it waits with End turn as
  its one option. `turnLeft(state, rogue)` (`why.ts`) says what the acting
  rogue has left, in words: the actions (and, while the turn can be held, who
  that passes it to), none but something free still to do, or
  nothing but ending the turn (`onlyEndTurn`). It reads the rules, not the
  prompt's options, which the game store narrows to the player's own seats, so a
  partner's screen says the same.
- **What a location says.** A location keeps its card's text in parts:
  `revealText`, `text` (its rules and actions) and `setupText`.
  `locationText(def)` (`content/registry.ts`) is what a player is shown
  wherever a location's text appears: its On Reveal, labelled, then its rules.
  The setup line is kept as the card prints it, but it's for laying out a
  physical board, so nothing shows it.
- **What a success settles.** `wouldSettle(state, test)` (`why.ts`) says it in a
  word or two when it settles something for good: "Opens" for a room's last
  lock, "Kills it" for an enemy's last health.
- **Who sees whom.** Plain facts per enemy (`sight.ts`), for a card or a token
  to show. `enemySight(state, enemy)` gives the rogues it can see, in its room
  and in connected ones: those who aren't hidden. `enemyForecast(state, enemy)` says what it still
  does this round, as things stand: the room it moves to (`to`, null when it
  stays), why, and every rogue it attacks where it ends (`attacks`). A rogue
  the attacks before its own would kill isn't among them: `attacksToCome`
  (`engine/enemies.ts`) goes through them in the order the threat phase does,
  taking each to land. What an Alarm threshold would do is never told. The marks
  on its token, its details card and the round strip's counts (`roundOutlook`)
  all read it, so they agree. `enemyKeywords(state, enemy)` spells out the keywords it has now.
  They never draw on the RNG or change the state: the threat phase and
  `enemyForecast` read one rule, `planMove` (`engine/enemies.ts`).
- **Ties in enemy movement** are settled ahead. Each enemy carries `favours`:
  every rogue and every room, each in a random order. `planMove` takes whichever
  of those that tie comes first, so an enemy's move is a pure function of the
  state. The orders are rolled with the game's RNG as the enemy comes into play
  and again as each round starts.
- **Who can't leave, or come in.** One check says whether a piece, rogue or enemy, can leave
  its room, and what keeps it there: `keptBy(state, piece)` (`engine/leaving.ts`).
  Beside it is the check for a room an enemy can't enter (Grav, while hidden), and
  `heldEnemies(state, events)` (`sight.ts`) names the enemies either one held back.
  Every movement consults it: the Move options, a card's move and the threat phase's
  plan (so `enemyForecast` says why an enemy stays). A card keeps pieces in a room with `holdRoom`, which lasts until the round
  ends. In words, for the client: `rogueNotes(state, rogue)` (with a free move
  waiting), `roomNotes(state, cell)` and `cantMoveTo(state, cell)` (`why.ts`).
- **Moving, and what leaving provokes.** Every move a rogue makes is `moveRogue`
  (`engine/moving.ts`): the opportunity attacks of the room they leave, then the
  damage of what is attached to it, then the move and what arriving sets off. A card whose move draws none passes
  `unopposed`. `provokedBy(state, option)` (`provoked.ts`) says what an option of
  the pending prompt would bring on: the enemies that attack, in order, the dangers that hurt, the
  damage, how far the Alarm rises, whether it would kill the rogue, and all of
  it in words; null for an option that provokes nothing. It reads the enemies
  from the same place as `moveRogue`, and doesn't say what an Alarm threshold
  would do, which players don't know.
- **Dangers that stay.** A danger in front of a rogue does what its `onRogue` says
  (`defs.ts`): what a move costs, how the dice count, and what happens on a move, on
  damage dealt or at the end of a turn. One attached to a room does what its
  `attachment` says. `burdensOf(state, rogue)` lists a rogue's, and which are
  injuries. Whatever one does by itself is logged as `dangerActed` first. The actions
  an enemy or an attached danger offers are on its definition too, and become the
  options `enemyAction` and `dangerAction`.
- **Unseen** is one definition, `isUnseen(state, rogue)` (`engine/state.ts`). A
  card with `onlyUnseen` can't be played or used otherwise, and its state says
  why. `cardKeywords(def)` (`keywords.ts`) spells out a player card's keywords.
- **Card states.** `cardStates(state, rogue)` (`cardStates.ts`) gives the state
  of every card in a rogue's hand and of every ability of their cards in play:
  `ready` (an option for it is in the pending prompt), `waiting` (a Fast card or
  item ability whose moment hasn't come, with the trigger and a plain label such
  as "an attack"), or `blocked` with a structured reason (`notYourTurn`,
  `noActionsLeft`, `notEnoughGear {need, have}`, `exhausted`, `noUsesLeft`,
  `turnPhase`, `conditionNotMet`, `stopped {by}`). `stopped` is for a card that
  would be playable or usable this instant but for something in play that forbids
  it, and `by` lists what: an enemy (Varick), a card in force on the room (Lure)
  or the room itself (Empty Hall), each with its id and name. When anything else
  is in the way too, that is the reason instead. A card with nothing to use it on,
  or whose own text asks for something that isn't so ("only when Unseen"), is
  `conditionNotMet`. Each state also carries a `plain` line for
  players and a `detail` line naming the rule and the facts, for the designer and
  the engineer; the engine words both, so the client only shows them. A card with
  a condition explains it with a `whyNot` hook beside its `canPlay` or `canUse`,
  whose `stoppedBy` names what forbids it, if that is all that does,
  and a Fast card or ability whose trigger alone would mislabel its moment sets
  `waitsFor` (Brute Force waits for "an attack"). `actionStops(state, rogue)`
  (`actionStops.ts`) gives the basic actions that are `stopped` in the same way:
  each move, lock pick or Sneak, with the same reason and lines.
- **Cards are data plus hooks.** Each card is a record with name, class, type,
  cost, uses and display text, plus behaviour written in TypeScript against a small
  effect API (`gainGear`, `removeLocks`, `attemptPickLock`, …). Most of the numbers
  the designer tweaks live in the data. What an item's ability costs (an action,
  a use, exhausting it, gear) is data too, and the engine charges it from there.
  The printed words for that cost (`costText`) are kept apart from the card's
  rules (`text`), so a UI can say the cost its own way; `cardText(def)` and
  `locationText(def)` give the whole text as printed.
- **Debug changes are commands too.** Forcing dice, setting the Alarm, placing a
  rogue, giving a card or spawning an enemy are recorded in the command log like
  any other command, so a debugged game still replays. Tests and the playtest debug
  panel use the same commands.
- **Per-player views.** `viewFor(state, player)` says what one seat may see: it
  hides the dice seed, every deck's order, the contents of every deck but the
  seat's own, the other rogues' hands (and their card options in a pending
  prompt), set-aside cards, and which Prison Cell is Barlo's. `seesZone(zone,
  player)` says whether a seat sees the faces of the cards in a zone: hands are
  their owner's, decks and set-aside cards are face down for everyone, and the
  rest is face up on the table. A `cardMoved` names its card whoever is looking,
  so `seesMove(move, player)` says whether a seat saw that card (its face shows
  at one end of the move) and `viewFor` hides the card in the moves it did not.
  The moves a UI shows face down are another rogue's cards going between their
  deck and their hand: their draws, their opening hand, and a card they search
  their deck for. Online clients still hold the whole game (see [Good
  faith](#online-play)): keeping hidden things off the screen is the UI's job.

## Bug reports

Playtesters file reports from the game menu (see [ui.md](ui.md#game-menu)). A
report is one JSON file:

```json
{
  "format": "rogues-report",
  "version": 3,
  "kind": "bug",
  "text": "Lydia's gear went to 0 after Hidden Cache.",
  "filedAt": "2026-12-20T15:42:53.001Z",
  "build": { "commit": "9891463bdaedf2d1f563ab876e7627225b4fa3f8", "dirty": false },
  "replay": {
    "setup": { "seed": 12345, "rogues": ["spider", "lydia"] },
    "commands": [{ "type": "choose", "player": "spider", "option": "pickLock:B1" }]
  },
  "client": {
    "device": "mouse", "viewport": { "width": 1440, "height": 900 },
    "userAgent": "…", "camera": { "x": 552, "y": 631, "zoom": 0.7 },
    "cursor": { "zone": "map", "cell": "B1" }, "cursorVisible": false,
    "open": { "menu": null, "prompt": null, "debug": false, "left": null, "gameOver": false },
    "error": null,
    "recent": ["Round 2", "Spider's turn"]
  }
}
```

- `replay` is the engine's own record of the game (`toReplay`), the same data
  its room stores, so the game rebuilds exactly.
- `build` is stamped into every build by `apps/web/vite.config.ts`: the git
  commit, and whether the working tree had uncommitted changes that could reach
  the build (docs, `design/`, `reports/` and Markdown don't count).
- `client` is what the screen showed when the game menu was opened: the open
  menu, the pending prompt, the panels, the last refused
  command and the last lines of the log.
- `version` changes whenever the file's shape does, and only a report of the
  current version can be read: one of another version is refused, saying which it
  is. Its own commit still reads it. The format is in
  `apps/web/src/report/format.ts`.

### Versions

The build's git commit is its version. `pnpm run deploy` refuses to run with
uncommitted changes that would reach the build, and warns when the commit isn't
pushed to its upstream yet, so every live build maps to a commit anyone can
check out. Reports from a local dev build can still be dirty, and say so.

A replay is only exact on the code that recorded it. Rebuilding a report
(`rebuildGame` in the engine) applies the commands in order and stops at the
first one the engine refuses, such as an option that is no longer offered,
keeping the game as it was up to there. Rather than throwing, it reports
**"Replay diverged at command N of M"** with that command and the prompt the
engine offered instead.

Both ways of reading a report label its build against the code reading it:

- **same build**: the same commit, both clean. The replay is exact.
- **different build**: another commit. The replay may play out differently.
- **dirty build**: the same commit, but one side had uncommitted changes.

### Reading a report

Put report files in `reports/` at the repository root. It is gitignored:
reports stay on the engineer's machine.

- **`pnpm report <file>`** (a path, or a file name in `reports/`) replays the
  report through the engine and prints it as text: the report's text and kind,
  the report's commit next to the current HEAD with the build label, where the
  replay diverged if it did, the round, phase and Alarm, each rogue (location,
  health, gear, hand, items in play, hidden), enemies, locations with their
  locks, the pending prompt with its options, what the player's screen showed,
  and the last 30 lines of the log. On a different build it prints the steps to
  replay the report on its own code: `git worktree add` to a sibling folder at
  the report's commit, `pnpm install` there, then `pnpm report` there.
- **`http://localhost:5173/?report=<file>`**, in `pnpm dev` only, loads
  `reports/<file>` into the game: the rebuilt game, the menu the
  player had open, and a banner with the report's text, the build label, and any
  divergence. The dev server serves `reports/` itself, and nothing from it
  reaches a production build. The game it loads is in no room: it's *detached*,
  so its changes go nowhere and whoever opens it plays every rogue.

Both are made for an agent as much as a person: one reads the text summary, the
other opens the URL and takes a screenshot. The `bug-report` skill
(`.claude/skills/bug-report/SKILL.md`) says how an agent reads a report.

## Views in isolation

Each part of the HUD (a room, the round strip, the "now" box, the log, the
objectives, the band, the piles, a pile's list, a rogue's menu) is a pure view in `apps/web/src/view/`:
it draws only its props, which a function beside it derives from a *scene* (the
game state, the step on screen or what rests, and UI state such as the cursor or an open menu).
The live game builds the scene from its stores; a thin wrapper passes the
callbacks.

In `pnpm dev`, **`http://localhost:5173/?render=<Component>&example=<name>`**
draws one view alone in a named example state, centred on the map's background,
with optional `&caption=`, `&width=` and `&height=`; `/?render` lists
them all. Each example (`apps/web/src/dev/examples.ts`) is a setup plus commands
run through the engine, never a hand-written state, and a test runs every one of
them. The route never loads the game, so no room is made or joined, and nothing
from it reaches a production build. `pnpm shot` takes a still of one (below).

## Screenshots and recordings

Two commands show the game without anyone opening a browser. Both are made for
an agent to run and for a person to look at what they make:

| Command | Makes |
|---|---|
| `pnpm shot <capture> …` | Stills: one PNG per capture, with its caption on a note above it |
| `pnpm film <clip> …` | Short films: one MP4 per clip, with captions that change as the player acts |

`pnpm shot --help` and `pnpm film --help` list the options. The two skills say
how an agent uses them and shows the result: `component-screenshot`
(`.claude/skills/component-screenshot/SKILL.md`) for stills, `film-clip`
(`.claude/skills/film-clip/SKILL.md`) for films.

**What is captured.** A still is one component alone, on the isolation route
(`Band/odds-boosts`), or the whole game (`game:Band/odds-boosts`, or
`report:<file>` for a saved bug report), with steps played first if a menu, a
panel or a details card should be open (`--do "click room:B1"`). A film is a
*clip*: a file in `apps/web/scripts/capture/clips/` that says where the game
starts and what a player then does, in a few lines. A new film is a new clip,
never a new recorder.

**The game's state always comes from the engine.** A capture of the whole game
starts from a component example (`apps/web/src/dev/examples.ts`), optionally
some steps short of its end so the capture plays the rest by hand, with debug
changes added, or from a saved report. The page of the checkout being captured
runs the example through its own engine, and the game is loaded the way a bug
report is (`/?report=`): detached, in no room, its viewer holding every rogue.

**Things are found by what they are.** A step names its target as `room:B1`,
`hand:Skillful`, `button:Roll`, `button:Pick lock`: these resolve through the
anchors the views put on things (`data-motion`, `data-details`) and their roles
and accessible names, never through a position on the screen. A pointer drawn
on the page shows where the player's hand is, and each press.

**Its own server, its own browser.** Each run starts the dev server of the
checkout it captures (Vite with the rooms' Worker, as `pnpm dev` runs it) on a
free port from 5400 up, and stops it when done, so it never goes through a
server someone is using and never needs `pnpm dev`. The browser is
playwright-core's headless Chromium, never the user's Chrome. If a file the
page uses is saved while a capture is being made, the page is redrawn under
it: the capture is still written, and the command says which files changed,
that the result can't be trusted, and exits with an error.

**The caption is the isolation route's note**, drawn by the browser with that
route's stylesheet and set above the capture, never over it: under the note is
the whole window at the size the device shows it (1280 × 720 for the game unless
`--size` says otherwise; a component has a size it reads well at). A before and
an after (`--before <checkout>`) are captured in two checkouts, each through
its own server, and set together under one caption: stills side by side, films
side by side when both fit the width of one window, else one above the other,
with each moment lined up on the player's act.

**How a film is made** (`record.ts`, `plan.ts`, `encode.ts`):

- The page runs slower than life while it is filmed, its timers and its
  animations both (half speed; half as fast as its slow motion when the film
  has some, so an eighth for 4× slower), and every frame the browser draws is
  kept with the time it was drawn. Played back at either speed, there are
  frames to spare for the film's 60 a second.
- The film is cut at its captions. Each stretch plays at the game's speed; in
  slow motion (a clip's `slow`, or `--slow`), a stretch in which the player
  acts plays again, slower, from just before the act until the screen stops
  changing, and the note says which pass it is.
- The colours are the page's. The frames are lossless PNGs and stay RGB until
  the last step; every pixel is doubled before the film's 4:2:0, so thin
  coloured edges keep their colour; RGB is converted to BT.709 limited range
  explicitly and the stream is tagged as that. (Lossy frames, or ffmpeg's
  untagged default conversion, give colours that are visibly off.)
- Beside each film, `checks/` holds one still per caption, taken from the film
  itself, and the command prints what each step did and what the "now" box
  said after it, so a film can be checked without playing it.

Everything is written to the gitignored `reports/` of the checkout the command
runs in, in a folder per run (`reports/shots/<run>/`, `reports/film/<run>/`),
with files numbered in the order asked for, and the command prints their
absolute paths.

It needs the checkout's dependencies installed (`pnpm install`), `ffmpeg` on the
PATH for films, and playwright-core's headless Chromium, which is downloaded
once per machine: `pnpm --filter @rogues/web exec playwright-core install
chromium-headless-shell`. The pinned playwright-core version decides which
Chromium that is. All of it is a dev dependency under `apps/web/scripts/`: none
of it reaches a build or the Worker.

## Online play

The game is played as a campaign, and a campaign lives in a room, one that a
single person plays alone included: there is no game that lives only in a
browser. The title screen makes a campaign, or lists those to join; nobody
types a room code. It stays in its room, so players can leave and come back, or
move from one device to another, and find it exactly as it was.

- **A room is in its lobby, or playing a scenario.** It keeps the campaign: the
  page its storybook is at, and each scenario finished (when, with which
  rogues, who played, and the objectives done). While a scenario is being
  played it also keeps that game's setup and command log. `start`, from the
  lobby, begins one for everyone; `finish`, from its end, adds it to those
  finished and puts the room back in its lobby. Two players who press at once
  are a race like any other, and the first wins.
- **Each player goes back from the end of a scenario on their own.** The first
  to press Back to the lobby sends `finish`. The room then stores, in one write,
  the finished scenario, its storybook open at that page, and that it is playing
  nothing, and tells everyone how its lobby stands. The client of whoever
  pressed goes there. Any other whose game is over stays on the Game Over panel,
  keeping what it hears of the lobby, and its player's own press only changes
  their screen: the room is sent nothing, so a scenario is written down once
  however many leave the panel (`staying` in `net/online.ts`). The room doesn't
  know who is still reading. To it everyone is in the lobby, so a `start` goes to
  them all and takes each into the scenario, and a page that reloads comes to
  the lobby.
- **Nobody hosts.** Everyone in a room can do all there is to do there, so a
  campaign needs none of its players in particular to go on.
- **The room's code is in the address,** as its `room` parameter
  (`/?room=K7QM`), so a reload returns to the room and the address is the invite
  (`ui/rooms.ts`). With no room in it, the page opens on the title screen. An
  address naming a room that doesn't exist returns there too, and says so, and
  so does everyone in a campaign when it's deleted.
- **What a device keeps** (`net/device.ts`, in localStorage). There are no
  accounts. A device has the player's name, a random id that says it is them
  whatever name they go by, and the campaigns they have held a rogue in, with
  the rogues they last held in each. Those are listed to join whether or not
  anyone is in them, and the rooms themselves say how each stands. Clearing the
  browser's data forgets it: the campaigns are still at their addresses. The
  same person on another device is told apart by the id, and taken for one in a
  list by the name.
- **The room orders, the clients run the game.** A room
  (`apps/server/src/room.ts`) is a Durable Object named by a four-character
  code. It stores the campaign, and the setup and command log of the scenario
  being played, in SQLite and relays each new command to every connection. It
  never runs the engine: Workers Free allows 10 ms of CPU per request, and
  replaying a whole game costs a few milliseconds. Every client runs the engine
  on the log itself, so checking that a command is legal happens on the client
  that makes it.
- **What travels.** On connecting, a client hears the room's stamp (see
  Versions below), or that it is in its lobby, and says hello. In the lobby the
  room answers with how the lobby stands, about a kilobyte at most. In a
  scenario whose stamp is the client's own, the client says how much of the log
  it has and the id it ends with (see Races below), and the room sends the rest,
  with the place everyone is at. A client that has none of it, or whose log isn't
  the room's that far, gets the whole game, about 10 KB. After that each message
  is one command of about 50 bytes with two ids of 16 characters, or a press that
  moves everyone on. The protocol is in `apps/server/src/protocol.ts`.
- **Every change is applied at once.** A player's command is applied to their own game
  the moment they make it, then sent. Dice come from the RNG in the state, so even
  a roll shows its real result before the room confirms it. Other players'
  commands are applied as they arrive, so everyone sees every step: each boost, pass, move
  and roll.
- **The screens in a room play the rules' own steps together.** A command
  that makes the rules do things of their own (the threat phase, a Refresh, a
  test's result before the next question) is applied to the game at once, like
  any other, with its updates recorded. `playback` (`game/steps.ts`) takes the
  moments they divide into and picks the ones worth showing as steps: not a room
  that only turned over, or a hand that was kept. A roll's result, or what a
  reveal did, rests beside what is asked next when that is the same rogue's own
  turn going on. Before anything else that is asked (a choice, another rogue's
  turn) a result is a step that passes on a timer, and a reveal isn't shown.
  One that killed a rogue, or in which the Alarm brought an enemy in, is always
  a step that waits. The game store
  then shows those steps one at a time, a roll's dice always first, some passing
  on a timer and some held until the player who leads them presses
  (`game/store.ts`). Each step names its leader, a rogue, so whoever holds that
  rogue leads. A moment passed over never enters the queue, so it costs no time
  and no press. The store's `state` is what the screen shows, which can be behind
  `game`, the game as it stands. A command that arrives meanwhile is applied to
  the game, and the screen goes past the steps before it: whoever made it had
  seen them through. Each change presented brings its motion (see Motion above): a step
  that passes stays for its motion and then its own time, and takes no press; the
  leader's press moves on from one that waits only once its motion has ended,
  settling it if it hasn't. A step that is one player's news only (a rogue's new opening hand, for
  whoever holds that rogue) is shown to them alone (`ownStep`), and nobody leads
  it.
- **The room keeps the place everyone is at.** A `Place` is a command's index and
  how many of its steps everyone has been moved past; every client divides a
  command into the same steps, so the two numbers mean the same on all of them.
  A leader's press moves their own screen at once and goes to the room, which
  stores it beside the log and passes it on, and each client moves on to it
  (`moveOnTo`). The room takes a place only for the log's last command, by the
  same test as a command (see Races below), and only further on than the one it
  has, so a press that a
  command, an undo or another holder's press overtook does nothing. A press in a
  command the room hasn't relayed back yet is said once it has. The room never
  works out a step, who leads it, or whether anyone is waited for. Only the last
  command can have steps still to see. A client that joins or
  reloads, or whose game is rebuilt from the log (someone backed out or undid, a
  lost connection came back), is shown the step still waiting at that place, or
  else the game as it stands, with no timed step played again (`showGameAt`,
  `returnTo`). Nothing times out: a step waits as long as its leader takes, or
  until someone else takes that rogue's seat. A new game and a debug change show
  at once.
- **Races.** The room takes commands in order, and the first to arrive wins. In
  order means after the exact command its sender made it after: a
  compare-and-swap on the end of the log.
  - Every command has an **id**, a hash of the command and the id before it, so it
    stands for the whole log up to there. The setup's own id is the first. The
    client that makes a command works its id out (`commandId` in the engine's
    `replay.ts`, so that the stamp covers it), and can name it at once as what
    its next command comes after. The room stores the id in the command's row and
    never works one out: to it, ids are strings to compare.
  - Everything that changes the log or ends the scenario (a command, an undo or
    back-out, a restart, `finish`), and a leader's press, says the id it was made
    `after`, and `epoch`, which counts rewrites of the log. The room takes it only
    when `after` is the id its own log ends with and the epoch is its own. So when
    a gesture sends two commands and another player's beats the first, the second
    is dropped with it, though the next place in the log is free. `start` has no
    log to follow: its epoch says which lobby it was made in.
  - The client whose command lost sees the winning command arrive in its place and
    rebuilds its game from the room's log, with no message: races only come from
    misclicks, since players are talking to each other.
- **A client whose game isn't the room's** gets the whole of the room's, and
  rebuilds from it. It finds out when a command arrives that doesn't follow its
  log, when its log's end isn't the room's as it reconnects, or when the room
  drops something it sent: the room answers that with `refused` and the id its
  log ends with, which after a race only confirms what the client has already
  corrected. From finding out until the game arrives, it takes no input. If the
  engine refuses a command of the room's own log, it does so on every client,
  since all have the same one, and nobody could play on. Each then has the room cut
  the log back to the last command that stands, as an undo does, and the first to
  arrive does it. Until then the game takes no input, and a notice says where it
  stopped.
- **The room stores a change before it makes it,** so a write that fails leaves
  the room as it was, with nobody told of the change. The client that made it is
  ahead of the room until the next thing it does is refused, or it reconnects.
- **Offline.** With no heartbeat the client can't know the room is reachable,
  only that something failed: the browser closed the connection, or a message
  couldn't be sent. Only then does it count as offline: the game takes no input
  and a notice offers Reconnect. Nothing on screen claims a connection while
  nothing has failed. A command in flight when it dropped either reached
  the room or didn't: on reconnecting the client takes the room's log as it is and
  drops anything of its own the room doesn't have. Nothing is retried and nothing
  waits on a timer. A connection is reopened when the browser reports the network
  is back, when the tab is shown again, or when the player presses Reconnect. A
  connection that dies without the browser noticing goes unnoticed until the
  browser closes it or a send fails.
- **Seats.** A seat is a rogue. A player holds any number of them: all of them
  to play alone, some to share the game, none to watch. Seats are shared and
  permissive: any number of players, or one player's several devices, can hold
  the same rogue, and taking a seat takes it from nobody. The room doesn't
  decide who holds what. It passes on who sits where and accepts any rogue's
  command from anyone (good faith), so when two holders of one rogue act at
  once, the first command to arrive wins like any other race. Someone playing
  on a tablet and a laptop holds their rogues on both, and the game takes
  whichever acts first. A player who means to leave a rogue to a friend lets go
  of it themselves. A rogue nobody holds has nobody to act for them, and their
  step in the round strip says so. In the lobby a rogue is taken once: the
  screen offers only those nobody has, and four at most. Two who take the same
  one at the same moment both hold them. Someone who comes to a scenario under
  way with no seats is seen as choosing one until they take one or choose to
  watch (`chosen` in the protocol).
- **A tab keeps its seats.** A tab remembers what it held in each room for its
  own session (sessionStorage, by room code) and holds it again on connecting,
  after a reload or a dropped connection. A tab that comes to the room anew
  takes back what the device last held there, but for rogues someone else has
  now, and those there is no room for.
- **Names.** Players name themselves, and the room passes names and seats on, so
  everyone sees who plays whom. A player without a name is "Someone".
- **A player acts for the rogues they hold.** The game state the UI gets offers
  only those rogues' options (`offeredTo` in `game/options.ts`, by way of
  `onScreen` in `game/onScreen.ts`, from the link's `seats` in `net/online.ts`), so the map, the cards, the deck, the "now" box
  and the keyboard all follow them, and a player who holds none can't act.
- **The rogue on screen** is always one the player holds: the one a window, test
  or choice asks, else the one acting, else the one shown last (`viewedRogue` in
  `game/describe.ts`). A player who holds none watches whoever is asked or
  acting. One place decides it and notices when it changes from one rogue to
  another (`ui/handOver.ts`); a view presents that hand-over
  (`view/HandOver.tsx`, see [ui.md](ui.md#the-hand-over)).
- **The list of campaigns.** One Durable Object (`apps/server/src/lobby.ts`)
  hands out room codes from a counter, scrambled so they don't look sequential,
  and keeps a summary of each room: its scenario, stamp, round and rogues, who
  has played in it, who's in it and when it was last played. Rooms update it
  only when that summary would change. A device asks for it with
  the codes of the campaigns it remembers (`GET /api/rooms?codes=`), and hears
  of the ones someone is in now, then the rest of its own. A campaign that is
  asleep is never listed for a device that doesn't know it.
- **Deleting a campaign.** Any of its players can delete it from the list
  (`DELETE /api/rooms/<code>`). The room drops everything it stored and closes
  every connection with a code of its own, which sends those players to the title
  screen; then the list drops the room. Its code names no room from then on. A
  room is listed once, when it's made, and only updates that entry afterwards, so
  an update still on its way when a campaign is deleted can't list it again. A
  device that remembers it forgets it the next time it asks.
- **Good faith.** Players only look at what the UI shows them: they don't open the
  console or read network traffic. So clients hold the whole game, seed and decks
  included, which is what lets them apply their own commands at once. The UI is
  responsible for showing each seat only what it should see.
- **Versions.** A recorded game is only sure to replay on the engine that
  recorded it, so a scenario is played only on that engine. Every build carries
  a fingerprint of the engine's source, worked out by
  `apps/web/scripts/engineStamp.ts` from the files under `packages/engine/src`
  that ship (not its tests). A room keeps the fingerprint of the build that
  began its scenario as that scenario's **stamp**, an opaque string the server
  stores and passes on without reading. The list of campaigns carries it, and a
  room says it first on every connection. Each client compares it with its own
  (`STAMP` in `apps/web/src/build.ts`, the one place that says what a stamp
  is). A client with another stamp reloads its page once, in case it is the one
  that's behind; if they still differ, the scenario is out of date. It can't be
  played, but the campaign can: the scenario is ended with nothing written of
  it, and begun again from the lobby. A client offers that only while nobody is
  playing it. A lobby has no stamp, so a deploy never costs a campaign more
  than the scenario being played, and one that leaves the engine alone costs
  nothing. A tab already playing keeps its game until it reloads. Each
  connection also reports its build's commit, and a notice warns when players
  are on different builds. Nothing reads data in an older
  build's shape: when how campaigns are stored changes, the old ones are gone.
- **Undo and debug commands** work for everyone in the room: they're playtesting
  tools. Undo, backing out of an action and a restart (with the same rogues, in
  the same seats) rewrite the room's log, and every client takes the new one. Undo
  and backing out are one message, which cuts the log back to a length: undo
  drops one command, backing out the few the engine says. A command that
  reaches the room before the cut wins the race, and the client that cut
  rebuilds from the room's log.

`pnpm dev` runs the Worker and its Durable Objects locally with Wrangler
(`vite.config.ts`), and Vite sends `/api` to it. Rooms persist in
`apps/web/.wrangler/state` between runs. The fingerprint there is of the
engine's files as they are on disk, committed or not, and an edit to one
reloads the page with the new fingerprint: the local scenarios begun before the
edit are out of date, as after a deploy, and undoing the edit makes them
playable again. To keep a game at hand while changing the engine, save it as a
bug report and open it with `/?report=`, which replays it as far as the new
engine agrees. `pnpm run deploy` builds the client and deploys it with the
Worker in one step (`apps/web/wrangler.jsonc`).

## Milestones

1. **Repository and tooling.** Workspaces, TypeScript, Biome, Vitest, a deployed
   "hello" page on Cloudflare.
2. **Headless engine.** All of Jailbreak's rules and content, covered by tests that
   play scripted games from a seed. Done when a full game can be played through
   commands alone.
3. **The client.** The UI from the
   [game documentation's wireframe](../design/material/rules/rogues-game-documentation.md).
   A debug panel (set the Alarm, draw a specific card, reveal the map) speeds up
   playtesting. Done when the designer can play Jailbreak from a URL.
4. **Rooms.** Every campaign in a room, made or joined from the title
   screen, with a lobby between scenarios, no accounts and no codes to type.
   One player holding every rogue, or up to four sharing them.
5. **Later:** XP spending and what else a campaign carries on, more scenarios, desktop builds.
