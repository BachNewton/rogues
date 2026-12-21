# Rogues Game Documentation

I have vague aspirations of this eventually being something I could distribute through Steam or Itch.io, but that would be a long ways off even if everything does work out. PC playable web app is probably the easiest way for us to iterate on a prototype, but I'm open to other proposals. I already got Rogues to a first playable tabletop prototype, so first milestone is a first playable digital prototype. That means:

- Core rules engine
- Two player decks/characters (two pairs of two should be pretty easy to implement given it's all shared content)
- Jailbreak scenario objective / alarm cards
- Threat deck
- Location map

I've got the files I used to print out all of those, so we should have all the content we need already implemented.  It would probably be easiest to start with one user controlling two characters/decks, but I'd like to get it to also playable by two people at a relatively early stage.

Talking through some basic structural stuff for Rogues: The prototype is a two-player cooperative scenario. Most scenarios would be heists of some sort, but the first scenario is a linear Jailbreak intended to act as a light tutorial. Each player brings a character and a 30-card deck. For the prototype, this is Spider and Lydia. Each character has a set of stats they add to die rolls, an HP count, a special ability, and a pair of classes that determine what cards they can run in their deck.

Player setup:

- Each player shuffles their deck and draws a 5-card hand.
- Each player starts with 5 "gear," the resource spent to play cards.
- Scenario setup:
  - A set of objectives the players are trying to accomplish.
  - A map of rooms, some rooms are fixed by the scenario, others are randomized from a "deck" of options.
  - A set of alarm thresholds at which bad stuff will happen.
  - A deck of threats players will draw from.

Basic rounds structure: 1 - Refresh: Each player draws a card and gains 1 gear, exhausted items refresh. 2 - Player Turns: Each player takes a turn and gets four actions.* 3 - Threat Phase: Enemies move and attack, increase alarm level, each rogue draws a threat card. The core gameplay is that players are trying to pick locks, move through the map, evade or defeat enemies, gather loot, and get to the exit. Most of their cards are ways to do those things more quickly and reliably. Meanwhile the threat deck is a constant source of random problems and the alarm level is a ticking clock they are racing against. After each scenario, players can spend gold/xp from the mission to buy upgrades for their deck and character.

![Wireframe of the game screen](images/rogues-game-documentation/01.png)

*The image is a wireframe of the game screen; this is a transcription of it.* A **Map** panel (top left) holds a 5 × 4 grid of rooms, by row: Cell, Hallway, (empty), Exit / Starting Cell, Hallway, (empty), Front Office / Cell, Hallway, (empty), Hallway / (empty), Guard Room, Hallway, Hallway / (empty), (empty), (empty), Barracks. A green token labelled **P2** is in Starting Cell and a red token labelled **P1** in the Hallway beside it. Below the map, an **Items** panel reads "Items (Tokens for cards in play, no text top level)" and holds one token, "Silent Boots". Below that, a row of controls: **Draw** and **Scrap** buttons, "Actions Remaining: 2/4", and an **End Turn** button. At the bottom, a **Hand of Cards** panel shows one card: "Silent Boots", cost 3, "Item - Clothing", "After you move, exhaust Silent Boots to attempt to hide without spending an action." On the right, a panel reads "Alarm: 4" above a card-sized box, "Current Action or Event Card", and a "Confirm / Roll Button". Below it, a panel reads "Gear: 5" and "Health: 6".

Flow for basic game actions: **Draw** - Hit draw button **Scrap** - Hit scrap button, select card in hand to scrap or cancel to back out **Move** - Select adjacent room, select Move from dropdown (on list but disabled if room is locked) **Lockpick** - Select adjacent room, select Lockpick from dropdown (on list but disabled if room is unlocked), difficulty and current skill value display in current action area, click dice to confirm attempt **Play Item Card** - Drag from hand to item area **Play Event Card** - Drag from hand to action area **Attack** - Select enemy in your current room (items can allow targeting enemies in adjacent rooms), select Attack from dropdown, difficulty and current skill value appears in action area, click dice to confirm attempt. **Activate Item** - Select item in item area, select Activate from dropdown **Hide** - Select current room, select Hide from dropdown (on list but disabled if no enemies are present in this room or adjacent rooms), difficulty and current skill value display in current action area, click dice to confirm attempt
