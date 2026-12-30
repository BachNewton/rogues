# Scenario 2: The Warrens

The designer's spreadsheet, [the-warrens.xlsx](the-warrens.xlsx), as text, and the drawing of the map. Typos are as written.

## Map

![The map, drawn by hand](images/the-warrens-map.webp)

## Objectives

Hunt down and kill the traitor who landed you in prison!

|  |  |  |
|---|---|---|
| Main objective: | Kill Harlowe | 5 XP |
| Secondary objective: | Defeat or subvert Harlowe's lieutenants. | 2 XP each |
|  | Kill no other Humans. | 2 XP |

## Locations

| Name | Type | Defense | Locks | Effect | Count |  |
|---|---|---|---|---|---|---|
| Tight Squeeze | Alley | 7 | 0 | It takes an additional action to move out of this location. | 2 |  |
| Shortcut | Alley | 7 | 0 | Moving out of this space doesn't cost an action. | 2 |  |
| Quiet Alley | Alley | 7 | 0 | You don't draw a card during the Refresh phase here. | 2 |  |
| Beggar's Row | Alley | 7 | 0 | Action: Spend 3 gear to reveal a hideout of your choice. Once per game. | 4 |  |
| Busy Sidestreet | Alley | 7 | 0 | Events cost 1 less to play here. | 4 |  |
| Nondescript Alley | Alley | 7 | 0 | - | 6 | No effect, blank location. |
| Bar | Storefront | 9 | 1R | Action: Test 10 Might or Mind. If you succeed, reveal a hideout of your choice. One success per game. | 2 |  |
| Fence | Storefront | 9 | 1R | When you Scrap cards at this location you get +1 gear. | 2 |  |
| Gambling Den | Storefront | 9 | 1R | Action and 2 Gear:  Test 10. If you succeed, gain 6 gear and +1 XP. One success per game. | 2 | No stat added to the test, just a die roll. Can still benefit from other bonuses. |
| Inn | Storefront | 9 | 1R | Action: Shuffle 5 cards from your discard into your deck. Once per rogue per game. | 2 |  |
| Market | Storefront | 9 | 1R | Items cost 1 less to play here. | 2 |  |
| Smugglers Den | Hideout | 11 | 1R | If you defeat or subvert the boss at this location, +1 XP. | 1 |  |
| Surgeon | Hideout | 11 | 1R | Action: Heal 2 HP or discard an Injury. Once per rogue per game. | 1 |  |
| Pact Altar | Hideout | 11 | 1R | Enemies here have +2 Defense and Awareness. Spells cost 2 less. | 1 |  |
| Safehouse | Hideout | 11 | 1R | Action: Escape from the mission. | 1 |  |
| Gang Barracks | Hideout | 11 | 1R | On Reveal: Two Street Toughs appear here. | 1 |  |
| Exit | Exit | 10 | 0 | Move here to escape from the mission. | 6 |  |

## Threat Deck

| Name | Type | Subtype | Effect | Count | Set | Notes |
|---|---|---|---|---|---|---|
| Cutpurse | Danger | Attack | Test 10 Dexterity or Mind. If you fail, lose all your gear. | 2 | Undercity |  |
| Urchin | Enemy | Human Criminal | Defense 6, Awareness 9, HP 1, Damage 0. Rogues at this location get -1 to all rolls. | 3 | Undercity |  |
| Street Tough | Enemy | Human Criminal | Defense 10, Awareness 8, HP 3, Damage 2, Action: Spend 3 gear to discard. | 2 | Undercity |  |
| Knife Wound | Danger | Injury | At the end of each turn, test 10 Might. If you succeed, discard Knife Wound. If you fail, take 1 damage. | 2 | Scum and Villainy |  |
| Hit Man | Enemy | Human Criminal | Defense 10, Awareness 8, HP 4, Damage 3, Hunter. When Hit Man attacks, discard him. | 2 | Scum and Villainy | Can still hit multiple Rogues during attack step, but immediately discarded on attack of opportunity. Works even if the damage is canceled by Dodge or similar. |
| Loaded Dice | Danger | Trick | During your next turn, whenever you roll, use the lower die twice instead of adding the dice together. | 2 | Scum and Villainy |  |
| Thrown Brick | Danger | Attack | Test 7 Agility. If you fail, take 2 damage. | 2 | Scum and Villainy |  |
| Razor Wire | Danger | Trap | Attach to your location. When a Rogue leaves this location, they take 1 damage. <br>Action: Test 10 Dexterity. If you succeed remove Razor Wire. | 2 | Safehouse |  |
| Bar the Exits | Danger | Security | Put three locks on the nearest Exit. | 4 | Safehouse |  |
| Best Served Cold | Danger | Stress | When you move twice during your turn, discard the top card of your deck. | 2 | Vengeance | Only triggers on second move, not subsequent moves. |
| Dig Two Graves | Danger | Stress | If you deal damage to an enemy, discard this and take 2 damage.<br>At the end of your turn, test 10 Mind and discard this if you succeed. | 2 | Vengeance |  |
| Turned Around | Danger | Stress | Move to a random revealed Alley 2 locations away. | 2 | The Warrens | Only locations with the type Alley, only revealed meaning a rogue has been there, if none are 2 away will move to an ally 1 away, if neither no move. |
|  |  |  |  | =sum(E2:E18) |  |  |

## Bosses2

| Name | Type | Subtype | Defense | Awareness | HP | Damage | Effect | Notes |
|---|---|---|---|---|---|---|---|---|
| Harlowe, the Traitor | Unique Enemy | Human Criminal | 9 | 9 | 4R | 2 | Retaliate. +2 Defense and +2 Awareness while in a Hideout. |  |
| Kella, the Brute | Unique Enemy | Human Criminal | 10 | 8 | 5R | 3 | Action: Subvert Kella. Use only if she has 1R health or less remaining. | Subverting removes from play and counts towards victory, but is not a kill/defeat. |
| Seva, the Cutpurse | Unique Enemy | Human Criminal | 12 | 10 | 2R | 1 | Action and 4 Gear: Do this 1R times to Subvert. |  |
| Mavic, the Pactmage | Unique Enemy | Human Criminal | 10 | 14 | 3R | 1 | Action and take 1 Damage: Do this 1R times to Subvert. |  |
| Laris, the Face | Unique Enemy | Human Criminal | 8 | 10 | 3R | 2 | Action: Test Mind 9 while hidden from Laris. 1R Successes to Subvert. |  |
