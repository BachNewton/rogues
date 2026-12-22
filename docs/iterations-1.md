# Prototype Iterations 1

Working through the designer's notes in
[design/feedback/iterations-1.md](../design/feedback/iterations-1.md),
one at a time. Each entry records:

- **Problem:** the bug or request, as the designer stated it.
- **Intent:** the design intent behind it.
- **Root cause:** why the prototype behaves the way it does.
- **Resolution:** what we do about it, and its status.

## Bugs and changes

### 1. Encumbered didn't remove gear when the player had no items

**Problem:** A rogue failed Encumbered with no items in play, and their gear
didn't go down. The card reads: *"Test 12 Might. If you fail, discard an item
from play. If you can't, you lose 3 gear."*

**Intent:** Each type of encounter card hits a different resource. Encumbered
hits what you own. Gear and items are the same resource in two forms (gear buys
items, which cost 1–3), so "lose 3 gear" is about one item's worth. The
fallback means the card always costs something: without it, a rogue who hasn't
played any items would be immune, and that's most rogues for most of Jailbreak.

**Root cause:** Most likely the UI, not the engine. The engine takes 3 gear when
there are no items to discard
([encounterCards.ts](../packages/engine/src/content/encounterCards.ts)).
However:

- Encounter cards resolve in the threat phase, one rogue after the other, with
  no turn active. The HUD's main character sheet follows whoever is being
  prompted, so if the test rolls without asking the first rogue anything, the
  sheet switches straight to the second rogue's encounter. The first rogue's
  gear change only shows in the small summary in the corner.
- The next Refresh then adds 1 gear, so by that rogue's next turn their gear is
  2 lower than before, not 3.
- The test result only shows in a toast that disappears.

No engine test covers the no-items case yet, so an engine bug isn't ruled out.

**Resolution:** Treated as a UI visibility problem. Revisit once the Resolution
panel (UI 2) and the click-to-roll change (UI 6) are in. Then confirm the
no-items case with an engine test.

### 2. Brute Force isn't offered during attacks, so it can't be played

**Problem:** Brute Force never came up during attacks, so it couldn't be played.
The card reads: *"Fast. Play when you attack an enemy. You get +2 Might to this
attack and deal +1 damage if it succeeds."*

**Intent:** Brute Force is Spider's big hit. Because it's Fast, it costs no
action and can be added to any attack (a plain attack, Shiv, Rusty Sword,
Chokehold). It's committed before the roll, so a miss wastes it: a gamble, where
All According to Plan, played after a failed test, is insurance.

**Root cause:** Most likely the UI, not the engine. An engine test shows that
attacking with Brute Force in hand opens the before-the-roll step and offers it.
The likely explanation is that a Fast card in hand looks unplayable during your
turn: clicking it does nothing, because it can only be played once an attack
has started. The client doesn't show which Fast cards can be played or when.
Other possible causes: Spider couldn't pay for it (for example after paying for
Chokehold), or the live site was behind the code.

**Resolution:** Treated as a UI problem. It's addressed by Fast cards lighting
up in hand when they can be played (UI 3). We can't see what the designer saw,
so the client gets an in-game bug report that saves a replay of the game (see
Tooling).

### 3. First Aid wasn't playable when an ally was damaged and had an injury card

**Problem:** First Aid couldn't be played even though an ally was damaged and
had an injury in play. The card reads: *"Action. Heal 2 damage or discard an
injury from a Rogue at your location."*

**Intent:** First Aid is the main way rogues help each other: in this set it is
the only card that touches another rogue's health or injuries, and the main way
to get rid of an injury. "At your location" rewards staying together, where
splitting up gets more locks picked. "Or" forces a choice when an ally is both
damaged and injured.

**Root cause:** Most likely the UI, not the engine. An engine test shows First
Aid is offered when an ally at your location is damaged and injured, and asks
which to treat. The likely situations where it really wasn't legal, with
nothing on screen saying why:

- the ally wasn't at the same location;
- the First Aid was in the other rogue's hand, and Action cards can only be
  played on your own turn;
- the healer had moved with Sprained Ankle, which ends their actions for the
  turn;
- the healer couldn't pay its 2 gear.

**Resolution:** Treated as a UI problem: the hand doesn't say why a card can't
be played. Addressed by the card states (Ready, Waiting, Blocked with a reason)
in [ui.md](ui.md#cards-in-hand), which also covers Brute Force (2). The debug
panel can now give a rogue an injury, so this situation can be set up directly.

### 4. Smash in the Door should also work on your location

**Problem:** A card change, not a bug. The card read *"Action. Remove two locks
from an adjacent location"*, and the engine did exactly that. The designer wants
it to reach your own location too.

**Intent:** Locks stop movement both into and out of a location, so they trap a
rogue inside a room as much as they keep one out. Jailbreak opens with both
rogues locked in Cell Block A, and as printed, Smash in the Door couldn't help
with that first problem. With the change, Spider can smash the team out of the
cell, which is the Brute fantasy. It also makes lock removal consistent: picking
a lock already reaches your location or an adjacent one.

**Root cause:** The card text limited it to adjacent locations.

**Resolution:** The card reads *"Action. Remove two locks from your location or
an adjacent location"*, and targets the same locations as picking a lock (the
wording matches the Pick lock rule and is for the designer to confirm). Open
question added for the designer: smashing isn't picking a lock, so Smash in the
Door can be played while Varick pins you.

### 5. Grasping Shadows should resolve at the end of the player phase, not the end of the round

**Problem:** A design change, not a bug. The card read *"Attach to your
location. At the end of the round, if there are any Rogues at that location,
deal 2 damage to each of them and discard Grasping Shadows."* Encounter cards
are drawn in the threat phase, the last step of the round, so "the end of the
round" came straight after the draw. The rogue who drew it always took the 2
damage, with no chance to react.

**Intent:** A warning, then a turn to react, then the effect. The shadows
attach when drawn; the players get a full round of turns to get out; anyone
still there at the end of the next player phase takes 2 damage. Leaving costs
actions, and locks can stop you leaving at all, so the card becomes a team
decision about health, time and the order of play. If nobody is there, the
shadows stay and deny that room until they catch someone.

**Root cause:** The card's timing, and an engine with no end-of-player-phase
step for effects to trigger on.

**Resolution:** The round gains an end-of-the-player-phase step, between the
player turns and the threat phase, where attached cards trigger. The card reads
*"Attach to your location. At the end of each player phase, if there are any
Rogues at that location, deal 2 damage to each of them and discard Grasping
Shadows"* (wording for the designer to confirm). For the UI: an attached shadow
needs a clear warning on its room, not just the word "shadows".

### 6. Sprained Ankle should make moving cost 2 actions, not end your turn

**Problem:** The designer answering an open question. The card read *"When you
move, you can't take any further actions this turn"*, and the engine ended your
turn after any move, blocking even free actions such as Stolen Uniform.

**Intent:** The injury should feel like limping: everything takes longer.
"Moving costs 2 actions" is easy to understand and plan around. The old rule
was easy to dodge by always moving last, and punished the order you did things
in rather than the injury itself. Resting stays a choice: end a turn without
moving and test Might 10 to shake it off, or push on slowly. First Aid removing
an injury becomes more valuable.

**Root cause:** The card's rule, read literally.

**Resolution:** Agreed. Moving costs 2 actions while Sprained Ankle is in play,
so the Move action is offered only with 2 actions left. Card text along the lines
of *"Moving costs you 2 actions"*, for the designer to confirm. Open question for
the designer: moves that don't use an action (Quick, Lydia's ability) stay free.

### 7. Good Luck Charm should be used before the roll, not after

**Problem:** The designer answering an open question. The card (*"Spend a use
and exhaust: You get +2 to a Will test or +1 to another test"*) doesn't say when
it's used, and the engine read it as after the roll.

**Intent:** A calculated gamble, not a retroactive fix. After the roll, the
charm is never wasted: you use it only when +1 turns a miss into a success.
Before the roll, it raises your odds but can be wasted. Knowing the result is
the stronger timing, so the game keeps it for expensive or class cards (All
According to Plan, Sleight of Hand). The neutral boosters, Skillful and Good
Luck Charm, both work before the roll. You rub the charm before you throw the
dice.

**Root cause:** The engine's reading of an unclear card.

**Resolution:** Agreed: used before the roll, on your own test. This fits
click-to-roll (UI 6): every pre-roll boost, with the odds updating, in one
place before the click.

### 8. Lydia's ability should give a free move anywhere, not only into the unlocked location

**Problem:** The designer answering an open question. The ability reads *"When
you remove the last lock from a location, you can move there without spending
an action."* The engine read "there" literally: a free move only into the
location just unlocked, and only if it was adjacent. Unlocking her own location,
the most common case, did nothing.

**Intent:** Momentum, the master thief's fantasy: the lock clicks and she's
gone. Removing a last lock earns a free move to anywhere she can legally go,
including out of the room she just unlocked. There is no limit: it triggers on
every last lock she removes.

**Root cause:** A literal reading of "move there".

**Resolution:** The design stands. On hold until we've worked out the UI with
the designer. The free move is the only move not paid for with an action, and it
can arrive after her last action. A player used to the turn ending when the
actions run out instead gets a choice with 0 actions left: move, or stay and end
the turn. Our starting idea: offer it right away as one clearly labelled prompt
("Free move: Lydia's ability") with the reachable rooms highlighted and a Stay
button that ends the turn as usual. We'd like the designer's help to find
something clearer.

Also for the designer: is the free move now or never, or can she save it for
later in the turn?

### 9. The cells shouldn't connect to each other, only to the hallway on their right

**Problem:** A design change. The written rules said *"Locations are always
connected on the grid"*, and the engine connected every pair of side-by-side
rooms, so the three cells in Jailbreak's first column connected to each other.
The designer's maps are plain grids and show no connections either way.

**Intent:** Each cell is its own room with one door onto the hallway beside
it. The hallway is the spine of the prison, and Barlo's Cell and the Holding
Cells are side rooms reached through it. More generally, confirmed with the
designer: **the scenario defines the map as a graph**: where each location sits,
and which locations connect. Locations themselves have no rules about
connections.

**Root cause:** Connections were never data: the engine and the client each
worked them out from the grid.

**Resolution:** Each scenario lists its connections. The engine owns them, and
moving, picking locks, enemy sight, hiding and Hunter pathing all use them. The
client draws the map's connection lines from the engine. Jailbreak's list leaves
out the links between the cells.

### 10. Add an Alarm 10 effect: put Varick into play in the Front Office

**Problem:** New content. Jailbreak's Alarm thresholds (10 and 20) had no
effects yet, and Varick entered only when the Front Office was revealed at
Alarm 9 or lower.

**Intent:** Varick always comes. Reveal the Front Office early and you meet him
there; dawdle and at Alarm 10 he arrives anyway, and hunts. The Alarm becomes a
clock.

**Root cause:** Threshold effects were left out of the first playable.

**Resolution:** Scenarios get Alarm threshold effects that fire once, the first
time the Alarm reaches or passes them; Jailbreak's Alarm 10 puts Varick into
play at the Front Office without revealing it. Open questions for the designer:
nothing happens if he's already in play; he doesn't return if defeated; Alarm
20 stays unwritten.

## Next steps

### Choosing the rogues at the start of a game

**Problem:** The designer's next step: add Zara and Falo, and start a game by
choosing whether to play Spider + Lydia or Zara + Falo.

**Intent:** Every rogue is playable, so the team is the players' choice. The
designer confirmed that pairings aren't fixed: a game has one, two, three or
four rogues, any of the four, each at most once, and how many players hold
them is up to the players. Balancing by player count comes later.

**Root cause:** Zara and Falo were already in the engine, but a new game always
started Spider + Lydia: nothing let players choose.

**Resolution:** Done. New game on the title screen opens a team picker: a tile
per rogue with their token, name, title, classes, health, stats and ability,
pressed to add them to the team or take them out, and Start once one or more
are chosen. It opens on the last team started on that device. The room is made
with that team, its maker holding every rogue, and the order they were chosen in
is their seat order. Restarting from the game-over screen or the debug menu
keeps the team. The engine refuses a game with no rogue or a rogue twice, and
the full-game tests play whole games with one to four rogues. Turn order stays
seat order until the designer confirms it (an open question in `rules.md`).

## Tooling


### Bug reports with replays

Esc opens a menu with an option to file a bug report or feedback. The report
saves to a file that the designer sends to the engineer. It holds the
designer's description plus everything needed to replay the game to the exact
moment it was filed.

## Still open

Where the first round of feedback stands, and what's left of it.

**Designer items not done**

- **8. Lydia's free move.** The design stands: a free move anywhere after she
  removes a last lock. The engine still has the old reading (only into the
  unlocked location). Waiting on the designer's help with the UI, and on whether
  she can save the move for later in the turn.
- **UI 1. Choosing who acts first in hotseat.** The rule is confirmed: whole
  turns, and the first rogue to take an action goes first. Not built. Needs rogue
  switching (`[` / `]`, Select + LB/RB, or clicking a rogue's frame), which
  belongs with the party frames.
- **UI 5. Scrap as its own button.** Done, without a button: scrapping is
  dragging a card from hand onto the discard pile, which says what that does
  ("Scrap · +2 gear · 1 action"). A button would conflict with "act on the
  thing itself". The card's menu no longer offers it.
- **Design task: hiding, moving and enemies.** Discussed: stealth works as a
  shield for one threat phase rather than a way past guards; moving ends hiding;
  walking away beats hiding; hiding is all or nothing and goes stale; you can't
  hide in advance; locks trap rogues but not enemies; Awareness only matters when
  hiding; failing to hide costs nothing but the action. Waiting on what the
  designer felt was wrong.

**Done, with loose ends**

- **1. Encumbered:** the Resolution panel and click-to-roll now show the result.
  The engine test for the no-items case was never written.
- **5, 6, 10:** done; each left open questions in `docs/rules.md`.
- **Rooms:** the room's action appears twice (in its text and as an action pill).
- **Questions for the designer** have built up in `docs/rules.md` (Open
  questions), plus: a hand-size limit; whether "any order" actions are worth
  testing (the message about it was sent); the radar chart (they found it
  confusing; stats as icons with pips is the alternative).

**Our own follow-ups**

- **Copies of a card look the same in hand and on the table.** Two Crowbars
  (a deck has two) look identical, but clicking the one in hand plays it (1
  action, 3 gear) and clicking the one in play uses it (1 action, a charge, to
  pick a lock). Seen in a playtest report. Proposed: hovering a card says what
  clicking does ("Click to play: 1 action, 3 gear"), from the engine's option.

- **Hotseat hand-over:** how the last turn ended is easy to miss in hotseat; an
  idea in `ui.md`.

- **A summary for the designer:** how we understood each item, our process, and
  the open questions, written for them as designer and product owner.
- **Party frames:** one component for all the rogues, WoW-style, built for up to
  4 players, showing the online seat. Being mocked in its own session.
- **Smooth map panning:** an idea in `ui.md`.

**Branches and sessions (2026-12-21)**

- `main` holds everything merged so far, including online multiplayer. It's
  ahead of GitHub and not pushed; deploys are manual (`pnpm run deploy`), so a
  push doesn't deploy.
- Uncommitted on `main`: the rogue token beside names on the character sheet and
  party frames, the class-square swatches deleted, and the smooth-panning idea.
- Side sessions, each on its own `claude/*` branch with uncommitted work: the
  Resolution panel (a fixed-size panel, roll bar, actions bottom right, rogue
  tokens), the Room (engraved location art, padlock and shield badges, action
  pills), and party frames (a mock first). Each merges into `main` once
  committed; the Room branch is older and needs the most care.
