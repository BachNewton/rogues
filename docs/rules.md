# Rogues — Rules Reference

The rules the digital prototype implements. Card text lives in
[content.md](content.md); this file covers the system the cards plug into.

Source material is in `material/`. Where sources disagree, this precedence holds:

- Round structure: *Rogues Game Documentation* is the source of truth.
- Character stats: *Rogues PCs Print* wins over the *Rogues PCs* spreadsheet.
- Card text: the newer print file wins (*Prototype Locations Print* > *Prototype
  Print Test* > *Prototype Print*).

## Overview

Two-player cooperative. Each player controls one rogue with a 30-card deck. The
first scenario, **Jailbreak**, is a linear escape that doubles as a tutorial.

## Rogues

Each rogue has:

- Four stats added to skill tests: **Might**, **Dexterity**, **Agility**, **Will**.
- **Health**.
- A special ability.
- Two **classes**. A deck is 10 cards of each of the rogue's two classes plus 10
  neutral cards. Cards are colour-coded by class: Mastermind blue, Brute red,
  Burglar green, Grifter gold, neutral grey.

## Setup

- Each player shuffles their deck and draws 5 cards.
- Each player starts with 5 **gear**, the resource spent to play cards (a card's
  cost is the number in its top-right corner).
- The scenario provides objectives, a map, alarm thresholds and an encounter deck.

## Round structure

1. **Refresh** — each player draws a card, gains 1 gear, and readies exhausted items.
   This happens in the first round too.
2. **Player turns** — each player takes a turn of four actions.
3. **Threat phase** — enemies move and attack, the Alarm rises by 1, and each rogue
   still in the scenario (not dead or escaped) draws an encounter card.

Anything that scales with the number of rogues ("+2 health per player", locks
written "2P") uses the number of rogues the scenario started with, not the number
still in it.

## Actions

Each costs one of the turn's four actions.

| Action | Effect |
|---|---|
| **Move** | Move to an adjacent location. You can't move into or out of a location that has locks on it. |
| **Pick lock** | Dexterity test against the Defense of your location or an adjacent one. Success removes a lock. |
| **Attack** | Might test against the Defense of an enemy at your location. Success deals 1 damage. |
| **Hide** | Agility test against the highest Awareness among enemies at your location and connected locations. Only available when such an enemy exists. Success makes you hidden. |
| **Play an Action event** | Play an event card marked **Action**. |
| **Play an item** | Put an item card into play. |
| **Activate an item** | Use an item ability that says "as an action". |
| **Draw** | Draw a card. |
| **Scrap** | Discard a card from hand to gain 2 gear. |

Location cards can also grant actions ("As an action, …").

## Card timing

- **Action** events are played as one of your four actions.
- **Fast** events cost no action. Each says when it can be played ("Play when you
  attempt to pick a lock", "Play at the start of the round", …).
- **Items** stay in play. A number in an item's bottom-right corner is its
  **uses** (also called charges); spending the last one uses it up. An item that
  **exhausts** can't be used again until the next Refresh.

## Skill tests

- Roll 2d6 and add the relevant stat and any bonuses. The test succeeds if the total
  meets or exceeds the target value.
- Double 1s is an automatic failure; double 6s is an automatic success.
- Some effects care about the margin ("if you fail by 3 or more").

## Hiding

A hidden rogue is ignored by enemies. You stop being hidden at the start of the
next round, or after you move or attack. Some cards hide you from a single enemy.

## Enemies

Enemy cards show **Defense** (attack target), **Awareness** (hide target),
**damage** (diamond) and **health** (shield).

- An enemy drawn from the encounter deck spawns at the drawing rogue's location.
- Enemies see rogues at their own location and adjacent locations. By default they
  move from an adjacent location into a visible rogue's location, but no further.
- Enemies move one location at a time, orthogonally, and ignore locks.
- In the threat phase, enemies attack every non-hidden rogue at their location.
- No engagement and no attacks of opportunity.
- An enemy is defeated when it has taken damage equal to its health.

Keywords:

- **Hunter** — pursues rogues regardless of distance, moving one location each
  threat phase toward the nearest rogue that isn't hidden. If several rogues are
  equally near, it picks one at random; if several shortest paths lead there, it
  picks one of them at random.
- **Retaliate** — when an attack against it fails, it attacks the attacker back,
  unless the attacker is hidden.
- **Unique** — a marker with no rules of its own; some effects don't work on unique
  targets.

## Locations

- The map is a grid; locations are connected orthogonally to their neighbours.
- A location's **Defense** (bottom-right scroll) is the target for picking its locks.
- Lock counts written **NP** mean N locks per player.
- Locks stop rogues, not enemies.
- Some locations start **unrevealed** (face down). An unrevealed location turns
  face up when a rogue enters it, and its **On Reveal** text then resolves.
- A revealed location keeps the Defense of its face-down side unless its face-up
  side prints its own.
- **Passages** are drawn at random from the scenario's passage cards and placed
  face down in the grid's Hallway cells. A face-down passage has Defense 8 and no
  locks.

## Damage, fatigue and the end of the game

- When your deck runs out you don't reshuffle. Each attempt to draw from an empty
  deck deals 1 damage to you.
- A rogue at 0 health dies.
- In Jailbreak the game ends when every rogue has either died or escaped.

## Alarm

The Alarm starts at 0 and rises by 1 each threat phase, plus whatever cards add.
Scenarios set thresholds that trigger events.

## Out of scope for the first playable

- Alarm threshold events (Jailbreak's Codex A at 10 and Codex B at 20).
- Campaign progression: spending XP and gold on upgrades between scenarios.


## Open questions

How the engine currently reads rules the cards leave open. Each needs the
designer's confirmation.

**Timing**

- **Turn order** is fixed seat order: Spider, then Lydia.
- **Masterstroke** is played at the start of the round, before the Refresh draws.
- **Quick** ("Fast. Move to an adjacent location") can be played any time during
  your own turn.
- **Stolen Uniform** and **Barlo** can be used any time during your own turn.
- **Skillful, Finesse and Brute Force** are played before the roll, on your own
  test. **Good Luck Charm** is used after the roll, on your own test.
- **Reaction windows:** both rogues may respond, in any order, and the window
  stays open until both have passed since the last card was played.

**Cards**

- **Hand Crossbow:** when hidden, Dexterity is added on top of Might.
- **Spycraft** removes its two locks from your location or an adjacent one.
- **Sprained Ankle:** after you move, your turn ends. That includes free uses
  like Stolen Uniform.
- **Empty Hall** blocks only the Hide action. Silent Boots and Stolen Uniform can
  still hide you there.

**Enemies**

- In the threat phase, **all enemies move first, then all attack**.
- **Imperial Official** raises the Alarm once for each rogue it attacks.
- A rogue hidden from one enemy (Spycraft, They Went That Way) counts as
  **hidden** for Varick's pin and the Sonoscope when that enemy is the only one there.

**Locations and the encounter deck**

- When the **encounter deck** runs out, its discard pile is shuffled into a new deck.
- **Holding Cells**' once-per-game limit counts attempts, not successes.
- **Barlo's Cell** can be attempted until it succeeds. During Jailbreak, Barlo
  just follows the rogue; his card's ability is only a reward for later.
- **Front Office:** the Alarm 9-or-lower condition also applies to moving Varick
  there if he's already in play.
- **Barracks:** "no guards here" means no Imperial Guards.
- **Lydia's ability** only applies when the unlocked location is adjacent and she
  could legally move there.
