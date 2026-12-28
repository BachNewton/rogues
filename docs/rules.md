# Rogues — Rules Reference

The rules the digital prototype implements. Card text lives in
[content.md](content.md); this file covers the system the cards plug into.

Source material is in `design/material/`. Where sources disagree, this precedence
holds:

- Round structure:
  [*Rogues Game Documentation*](../design/material/rules/rogues-game-documentation.md)
  is the source of truth.
- Character stats: [*Rogues PCs Print*](../design/material/rogues/rogues-pcs-print.md)
  wins over the [*Rogues PCs*](../design/material/rogues/rogues-pcs.md) spreadsheet.
- Card text: the newer print file wins
  ([*Prototype Locations Print*](../design/material/cards/prototype-locations-print.md) >
  [*Prototype Print Test*](../design/material/cards/prototype-print-test.md) >
  [*Prototype Print*](../design/material/cards/prototype-print.md)).

## Overview

Cooperative. A game has one to four rogues, any of the six, each at most once,
and each with a 30-card deck. Players hold the rogues in any split: one player
can play them all, or several players can share them. The first scenario,
**Jailbreak**, is a linear escape that doubles as a tutorial.

## Rogues

Each rogue has:

- Four stats added to skill tests: **Might**, **Dexterity**, **Agility**, **Will**.
- **Health**.
- A special ability.
- Two **classes**. A deck is 10 cards of each of the rogue's two classes plus 10
  neutral cards. Cards are colour-coded by class: Mastermind blue, Brute red,
  Burglar green, Grifter gold, Mage violet, neutral grey.

## Setup

- The players choose the rogues: one to four of them, each at most once. The
  order they're chosen in is their seat order.
- Each rogue's deck is shuffled, and they draw 5 cards.
- **Opening hands:** before the first turn, each rogue may replace any number
  of the cards in their hand, once. They choose the cards, draw that many from
  their deck, and only then shuffle the cards they gave up into it, so a card
  given up can't be its own replacement. A rogue whose hand suits them keeps
  it. Every rogue's hand is settled at the same time, in any order.
- **Hands are hidden:** a rogue's hand is seen only by the players who hold that
  rogue. Cards in play are face up for everyone.
- **There is no limit** to how many cards a hand can hold.
- **Decks and discard piles:** a player may look through the cards left in their
  own deck at any time, but not at the order they will be drawn in. Nobody may
  look through another rogue's deck or the encounter deck. Every discard pile, the
  encounter discard pile included, is open to everyone.
- Each rogue starts with 5 **gear**, the resource spent to play cards (a card's
  cost is the number in its top-right corner).
- The scenario provides objectives, a map, alarm thresholds and an encounter deck.

## Objectives

Each objective is worth XP. A scenario's objectives are public from its start:
every player can read all of them, and what each is worth, at any time. During the scenario it is **open** while it can
still be achieved, **done** once it is secured, and **lost** once it can't be
achieved any more. When the last rogue dies or escapes, each one still open is
settled one way or the other. In Jailbreak:

| Objective | Done | Lost |
|---|---|---|
| **Escape**, at least one rogue | when a rogue escapes | when the last rogue dies and none escaped |
| **Escape**, all rogues | when the last rogue escapes, none having died | when a rogue dies |
| **Rescue Barlo** | when the rogue he is with escapes | when that rogue dies, or the scenario ends without him |
| **Value of Life** | when the scenario ends with no human enemy killed | when a human enemy is killed |
| **Value of Justice** | when Varick is defeated | when the scenario ends and he wasn't |

- **Human** enemies are those with the Human trait: Imperial Guards, Imperial
  Officials and Varick. So defeating Varick achieves Value of Justice and loses
  Value of Life, unless he is spared: an enemy spared with Chokehold is defeated
  but not killed.
- XP a location gives (the Barracks) is secured when it is gained, and counts
  beside the objectives.
- Objectives count even when no rogue escapes: if every rogue dies, Value of Life
  and Value of Justice still give their XP, and so does what the Barracks gave.
- Barlo is lost with the rogue he is with: when that rogue dies, nobody else can
  take him along. ([Issue #18](https://github.com/BachNewton/rogues/issues/18))

## Round structure

1. **Refresh** — each rogue draws a card, gains 1 gear, and readies exhausted items.
   Round 1 has no Refresh: it begins with the opening hands (see Setup), and
   nobody draws or gains gear before the first turn.
2. **Player turns** — each rogue takes one turn of up to four actions, in the
   order the players choose by holding (see [Holding a turn](#holding-a-turn)),
   and ends it when they choose. Running out of actions doesn't end it: the turn waits for
   its rogue to end it, and what costs no action can still be done.
3. **End of the player phase** — once every rogue has taken their turn, effects
   that say "at the end of the player phase" resolve, such as Grasping Shadows
   attached to a location.
4. **Threat phase** — all enemies move, then all enemies attack, the Alarm rises
   by 1, and each rogue still in the scenario (not dead or escaped) draws an
   encounter card.

Anything that scales with the number of rogues ("+2 health per player", locks
written "2P") uses the number of rogues the scenario started with, not the number
still in it.

### Holding a turn

The turn is offered to one rogue at a time, starting each round with the first
in seat order. That rogue either takes it or **holds** it:

- **Holding passes the turn on** to the next rogue in seat order, wrapping
  round, who hasn't taken their turn this round. They may hold it too, and so it
  goes round until someone takes it.
- **Doing anything takes the turn**: an action, a play or an ability that costs
  no action (Quick, Silent Boots, Barlo), or ending the turn. From then on it
  can't be held, and the rogue finishes it before anyone else acts.
- **When a turn ends**, the next rogue after that one who hasn't taken theirs is
  offered the turn, rogues who held included. They may hold again: there is no
  limit.
- **The last rogue left to act can't hold**, having nobody to pass to.
- **A dead or escaped rogue is skipped.**
- **A held turn hasn't happened**: what comes at the end of a turn (Sprained
  Ankle's test, the Cell Block Gate's discard) waits for the turn the rogue takes.

With seats A, B and C, and the players wanting the order C, B, A: A holds, B
holds, C takes their turn; A holds again, B takes their turn; then A takes
theirs.

## Actions

Each costs one of the turn's four actions, unless something says otherwise
(Sprained Ankle makes Move cost 2, and Lydia's ability makes one free). You can't
take an action you don't have enough actions left to pay for.

| Action | Effect |
|---|---|
| **Move** | Move to an adjacent location. You can't move into or out of a location that has locks on it, or out of one something keeps you in. Enemies where you are attack you first, unless you are hidden (see [Leaving a location](#leaving-a-location)). |
| **Pick lock** | Dexterity test against the Defense of your location or an adjacent one. Success removes a lock. |
| **Attack** | Might test against the Defense of an enemy at your location. Success deals 1 damage. |
| **Sneak** | Agility test against the highest Awareness among enemies at your location and connected locations. Only available when such an enemy exists. Success makes you **Hidden**. |
| **Play an Action event** | Play an event card marked **Action**. |
| **Play an item** | Put an item card into play. |
| **Activate an item** | Use an item ability that says "as an action". |
| **Draw** | Draw a card. |
| **Scrap** | Discard a card from hand to gain 2 gear. |

Location cards can also grant actions ("As an action, …").

**Whisper has one more action each turn, for an event.** It pays only for
playing an Action event, and it is spent before the other four, so an event
costs one of the four only once it is gone. An event that costs no action
(**Fast**) doesn't touch it. A turn that is held hasn't used it.

A card that picks or removes locks, without saying where, reaches the same
locations as picking a lock: yours or an adjacent one.

- **Knock** picks two locks from one location, or the last one where there is
  only one. It is a lock picked without a test for it, so what is played on a
  test to pick a lock (Finesse) has no part in it, and Varick's pin stops it.
- **Lydia's ability** needs her to remove the lock herself, on her own turn, by
  any means: a pick, or a card such as Smash in the Door.
- **Sprained Ankle** raises the cost of the Move action only. Moves that use no
  action stay free (Quick, and the one Lydia's ability gives), and count as
  having moved for its test.
- **Lydia's free move** can go anywhere she could move, at any time later in that
  turn, even with no actions left. Her next move uses it up, even one that costs
  nothing already (Quick), and she has at most one waiting.

## Card timing

- **Action** events are played as one of your four actions.
- **Fast** events cost no action. Each says when it can be played ("Play when you
  attempt to pick a lock", "Play when a Rogue draws an encounter card", …).
- **Quick**, which doesn't say, and **Barlo** can be used any time during your own
  turn. **Silent Boots** can once you have moved in it, by any move, one that cost
  no action (Quick) included.
- **Responding:** when something can be responded to (a roll made, damage coming,
  an encounter card drawn), every rogue may respond, in any order. It stays open
  until each has passed since the last card was played, or until a card settles
  it: once Dodge prevents the damage or Not Today cancels the encounter card,
  nobody is asked again about it.
- **Ranged** attacks can be made against enemies at connected locations as well as
  your own.
- **Items** stay in play. A number in an item's bottom-right corner is its
  **uses** (also called charges); spending the last one uses it up. An item that
  **exhausts** can't be used again until the next Refresh.
- **Skillful, Finesse, Brute Force and Good Luck Charm** are used before the roll,
  on your own test.
- **Masterstroke** helps from when it's played until the next Refresh: the rest of
  that rogue's turn, the turns after it, and the threat phase's tests (encounter
  cards).

## Skill tests

- Roll 2d6 and add the relevant stat and any bonuses. The test succeeds if the total
  meets or exceeds the target value.
- The testing rogue rolls when they're ready: before the roll they may add any
  boosts they have (Skillful, Finesse, Brute Force, Good Luck Charm, Falo's
  ability), one after another, then roll. The moment before the roll is theirs:
  once they roll, nobody can respond to that test before the roll any more.
- **Falo's ability** applies to his own skill tests only, once per test.
- **Rolling is the commitment**, for a test the rogue chose: until the roll they
  may back out of it (see [Backing out](#backing-out)).
- Double 1s is an automatic failure; double 6s is an automatic success.
- **All According to Plan** goes by the total alone: "fails by 2 or less" is a total
  within 2 of the target, or one that reaches it and failed on double 1s. It can be
  played on double 1s, though they still fail whatever it adds.
- Some effects care about the margin ("if you fail by 3 or more").

### Spells

Some events are **Spells**: they do something for certain, and then test to see
what it costs. "Test 9 Might or take 1 damage" means that a success costs
nothing and a failure costs 1 damage. Either way, the spell has worked.

- **The card is played, and its roll waits**, like any other: nothing has
  happened yet, boosts can be added, and the rogue may back out.
- **When the rogue rolls, the spell does what it does first**, and then the dice
  decide only whether they pay.
- **Blood Lance** isn't an attack: nothing strikes back, nothing that improves
  an attack improves it, and it doesn't reveal a hidden rogue. An enemy it
  defeats was killed by the rogue who cast it. What it costs isn't damage from an
  enemy or a danger, so Dodge can't prevent it.
- **Invisibility** makes the rogue Hidden, and can't be played where nobody can
  be. Cards it discards from the deck go to the discard pile unplayed; with fewer
  than five left, those go, and nobody takes damage for the rest.
- **Transmutation** gives its gear at once, with no roll, so playing it is final.
  Its test comes at the end of that turn, after what injuries do then, even if
  the gear is spent by that time: a rogue who fails with fewer than 5 gear loses
  what is left. Each one played has a test of its own. A rogue who has died or
  escaped has none to make.
- **Arcane Focus** adds to a Spell's test and no other, Transmutation's included.
  It exhausts, so each one helps one test a round.

## Backing out

A rogue commits to an action when they do something that can't be taken back:
put a card into play, move, draw, or anything that brings out something random or
hidden (a die rolled, a card drawn, a deck shuffled, a location revealed, an
encounter). Those are final at once. Until then, an action that asks something
first is still being built up to, and the rogue may back out of it.

- **What it covers:** on their own turn, whatever follows the rogue's own choice:
  which room ("Pick a lock where?"), which enemy, which stat (Barlo's Cell), whom
  (First Aid), which cards of a pile (Cool Head), gear or an item (Holding
  Cells), and the test waiting for its roll. It covers the basic actions (Attack,
  Pick a lock, Sneak), an item's ability, an Action card and a location's action
  alike, with a roll or without.
- **Backing out goes all the way back**, from any of its questions: to the moment
  before the rogue chose the action, with everything it cost given back.
- **What it costs is held, not spent**, until the rogue can no longer back out:
  the action, the gear, an item's use or exhaust, the card played for it, and any
  boosts added. A card that is held isn't in the discard pile yet.
- **What it doesn't cover:** a test or a choice the rogue didn't bring on
  themselves (an encounter card, Trapped Hallway on entering, Sprained Ankle at
  the end of the turn), one that follows something revealed (a chance to Dodge,
  once an attack has failed), and anything outside their turn. Once another rogue
  has answered something since, it is final too: nobody takes back what someone
  else has done.

## Sneaking and being Hidden

**Sneak** is the action: the roll to become hidden. **Hidden** is the state a
success leaves you in. A card that says "Sneak" makes that same roll, against
the same Awareness; one that says you become Hidden (They Went That Way) asks for
no such roll, and hides you exactly as a successful Sneak does.

- A hidden rogue is ignored by enemies.
- You stop being hidden at the start of the next round, or after you attack. An
  attack that does not reveal you when it succeeds (Hand Crossbow) still does
  when it fails.
- Moving keeps you hidden, into a location with enemies in it too, for as many
  moves as you make.
- Where you can't be hidden (Empty Hall), nothing hides you: you can't Sneak, by
  the action or by a card, and coming in hidden ends it. They Went That Way can't
  pick a Unique enemy from there, since the success it tests for can't happen.
- **Unseen** is wider: you are Unseen when you are hidden, or when no enemy is at
  your location or a connected one. A card that works "only when Unseen" can't be
  played or used otherwise.
- **Zara's ability** applies to every attack she makes while hidden: the Attack
  action, weapons and attack cards.

## Leaving a location

**Opportunity attacks:** when a rogue who isn't hidden moves out of a location,
each enemy there attacks them, once.

- **The attacks come first, then the move.** Each is resolved in the location the
  rogue is leaving. A rogue they kill never moved: they haven't escaped, and an
  unrevealed location they were moving to stays face down.
- They are the enemy's ordinary attacks, for its ordinary damage: Dodge can
  prevent one, and an Imperial Official's raises the Alarm. A Shadow Servitor makes
  them even while it isn't moving yet.
- **Every move out of a location draws them**, whatever gives it and wherever it
  goes: the Move action, the move Lydia's ability gives, and the move to Escape.
  Only one that says otherwise (Quick) doesn't.
- An enemy that has attacked this way still attacks in the threat phase, and
  attacks again each time a rogue moves out of its location.

Locks keep rogues in and out, not enemies. Three things keep a piece where it
is even with every lock gone:

- **Varick's pin:** a rogue at his location who isn't hidden can't move away, or
  pick locks. Other ways of removing locks still work there: Smash in the Door can
  remove them, from his location itself too.
- **Lure:** the rogue who played it, and every enemy at the location, one that
  arrives later in the round included, can't leave it until the round ends, so the
  enemies are still there to attack in that round's threat phase. Other rogues
  there can leave. It can move any enemy, Unique ones included, and locks don't
  stop it; but not a Shadow Servitor that isn't moving yet (Alarm below 5), nor an
  enemy another Lure keeps in its location. Moving an enemy is optional: Lure
  can be played with none next door.
- **Grav, while hidden:** no enemy that isn't Unique can leave the location Grav
  is in, or enter it. Rogues come and go as they like. It goes with Grav from
  location to location, and ends when Grav stops being hidden.

An enemy that Grav keeps out stays where it is, unless it is a Hunter with
another way that is as short. An enemy that an encounter card brings appears
beside the rogue who drew it, Grav's location included: it was never outside.
Enemies already with Grav still attack any other rogue there who isn't hidden.

A piece that can't leave isn't moved by anything: not by its own Move, not by a
card (Quick), and not by the threat phase. It can still be defeated or discarded.

## Enemies

Enemy cards show **Defense** (attack target), **Awareness** (Sneak target),
**damage** (diamond) and **health** (shield).

- An enemy drawn from the encounter deck spawns at the drawing rogue's location.
- Enemies see rogues at their own location and adjacent locations. By default they
  move from an adjacent location into a visible rogue's location, but no further.
  With visible rogues in several adjacent locations, an enemy picks one of those
  locations at random (see Ties, below).
- Enemies move one location at a time, to a connected location, and ignore locks.
- In the threat phase, enemies attack every non-hidden rogue at their location,
  one they have just moved into included.
- **Ties.** Where an enemy would pick at random (between locations, between rogues
  equally near, between paths equally short), the pick is made before the players
  act: at the start of each round, and when an enemy comes into play. The players
  see it. It only settles ties: where the enemy goes always follows from the board
  as it stands. An enemy that favours Lydia goes to Spider while Spider is nearer,
  or while Lydia is hidden, and back to Lydia once they are equally near again.
- Enemies also attack a rogue who moves out of their location (see
  [Leaving a location](#leaving-a-location)).
- **Imperial Official** raises the Alarm once each time it attacks a rogue.
- An enemy doesn't keep a rogue from moving or acting, unless its card says so
  (Varick).
- An enemy is defeated when it has taken damage equal to its health.
- A scenario can **set enemies aside**: they start out of play, outside the
  encounter deck, until one of the scenario's locations or Alarm thresholds brings
  them in. When a set-aside enemy leaves play, defeated or discarded, it is removed
  from the game. It never goes to the encounter discard pile, so it can't return
  through the encounter deck.
- When the encounter deck runs out, its discard pile is shuffled into a new deck.

Keywords:

- **Hunter** — pursues rogues regardless of distance, moving one location each
  threat phase toward the nearest rogue that isn't hidden. If several rogues are
  equally near, it picks one at random; if several shortest paths lead there, it
  picks one of them at random (see Ties, above).
- **Retaliate** — when an attack against it fails, it attacks the attacker back,
  unless the attacker is hidden.
- **Unique** — a marker with no rules of its own; some effects don't work on unique
  targets.

## Locations

- Each scenario defines its map: where each location sits on a grid, and which
  locations connect. Locations themselves have no rules about connections.
  **Adjacent** means connected: locations that sit side by side on the grid but
  don't connect are not adjacent.
- A location's **Defense** (bottom-right scroll) is the target for picking its locks.
- Lock counts written **NP** mean N locks per rogue.
- Locks stop rogues, not enemies.
- Some locations start **unrevealed** (face down). An unrevealed location turns
  face up when a rogue enters it, and its **On Reveal** text then resolves.
- A revealed location keeps the Defense of its face-down side unless its face-up
  side prints its own.
- **Passages** are drawn at random from the scenario's passage cards and placed
  face down in the grid's Hallway cells. A face-down passage has Defense 8 and no
  locks.

In Jailbreak:

- **Cell Block Gate:** the discard is the last thing a turn that ends there does,
  after what injuries and cards played that turn do then. It isn't a draw: with an
  empty deck nothing is discarded, and nobody takes damage.
- **Holding Cells:** each rogue can do this once per game, and takes the gear or
  the item, not both. The deck is shuffled after an item is taken from it.
- **Barlo's Cell** can be attempted until it succeeds. From then on Barlo's card is
  in play for the rogue who convinced him, ready and at no cost, and for the rest of
  the scenario they can use its ability as it is printed, its 1 gear included.
- **Front Office:** its 2P locks are on its face-down side, and its Defense is 8 on
  both. Once it is revealed every Imperial Guard has Hunter, those that come into
  play later included, wherever they come from. Varick has appeared once he has been
  put into play, so one who is elsewhere stays there and one who was defeated
  doesn't come back.
- **Barracks:** "no guards here" means no Imperial Guards.
- **Guards that locations bring in:** Jailbreak sets aside two Imperial Guards for
  the Barracks and one for each Patrol Route, so a reveal always brings them,
  whatever other guards are in play, and never touches the encounter deck.

## Damage, fatigue and the end of the game

- When your deck runs out you don't reshuffle. Each attempt to draw from an empty
  deck deals 1 damage to you.
- A rogue at 0 health dies.
- In Jailbreak the game ends when every rogue has either died or escaped.

## Alarm

The Alarm starts at 0 and rises by 1 each threat phase, plus whatever cards add.
Scenarios set thresholds, each with an event. A threshold's event happens once,
the first time the Alarm reaches or passes it, even when one rise jumps over it.
The players know at which levels something will happen, but not what until it does.

Jailbreak's **Alarm 10** puts Varick into play in the Front Office, even while it's
still face down, and doesn't reveal it: only a rogue entering reveals a location.
It does nothing if he is already in play, wherever he is, or has been defeated.

Jailbreak's **Alarm 20** kills every rogue still in the scenario, wherever they
are and whatever their health. It is a death, not damage, so nothing that
prevents damage stops it. Rogues who have escaped are safe. With nobody left, the
game ends at once, and the objectives settle as for any death.

## Out of scope for the first playable

- Campaign progression: spending XP and gold on upgrades between scenarios.
