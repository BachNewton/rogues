# Rogues — UI

How the client in `apps/web` looks and is played. It renders whatever the engine
is asking (see the engine design in [tech-stack.md](tech-stack.md)); it never
decides a rule itself.

## Principles

- **The map is the screen.** The grid fills the whole window and can be panned
  and zoomed, with a line between each pair of connected rooms. Everything else is
  a HUD layer on top of it.
- **Show only what matters now.** The HUD carries the active rogue, the Alarm, the
  hand and whatever the engine is asking. Anything else (other rogues' hands,
  card rules text, discard piles, the log) is one press away, not on screen.
  What the engine handles and the player never needs for a decision isn't shown at
  all: setup text such as "Rogues start here", or a line saying there's nothing to
  do (no options already says it). The full card text stays in the card's
  inspect view, for reference.
- **Weight follows attention.** What is happening now is the loudest thing on
  screen, what you can do next comes second, status (health, gear, Alarm, actions)
  is a glance, and reference is on demand. Nothing gets equal weight just because
  it has a box.
- **One control per action.** Two ways to do the same thing on one screen is
  confusing, so each action has one control: a dialog has its Close button and
  no Back or Done beside it, and a list has no Close item when its header has
  one.
- **Show things where they happen.** A guard moving is shown on the map, damage
  lands on the rogue, a played card leaves the hand. The Resolution panel explains
  the one event in focus; it doesn't replace the map.
- **Space is earned.** A panel appears when there is something to show, and goes
  when there isn't. When nothing is resolving, the map has the room.
- **Nothing is missed for good.** A player watching can follow everything from
  the screen itself changing: no running text tells the game. Anyone who misses
  something, or wants the detail, finds it in the log, one press away.
- **Never move things out from under the player.** Anything a player may be
  reading or about to click keeps its place when something else appears or goes.
  Controls that are unavailable are shown disabled, not removed, and each part of
  the HUD has a fixed place and size that its contents don't change.
- **Act on the thing itself.** Cards are played by clicking or dragging the card,
  rooms by clicking the room, enemies by clicking the enemy. Buttons are only for
  decisions with no object: Roll, Pass, End turn, the menu.
- **The default action is on the right.** Where actions sit side by side, the
  one Enter picks is rightmost.
- **Every input is first-class.** Keyboard and mouse, touch and gamepad each get
  a complete way to play, not a translation of another one.
- **Retro by feel, never by ASCII.** The game should feel like 1980s computer
  dungeon games through its palette, type, sound, framing and motion, never through
  text-character art.
- **Icons and colour before text.** Where an icon or colour says the same thing as
  a line of text, use the icon: text on screen is read as noise. Colour never
  carries meaning alone (it reinforces an icon or shape), and every icon's name is
  one step away, in a tooltip, on focus and to screen readers.
  - **Say it once.** What the UI already shows visually isn't said again in
    text. A room shows its locks, Defense and whether it's explored, so its menu
    doesn't list them; a card's state is in how it sits, so it carries no label.
    Words are for what the picture can't carry, and for the step-away
    explanation on hover, focus and screen readers.
  - **Text in the HUD is never truncated.** Cut-off text is useless, so no HUD
    text ends in an ellipsis or runs under something else. It fits in full
    (wrapping between words, or breaking a long word with a hyphen), or it's
    replaced by an icon with the full words one step away.
- **Animation communicates.** It's never required to understand something, and
  never there only for style. It reinforces and adds to what is happening on
  screen. It's tuned to be satisfying, and balanced so that a new player can
  follow what happened and an experienced player isn't slowed down by it. It's
  part of the game, so it doesn't turn off with the system's reduce-motion
  setting.

## Screen layout

The layout is designed for a desktop landscape screen first. The phone layouts
below are kept working but aren't being developed for now. If the game supports
phones, it will support them held upright too.

The portrait layout is for touch screens held upright (`orientation: portrait`
and `pointer: coarse`). A desktop window that is narrower than it is tall keeps
the desktop layout, which is what its mouse and keyboard are for.

All HUD elements anchor to the window's edges and safe areas. They don't grow
with the window, so wide screens give the map more room, not the HUD.

Every part of the HUD has a fixed place and size, set by layout tokens in the
stylesheets (`--r-band`, `--r-left-w` and the rest in `styles/base/app.css`). Nothing
is measured on screen: no part's size depends on what another part holds, so
nothing moves when something appears, goes or changes. The one exception is the
side columns' height, which follows the number of cards in hand (below).

| Element | Landscape | Portrait |
|---|---|---|
| Round, phase and End turn | Top left, on one line (420 × 46px) | Top, full width |
| Alarm meter with its thresholds | Top right (60px tall) | Under the round line |
| Log button | Top right, under the Alarm (36px tall) | Beside the Alarm |
| Log panel (only while it's open) | Slides in at the right edge, between its button and the turn controls: 340px wide | Slides in over the party |
| Hand | The band along the bottom (236px tall), the full width of the window less 16px margins; cards rest 16px above the bottom edge, as the side columns do | Bottom, full width, above the turn controls |
| The party: a frame per rogue, with health, gear, status and whose turn it is | Top left, under the round status: 250 × 48px each, in seat order | Top right, under the Alarm |
| A rogue's menu: their stats, ability and injuries | Beside their party frame | A sheet from the bottom |
| Rogue on screen's cards in play (the table) | Left column, at the bottom beside the hand, or above the band: 250 × 118px | Above the hand |
| Draw (and Menu, on a touch screen) | Right column, at the bottom beside the hand, or above the band: 44px buttons in a column 212px wide | Bottom, a row |
| Resolution panel | Above the band, centred between the columns: 560 × 292px | Above the hand |
| Location or card menu | Next to the location, or above the band | A sheet from the bottom |
| The hand-over's label (while the rogue on screen changes) | Centred across the top of the hand's band | The same |
| Game menu | Centre, over everything | Centre, over everything |
| Room notice (only when something failed) | Top centre | Top centre |
| Title screen (no game on screen) | Centre, alone | Centre, alone |

**The hand** can use nearly the whole width of the window. It never scrolls,
and its layout comes from the window's width and the number of cards alone:

- Cards are full size (126px wide) when they fit, with 8px between them.
- When they don't fit, they shrink, down to 96px wide.
- Only when 96px cards don't fit do they overlap, each covering the right edge
  of the card before it. An overlapped card's name, cost and type sit at its
  left and wrap within the part that shows, so they're never covered. A hovered
  or focused card rises to full view.
- The hand is centred on the screen.

At 1024px wide, up to nine cards fit without overlapping, and eleven overlap by
6px each; from 1280px wide, eleven fit without overlapping.

**The side columns sit beside the hand while it fits between them,** at the
bottom edge, and rise above its band only once the hand reaches under one. Each
column decides for itself, from the same card count and window width as the hand
(`--r-left-b` and `--r-right-b`), and slides there in 200ms, so a draw that
pushes the hand under a column shows the column making room. At 1920px wide ten
full-size cards fit between them; at 1280px, five do.

**The left column** holds the rogues: the party at its top, under the round
status, and at its foot the table of the rogue on screen, nearest the hand. The
party keeps its place whatever the foot does. The right column holds the turn
controls alone, so they never read as part of the party. The table has room for
two rows of two tiles. With more than four tiles, each shows its art and uses
alone, five to a row, and a row past what fits overlaps
the one below it; the column never grows into the map. Tiles fill from the
bottom left, so a card arriving or leaving moves no other.

**Moving the map.** The map goes exactly where the input puts it, at the
display's refresh rate. Nothing is eased, and nothing carries on after the
input stops: no smoothing and no momentum.

- **A drag** (mouse or one finger) keeps the map under the pointer, and leaves
  it where it's let go.
- **The wheel and a pinch** zoom about the pointer, or the point between the
  fingers, each notch at once.
- **WASD** pan for as long as they're held, and **+ and −** zoom about the
  middle of the screen. A gamepad's **right stick** pans and its **triggers**
  zoom. All of them go by time, so they're as fast at any frame rate.
- **Centring** is a jump, at once: the map cursor moving to a room, Show on
  map, and the start of a rogue's turn.

The camera's centre stays within the map, and the zoom within its limits.

What's placed from where the map is can't follow it frame by frame, so it goes
when the map starts to move: a room's menu closes, and a token's hover card is
put away. A room's menu opened while the map is still moving brings the map to
rest first, so the menu opens beside its room.

How it's built: the camera lives in a small controller outside React
(`ui/camera.ts`), and every input reaches the map through it. While the map
moves, the controller writes the map layer's `transform` itself, once an
animation frame however many inputs arrived, and nothing renders in React.
When the map has been still for a moment, the UI store's `camera` is set to
match, which is what the rest of the app reads (a room's menu, a bug report);
the notches of one turn of the wheel, or a held key, cost one update. Rooms, links and pieces
sit in the map layer in world coordinates, and a room is drawn again only when
its own data changes (`MapRoom` in `view/MapView.tsx`). While the map moves,
the browser slides and scales the layer as it was last drawn, so text is a
little soft mid-zoom, and draws it sharp again at rest.

**Rooms.** A room is its location card on the map: 280 × 210, the 4:3 shape of
the engravings it shows. Its name, locks, rules and actions sit along the top,
the pieces in it along the bottom, each on a darkened edge, and its art fills
the rest. Its type isn't shown: no decision needs it. Every room shows all of
this at every zoom, each part sized by how much it matters: the pieces and the
name largest, the rules smallest. Zooming in makes the small print readable;
nothing appears or disappears with zoom.

- **Art.** Every location card, front and back, has an art box, so every room
  shows the art of the side players can see: an engraving by Piranesi or Doré,
  cropped to 4:3 and stored in grey (`apps/web/src/assets/location-art/`, named
  after the side's id, looked up by `view/cardArt.ts`; a test checks every side
  has one, and `sources.txt` there names each plate). The look tints it
  (`--r-room-art-tint`): dark ink on a slate paper.
- **Face down**, a room shows its card's back: the back's art, much darker,
  under a faint lattice and an inset frame like a card back, with the back's
  name ("Passage", "Prison Cell") where a revealed room has its own, so nothing
  moves when it's revealed. Revealed, it turns over like a card: its face swings
  in from edge-on in about 0.8s.
- **Text a room shows** is what matters in play: its rules and actions. What
  the engine does on its own, with nothing for a player to decide, isn't shown
  once it's done: a scenario's setup ("Rogues start here") and a room's On
  Reveal. The engine keeps those apart (`setupText`, `revealText`), and the
  Resolution panel shows the whole printed card while its On Reveal resolves.
- **Locks and Defense** are one badge: a padlock with the room's Defense on it,
  the number to beat to pick each lock, then a mark per lock (up to fourteen,
  then the rest as a count). An unlocked room shows a dimmed shield with its
  Defense instead, since cards like Hail of Arrows still test against it. The
  number comes from the engine (`defenseAt`).
- **Rules and actions.** The card's rules, as printed, in small print. Each of
  its own actions is a pill with the action's name: when it can be taken now,
  the pill is lit in the focus colour and clicking it takes it, and the whole
  room lights like a ready card (a ring in the focus colour and its glow). A
  room with anything else to do (a move, a lock to pick) has the plainer active
  border.
- **Pieces** are tokens of one size: a rogue's initial on its two class colours
  (dashed and faded when hidden), an enemy's card icon on the enemy colour, a
  unique enemy (Varick) ringed in its own colour. Hovering a token shows its
  card beside it, on screen rather than on the map so it reads the same at any
  zoom. An enemy's is its card, large: its Defense, Awareness, Damage, its
  health now (red when it's hurt) and its rules, with "N of these here" under a
  stacked token. A rogue's (`view/RoguePeek.tsx`) is what their menu shows
  (their token, name and title, classes, stats, ability and what each injury
  does), with their health and gear as on their party frame and, in words,
  whether they're hidden or with Barlo. It shows nothing from their hand and
  has no actions. Hover is the mouse's alone: keyboard, gamepad and touch read
  an enemy's numbers in the room's menu, and a rogue's details on their party
  frame and in its menu. When they don't all fit in the room's row at full size (seven), the
  room makes room in this order, as the hand does: identical enemies (same card,
  same damage) share one token with a count; then every token shrinks together
  (eight to a row); then they overlap. In Jailbreak the first two always
  suffice; no piece ever leaves the room.
- **An attached card** (Grasping Shadows) is a danger to anyone in the room: a
  haze in its colour creeps in from the room's edges and its icon sits beside
  the name, one per copy. Its name and rules show when the icon is hovered,
  and in the room's label for screen readers.

**Phones in landscape** (under 500px tall). The HUD shrinks: cards show only their
art, cost and name, the left column sits beside the hand rather than above it,
the party moves to the top right, the turn controls stack in a column
beside the hand, and the Log button sits left of the Alarm.

**Ultra-wide (21:9 and wider).** The map is centred, with its pan limits set so it
can't drift off-screen. Edge HUD stays at the edges, and the hand stays within a
centred 16:9 area so the eye doesn't travel too far.

## Input

The three input methods share one set of intents: point at or select something,
confirm, back, open the game menu, pan, zoom, end turn. Button hints always show
the device that was used last.

| Intent | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Select a location or enemy | Click; arrow keys move a cursor | Tap | D-pad or left stick moves a cursor |
| Select a card | Hover; Q and E step through the hand and the table (with the rogue's ability when it's lit) | — | LB and RB step through them |
| A rogue's menu (open or close) | Click or right-click their party frame | Tap their party frame | — |
| Bring another rogue the player holds on screen | `[` and `]` step through them; Switch in their menu | Switch in their menu | Select + LB and Select + RB |
| Move through a menu | Arrow keys | Tap | D-pad or left stick |
| Confirm | Click, Enter | Tap | A |
| Back, close a menu or panel | Backspace, click any empty part of the map, or click the room again | Tap the map, or the room again | B |
| Game menu (open or close) | Esc | Menu button | Select (Back, View), on release, unless LB, RB or Start was pressed while it was held |
| Pan | Drag, or hold WASD | One-finger drag | Right stick |
| Zoom | Wheel, + and − | Pinch | Triggers |
| Play a card, use an item, add a boost | Click it, or drag it where it goes; Enter on it | Tap it, or drag it | A on it |
| A card's menu (scrap it, or choose between its uses) | Right-click it; F on it | Long press | R3 on it |
| Roll a test | Enter, whatever is focused, or the Roll button | Roll button | A, or the Roll button |
| Back out of a test you chose | Backspace, or the Back button | Back button | B, or the Back button |
| Pass a window | The Pass button (Enter while it's focused) | Pass button | A on the Pass button |
| Put a result away | The Done button, Enter or Backspace | Done button | A or B, or the Done button |
| Draw | R, or the Draw button | Draw button | X |
| End turn | Space, or End turn on the round status | End turn on the round status | Start |
| Log (open or close) | L, or the Log button | Log button | Y, or the Log button |
| Debug menu | `~` | Long press on the round panel | Select + Start |

Draw and End turn are always on screen, in their places: Draw in the right
column, End turn at the end of the round status at the top left, just above
the party frames whose pips count the turn's actions down. When either can't be used now (during a test, a window or a choice),
its button is shown disabled: dimmed, with its key hint kept, marked
`aria-disabled` and out of the tab order. Its key does nothing then.

The game menu has no button with a keyboard, mouse or gamepad: Esc (Select on a
gamepad) opens it, as in most games. A touch screen has no such key, so there
the right column keeps a Menu button above Draw.

Esc always means the game menu, whatever else is open: it never closes a card
or location menu, a panel or a prompt. Typing in a text field never triggers a
game key, except Esc (and `~` in the debug panel's fields).

The arrow keys and the d-pad move the map cursor to the nearest room in that
direction, whether or not it connects to the room the cursor is on: the cursor
navigates the screen, it doesn't follow the map's connections.

Selecting a location opens its menu: what it is, its full rules text, and what
can be done there now. Options that roll show the target, the bonus and the
chance of success before you commit.

Back never passes a window or skips a choice: passing is a button of its own, so
it never happens by accident. While a window, test or choice waits, back only
takes the cursor off the cards, and rooms and cards open no menus. The one
exception is a test the player chose to start on their turn, which they can back
out of until they roll (see [rules.md](rules.md#skill-tests)): off the cards,
back backs out of it, as the panel's Back does. Up and down
(the d-pad) step through what can answer it, the panel's buttons and the things
a choice rings on the map alike, and confirm picks the one highlighted; a card
answer is reached through the hand (Q and E, LB and RB).

## Cards in hand

The engine knows at every moment which cards can be played; the hand shows it,
so a player never has to guess.

The engine gives each card one of three states, and the hand shows two of them
alike, since to a player a card either can be played now or can't:

- **Ready:** it can be played now. It sits a little higher than the rest; its
  class-coloured edge is ring enough, so it gets no other.
- **Waiting** (a Fast card whose moment hasn't come) and **blocked** (it can't be
  played): it rests, dimmed, with no marker. A player who wonders why hovers or
  focuses it, and the reason shows under the card shown large, in one plain line:
  "Waits for an attack", "Needs 2 gear", "No wounded rogue here",
  "Not your turn". The same words are the card's description for screen readers.
  A waiting card becomes ready when its moment comes.

Hovering or focusing a card (the mouse, Tab, or the Q/E and LB/RB cursor) shows
it large above the hand, with its rules, and under it the reason it's waiting or
blocked.

The states come from the engine (`cardStates`, see
[tech-stack.md](tech-stack.md#engine-design)) as structured data (for example
`notEnoughGear {need 2, have 1}`, `conditionNotMet`, `notYourTurn`,
`noActionsLeft`, waiting for `{beforeTest, "an attack"}`), each with its two
lines already worded; the client only shows them. They're also the card's
description for screen readers. **Detail mode**, a toggle in the debug menu
(off at every page load), shows the detail line instead of the plain one
wherever a reason appears. It's worded the way the rules and the engine see it,
for the designer and the engineer: "First Aid targets a Rogue at your location
(B1) who is damaged or injured. Spider: 8/8 health, no injuries. Lydia is at
C2."

**Cards in play** sit on "the table": compact landscape tiles at the foot of
the left column, with the card's art on the left and its name
(wrapped onto up to three lines) and uses (as pips) on the right. Past four
cards in play, a tile shows its art and pips alone, and its name is in its large
view. They take the same states, from the engine's states for their abilities:
a ready item, which can't rise as a card in hand does, gets a ring in the focus
colour and a glow, and a blocked one is darker. An exhausted card stays upright, dimmed, with a small recharge mark
beside its pips. Hovering or focusing a tile shows the card large beside the
column, level with its foot. A rogue whose own ability is used in play (Falo)
has it on the table too, as a tile in the first slot: their token for its art,
"Ability" for its name and the ability's words in its tooltip. It keeps that
slot whatever comes and goes, so no card moves for it.

## Playing cards

You act on the card itself. Buttons are only for decisions that have no object
(Roll, Pass, End turn, a choice's answer with nothing to click). Anything a card
can do, including being a choice's answer, is done through that card and never
has a button.

- **Clicking a ready card** (or tapping it, or confirming on it with the
  cursor) does its one thing: plays it, uses the item's ability, or adds it to
  the test as a boost. A card that can do several things now opens its menu
  instead.
- **Dragging** works too, for a ready card in hand: an item or ally onto the
  table, which puts it into play; anything else onto the
  map or the Resolution panel. While a card is dragged, the places it can go
  are outlined, and the one under it is outlined solid. Dropped anywhere else,
  it snaps back to the hand.
- **A blocked or waiting card refuses**: clicked or dragged, it gives a small
  shake and shows its reason line beside it for a moment ("Needs 2 gear", "Waits
  for an attack"), and nothing else happens.
- **A card's menu** (right-click, long press, F or R3) shows the card large with
  its reason when there is one, and whatever else it can do now that a click
  doesn't: scrapping it for gear, or each of its uses when it has several.
- **A choice that picks a card** (which card to discard, which item to lose)
  lights those cards up where they are, in the hand or on the table, and
  clicking one (or confirming on it with the cursor) answers it. The Resolution
  panel shows the question and "To choose, click a card that's lit up", with no
  button for those answers.
- **A rogue's own ability** is a tile on their table: when it can be used now
  (Falo's, before his own test), it lights up like a ready item, and clicking
  it, or confirming on it, uses it. Otherwise it's dimmed, like a blocked item.

A card played from hand flies to where it went: to its tile on the table, to its
row in the Resolution panel, or into the panel.

**Card feel.** Cards feel like physical things in the hand: they lift under the
pointer or focus, tilt as they're dragged, fly to where they're played, and snap
back from a place they can't go. Keyboard and gamepad get the same through focus
and confirm. *Planned:* cards that grow as they lift, wobble, and land with
weight, and picking up and placing a card with presses where a mouse drags,
following the controller conventions of the games below.

References, and what each is a reference for:

| Game | For |
|---|---|
| Slay the Spire | Reading a hand at a glance; card states |
| Balatro | Cards that wobble, tilt and land with weight |
| Hearthstone | Hover, drag, drop and snap-back; the feel of playing a card |
| Card Thief | A stealth heist told in cards, built for touch |
| Hand of Fate | A dungeon of face-down cards flipped as you reach them |
| Inscryption | Cards as objects on a table; mood from the setting |
| Cultist Simulator | Dragging cards into labelled slots |
| Dicey Dungeons | Dice you throw and place yourself |
| Griftlands | Icons doing the work of text on cards |

## The Resolution panel

Whatever is being resolved shows in one panel at the bottom centre, just above
the hand's band. It has one size whatever it shows, tall enough for an encounter
card at full size beside its test, so it never grows or shrinks as it changes.

Its left column is the **stage**: what's being resolved, always there, a card's
size whatever it holds. The engine says what that is (`state.effects`, a
test's `source`):

- the card being resolved or that started the test: an encounter, an event
  played (First Aid asking "Treat whom?"), an item's ability (Lockpicks);
- a rogue's own ability (Falo choosing a card to discard): their token, large,
  with the ability's words;
- a location's ability: its name, type and words;
- a basic action's test (Pick a lock, Attack, Hide): its two dice, large,
  blank until rolled, then landing with their faces; the sum then names their
  values ("6 + 5 + 2 Dexterity = 13 vs 8");
- a window with no card: the damage about to land or the move just made, as a
  large icon.

A test's result keeps its test's stage, so nothing on stage moves between the
roll and the result. Everything else is in the column beside the stage.
Its actions (Roll, Back, Pass, a choice's answers, a result's Done) are always at its bottom right,
the default one (what Enter picks) rightmost. Like the game menu, its header
(what's resolving) and its footer (the actions) never scroll: only what's
between them does (the test, its boosts), and never sideways. A choice with more
answers than fit scrolls within the footer, which starts at its bottom, so the
default answer is always in view. It never covers the hand, nor the
columns either side of it, whose cards can be what answers it: it's
centred, and no wider than the space between them. When nothing is resolving
there is no panel, and the map has the room. Every number in it comes from the
engine (`testStatus`, the log); the client adds nothing up.

- **A test** (before the roll): the action, where and who ("Pick a lock · Front
  Office · Lydia"), **Need 10** in a box, the sum ("2d6 + 3 Dexterity + 1 Good
  Luck Charm"), an odds bar with "58% chance to succeed", and **Roll**, with its
  key. The cards that can boost the test light up where they are: Fast cards rise
  in hand, ready items on the table get a ring, and so does a rogue's own
  ability tile. The panel says "Boost before rolling: click a card that's lit up"; it
  has no boost buttons. A boost added shows as a small row: the card's art (or
  the rogue's token, for their own ability), its name and what it adds ("+1",
  "+1 damage", "+1 lock"), and the sum and odds update. When the engine lets
  the player back out of the test (one they chose to start, with nothing random
  or hidden come out since), **Back** sits to the left of Roll: a plain button
  with its key, quieter than Roll. It returns the game to the moment before the
  test was chosen, with everything spent on it back. A teammate watching the
  test sees no Back: it's the testing rogue's.
- **A window** shows its trigger on stage: the encounter card drawn; the dice of
  a roll, with the outcome as it stands; the damage about to land; the move just
  made. Its responses light up where they
  are, and the panel offers only **Pass**. When another rogue can respond too,
  the panel names them ("Lydia can respond"), and choosing that shows their hand.
  The rogue asked first is on screen (the tester, or the active rogue), and once
  they pass the next one is.
- **An encounter** stays on stage while it's resolved: its test shows beside the
  card, with the rogue's odds.
- **A choice** ("Treat whom?", "Pick a lock where?") shows its question. An
  answer that's a card, a room or an enemy is chosen on that thing and has no
  button: a room or an enemy is ringed on the map and clicking it answers; a
  card lights up where it is (see [Playing cards](#playing-cards)). The panel
  says which ("To choose, click a room that's ringed"). A rogue is picked with a
  button, their token and name ("Treat whom?"); their token on the map doesn't
  answer. Answers with nothing to click
  ("Yes", "Gain 5 gear", "Will") are buttons too. That includes a
  card that isn't on screen to click, wherever it lies: an injury First Aid can
  treat (on any rogue's table, not only the one shown) and a card in a discard
  pile (Cool Head) are buttons, every time.
- **The result** of a test just resolved: the two dice (small beside the sum,
  or large on stage for a basic action), the sum against the target ("+ 3 Dexterity + 1 Good Luck Charm = 10 vs 10"), **Success** or
  **Failure**, and its effect ("A lock is removed. Front Office: 1 lock left.").
  In the odds bar's place, a bar fills to the total, from the least the test
  could have come to up to the most, with a mark where the need is, so whether
  the roll made it shows at a glance; a roll still open to responses shows the
  same bar. The map shows the effect where it happens: the room's lock count changes. Its
  one action is **Done**, a plain button with its key, quieter than Roll: it
  puts the result away. It's the panel's default action, so Enter (A on a
  gamepad) picks it, unless the cursor is on a card, which Enter acts on; Done
  then shows no key. Back reaches Done too. The result stays until the player
  puts it away, answers anything else, or a new prompt takes the panel. Put
  away, it simply closes; the log keeps it.

The room where a test or window happens has a dashed ring on the map.

Motion, all short: the panel rises in, a boost's row slides in, the dice tumble
and land, the roll bar fills to the total, and the outcome settles.

## The log

Nothing on screen narrates the game: a player who is watching follows it from
the map, the party, the hand and the Resolution panel changing. The log is for
a player who missed something, or wants more than the screen showed.

**The Log button** sits at the top right, under the Alarm, with its key (L; Y
on a gamepad). It opens the log and closes it again, and it's the one control
for that on screen: the panel has no Close of its own. Back closes the log
too, but last: only once it has nothing else to close or put away (a menu, a
result, the cursor on the cards).

**The panel** slides in from the right edge in about 250ms, and out the same
way. It sits between its button and the turn controls, 340px wide, and covers
the right strip of the map and nothing of the HUD: the Alarm, the Log button,
Draw and the hand all stay in reach, and nothing in the HUD moves to make room
for it. Like a rogue's menu, it's below the Resolution panel in the stack, so
in a window too narrow for both (under about 1290px wide) what's being decided
is the one on top. On a phone it comes in over the party.

**It doesn't stop the game.** While it's open the map, the hand, Draw, End
turn and the Resolution panel all work as ever, so a player can leave it open
and play. A line that arrives while it's open is highlighted briefly, and the
newest line stays in view, unless the player has scrolled back to read: then
it holds still.

**What it shows.** Everything the engine logged, oldest first, opening with
the newest in view (`game/log.ts`, `view/Log.tsx`):

- A heading for each round, which stays at the top of the panel while that
  round's lines scroll under it.
- Under it, a subheading for each phase (Refresh, Threat phase) and for each
  rogue's turn, their token and name. A turn always shows, even with nothing in
  it yet, so the last heading says whose turn it is; a phase shows once
  something happened in it.
- Under those, indented, a line for each thing that happened, wrapped, never
  cut off, saying who and where: "Spider moved from Cell Block A to Passage",
  "Lydia took 2 damage from an enemy", "Spider: +1 gear", "Shadow Servitor
  appeared at Cell Block A".
- Cards moving are told too: "Spider drew a card" (which card is the drawing
  rogue's to know, so it isn't named) and "Spider discarded Crowbar", unless
  the line before already says why the card left (it was played).
- The same line several times in a row is shown once, with a count: "Spider
  drew a card ×5". What came before the first round, the opening hands, is
  under a **Setup** heading.
- A test takes two lines: who, what and where ("Spider · Pick a lock · Cell
  Block A"), then its sum against what it needed, worded as the Resolution
  panel words it ("5 + 4 + 2 Dexterity + 1 Good Luck Charm = 12 vs 8"), and
  **Success** or **Failure** with its mark, in the outcome's colour.

Every number is the engine's: the events themselves, and `resolvedTestTerms`
for what a test added to its dice when it resolved. The client adds nothing up.

## Card art

Cards are **full-art**: the art fills the whole card face, and the text sits on
it. The designer is still to confirm this for the printed cards too.

- **One card face, several sizes.** A card changes size but is never replaced by
  a chip or a button: portrait in hand (126px wide, down to 96px when the hand
  is crowded) and large (190px wide, in its menu and when hovered or focused), a
  landscape tile when it's in play (its art and uses alone when the table is
  crowded), and its art alone, small, in a boost's row in the Resolution panel. Its
  state shows in how it sits and in its edge (rising with a ring, lowered and
  darkened, dimmed when exhausted), never in something drawn over the art. Small
  markers (what a card waits for, an exhausted card's recharge mark) sit beside
  the art, not on it.
- **Text sits on darkened edges.** The name sits on a gradient at the top, the
  cost, type and rules on a gradient at the bottom, in white, all 10px clear of
  the card's edge. Contrast is
  measured against those gradients, so every card passes 4.5:1 whatever its art.
- **The class colour is the card's edge**, and the cost sits in a circle of that
  colour, ringed in white, at the bottom left beside the type line. The name has
  the top to itself, so it wraps only when it's long; the cost and type are on
  the left, so they show on every card when the hand overlaps.
- **Names wrap, never cut off.** A name wraps between words, and a long word
  breaks only where a hyphen is given for it (`breakableName` in
  `view/Card.tsx`; a test checks every long word in a card name has one).
- **Less text at small sizes.** In hand a card shows its cost, name and type; the
  rules appear when it's hovered, focused, or in its menu. A tile shows the name
  and the uses left.
- **The art for now** is an icon from [game-icons.net](https://game-icons.net)
  for each card, centred on a glow of its class colour. Which icon each card has
  is presentation, so it lives in the client: the file named after the card's id
  in `apps/web/src/assets/card-icons/`, looked up by `view/cardArt.ts` (a test
  checks every card has one). `sources.txt` there names each icon and its author.
- **Art is painted for the template.** Every card shares one template with a safe
  area for the subject and calm, darker zones where the text goes. The safe area
  also sets the crops for smaller sizes. Art with a light background behind the
  text fails, so the brief has to say so.
- **Proportions match the print cards** (5:7, as the designer's 375 × 523 print
  files), so print and screen share the same art.

The framed and full-art versions are compared on the
[Resolution panel UX mock](https://claude.ai/artifact/4xUEM1RpuAPqCFPqdcamFU)
canvas.

## Branding

The game's mark is a keyhole cut from a gold pip with hollow sides: a suit of
the game's own. Its gold is the Grifter's class colour. Every form of it comes
from one drawing, in `apps/web/src/assets/branding/` (`sources.txt` there lists
each file and how the PNGs are rendered):

- **The browser tab** (`apps/web/public/favicon.svg`, with a PNG for browsers
  that take no SVG icon): the pip and its keyhole alone, with no tile behind
  them, so it reads on dark and light tabs.
- **Link previews** (`apps/web/public/og.png`, rendered from
  `link-preview.svg`): the mark beside the wordmark and "A Cooperative Heist
  Card Game". `apps/web/index.html` names it by the live site's address.
- **The title screen:** the mark over the wordmark, with the game's line
  under them (see [Title screen](#title-screen)). The wordmark is drawn in the
  text colour (`apps/web/src/view/Brand.tsx`); the mark keeps its gold.
- **The back of every card in a rogue's deck** (`card-back.svg`): one upright
  mark in a frame of its own shape, on a gold lattice. *Planned:* the deck pile
  shows it.

The wordmark is ROGUES in Bebas Neue, tall condensed capitals, tracked a
little apart. It is the one place that font is used, as the token
`--r-font-brand`, and the font ships with the game under the SIL Open Font
License (it's in the Credits).

Beside the mark's gold the brand has a small palette, set as tokens: the gold for rules (`--r-brand`), a faint gold for the lattice
(`--r-brand-line`), a stronger one for frames and dividers (`--r-brand-rule`),
the glow behind the mark (`--r-brand-glow`), and a steel for small capitals
(`--r-brand-steel`).

## Icons

Icons come from [game-icons.net](https://game-icons.net) (CC BY 3.0: free, with
credit to each icon's author in the credits). Code names an icon by what it
means (`defense`, `recharge`, `attack`, `lock`). The few interface glyphs are
drawn in `apps/web/src/view/Glyph.tsx` in the text colour.

## Rogues on screen

A rogue is shown one way wherever the HUD names them: their map token (a
circle split in their two class colours, with their initial), then their name
(`RogueName` in `view/RogueBadge.tsx`). Where a card's art would sit, as for a
rogue's own ability boosting a test, the token alone stands in, at a
thumbnail's size (`RogueToken`).

### The party

Every rogue has a frame in the party, the way a video game shows its party
members: everyone's key numbers at a glance, and the rest one press away, in
their menu. Every rogue's frame is the same, the rogue on screen's included.
The frames stack under the round status in seat order, which is also turn
order. The stack never reorders or resizes: a
rogue who dies or escapes keeps their frame, faded, so nothing in it ever moves.

Each frame (`view/Party.tsx`) shows:

- the rogue's token and name, then who plays them: **You** on a seat the
  player holds, and the name of anyone else who holds it (a count, with the
  names in the tooltip, when several do or the name is long). Seats are shared,
  so a frame can show both: a rogue the player holds that a friend has taken
  too. On a seat nobody holds, **No player**, in the danger colour: no one can
  act for that rogue until someone takes the seat. A player alone in a game,
  holding every rogue, sees none of these: there is nothing to tell apart;
- status marks at the right: hidden (an eye struck through), each injury in
  play (a bandage in the danger colour, named in its tooltip: Sprained Ankle),
  and Barlo travelling with them;
- a heart and a bar with a segment per point of health, then the health as a
  number; at 2 or less, both turn the danger colour;
- their gear;
- whose turn it is: the rogue acting now has a light edge, ▶ and a pip per
  action left, the loudest frame; a rogue whose turn is done this round has a
  tick; one still to act has no mark. Turns go in seat order, and the engine
  says where each rogue stands (`turnState`).

A dead rogue's frame shows a skull and "Dead" in place of health and gear, an
escaped rogue's the exit mark and "Escaped".

The rogue on screen, whose hand and table are showing, has a ring in the
focus colour on a selected background. It is always a rogue the player holds:
the one a window, test or choice asks, else the one acting, else the one shown
last. A player who holds none watches whoever is asked or acting. The round
status shows only the round and phase: whose turn it is lives on the frames.

### The hand-over

When the rogue on screen changes from one rogue to another, the screen says so:
it's a deliberate moment, never a silent swap. It happens to a player who holds
several rogues (one's turn ends and the next one's begins, a window asks the
other, they bring another up) and to one who is watching.

The hand that was on screen slides down out of the band, and the next rogue's
slides up under a label across the top of the band: their token and "Lydia's
turn", "Lydia to answer" (a window, test or choice asks them), or their name
alone (the player brought them up). The label stays a moment over a second, then
fades; it can't be pressed and blocks nothing. The ring on the party frames
moves with it.

One place decides that a hand-over is happening, from whom and to whom
(`ui/handOver.ts`), and one view presents it (`view/HandOver.tsx`), so the way
it looks can change without touching the rest: a panel the player dismisses
("Spider's turn is over", "Lydia's turn") would replace that view alone.

**A rogue's menu.** Pressing a frame (click, right-click or tap) opens that
rogue's menu beside it (`view/RogueMenu.tsx`); pressing it again, or back,
closes it. It shows what the frame doesn't (say it once): their token, name
and title, their classes, their four stats, their ability, and what each injury
in play does (`RogueDetailsView`, which their token's hover card on the map
shows too). Health, gear, status marks and whose turn it is stay on the frame
alone. Each stat is its icon (a dumbbell for Might, a key for Dexterity,
chevrons for Agility, a flame for Will) over a pip per point, so a rogue's
strengths read at a glance without reading numbers; the number is in its
tooltip and its name for screen readers. It opens whatever is waiting, since
it only shows things, but it sits below the Resolution panel: what's being
decided is never covered, and the menu's head (stats, ability) shows above the
panel. A dead or escaped rogue's token in it is greyed, as on their frame. The
arrow keys and the d-pad step through its actions, and Enter or A takes one;
opened by a click, it starts with none focused. Its actions:

- **Switch to Lydia**, on a rogue the player holds: brings that rogue's table
  and hand on screen, to look at during another rogue's turn or to answer a
  window. The button shows `[` or `]` when that key would reach the rogue in
  one press. While a window, test or choice waits, only the rogues it asks can
  be switched to. The next change in the game returns the screen to whoever it
  asks. A rogue someone else holds has no Switch, and a player who holds one
  rogue or none has nothing for `[` and `]` to step to.
- **Show on map**: centres the map on the rogue, while they're on it.

## Title screen

With no room in its address, the page opens on the title screen. It is the
brand's own screen, not a menu: the mark, large and lit from behind, over the
wordmark, a short gold rule and the game's line, on the card back's lattice
fading into the dark, inside a fine gold frame. Under the brand are its two
choices; up and down move between them and confirm picks one. The mark appears
once. Beside the team picker or the list of games, the brand steps back:
smaller, without its line.

At the foot is who made the game, set as a colophon: the designer, the engineer
and the studio, each role in small capitals over the name, with a thin rule
between them. The names are the people in
`apps/web/src/credits.ts`.

- **New game** opens the **team picker**, to choose the game's rogues. Start
  makes the game and goes to it, with its maker holding every rogue. A game is
  always in a room: one player holding every rogue is how it's played alone,
  and a friend who joins takes the rogues they'll play.
- **Join a game** lists the games to join, each on two lines: its room code and
  rogues, then its round, when it was last played, who is in it and which
  rogues nobody plays ("Alex as Spider · Lydia open", "Sarah spectating", "Tom
  choosing a seat", "Nobody in it"). Games someone is in come first. The list
  scrolls inside the panel. **Refresh** empties the list while it reloads, then
  shows the time it was updated, so a press always visibly does something.
  Picking a game goes to it. **Back** returns to the two choices.

**The team picker** (`view/TeamPicker.tsx`) is a panel under the brand, with
**Back** in its header and **Start** at its bottom right. A game has one to four
rogues, any of them, each at most once, so the picker has a tile per rogue, side
by side (two by two in a window under about 920px wide), and pressing a tile
adds that rogue to the team or takes them out. Each tile shows what there is to
choose by, all from the engine's content: the rogue's token, name and title,
their two classes in their class colours, their health (a heart and the
number), their four stats as on their menu, and their ability. A rogue in the
team has a ring in the focus colour on the selected background and a filled
tick in the tile's corner; one out of it has an empty ring there. Start is
disabled until at least one rogue is chosen.

The order rogues are chosen in is their seat order, but the picker shows no
order: turn order is still an open question for the designer. The picker opens
on the last team started on this device (`ui/team.ts`), so starting the same
team again is one press; on a device that has never started a game, nothing is
chosen. Restarting a game (the game-over screen's New game, or the debug menu's)
keeps its rogues and their seats.

- **Keyboard and mouse:** click a tile, Start or Back. The arrow keys move a
  cursor: left and right step through the rogues, down goes to Start and up
  comes back to the rogue it left; Enter presses whatever the cursor is on, and
  Backspace or Esc goes back to the title's choices.
- **Touch:** tap a tile, Start or Back.
- **Gamepad:** the d-pad or left stick moves the cursor as the arrow keys do; A
  presses, B goes back.

Going to a game puts its room code in the address, so a reload returns to it
and the address is the invite; the browser's Back returns to the title screen.
Nothing else remembers which game a browser was in, so there is no Resume: a
game is found again by its address or in the list. An address whose room
doesn't exist opens the title screen, which says so ("There is no game K7QM").
A player who arrives in a room without seats there (from the list, or by the
address) starts on **Players and seats**.

## Game menu

Esc (Select on a gamepad, or the Menu button on a touch screen) opens the game menu over
everything, and the same key closes it. It opens even while a prompt is waiting
for an answer: the prompt stays pending underneath, unchanged. While the menu
is open, nothing else reaches the game: no map, hand, Draw or End turn. Up and
down move through its items and confirm picks one. Its header (title and Close)
never scrolls, nor a screen's footer (such as Refresh): only the content between
them does, and never sideways. Its screens are a series of
decisions, not a stack: back (Esc, Backspace, B), the header's **Close** and
clicking outside all close the whole menu from any screen, and the player
reopens it to choose differently.

- **Players and seats.** The room's code, with **Copy invite link** (the
  game's address), and the player's name, kept on the device for every game and
  optional. Then a toggle per rogue, with everyone who holds it ("You", "You,
  Sarah", "Alex", "No player"): pressing one takes that seat or lets it go. The
  menu stays open, so a player can take several. **Hold all** takes every
  rogue, and **Spectate** lets them all go, to watch. Anyone can change what
  they hold at any time. Whoever else is watching or still choosing is listed
  under the rogues.

  Seats are shared: several players, or one player's several devices, can hold
  the same rogue, and whoever acts for them first, acts. Taking a seat takes it
  from nobody, so a host whose friend has taken Lydia still holds her too,
  until the host lets go of her here.

  A player acts for every rogue they hold, and only for those: the map, cards,
  Draw, End turn and the Resolution panel offer nothing else. On a test or
  window of a rogue they don't hold, the panel shows what's happening with
  nothing to press. A player who holds none watches whoever is acting, with no
  actions.
- **Report a bug or give feedback.** A form with a choice of Bug or Feedback
  and a text area for what happened. **Save report** downloads
  `rogues-report-<YYYY-MM-DD-HHmm>.json` to the player's computer, which they
  send to the engineer. There is no server: the file is made in the browser.
  The text stays as a draft if the menu is closed before saving.
- **Credits.** How AI was used, and every artist whose work ships with the
  game (icons, illustrations, fonts, sounds), with the licence. Who made the
  game is on the title screen, so it isn't repeated here. Entries live in
  `apps/web/src/credits.ts`.
- **Leave game.** Back to the title screen. The game stays in its room.

A game with no room (a bug report loaded in dev) has neither Players and seats
nor Leave game.

A report carries the player's text, the build it came from, the game's replay
and what the screen was showing when the game menu was opened. How the engineer
reads one is in [tech-stack.md](tech-stack.md#bug-reports).

**The room is assumed.** With no heartbeat, the game can't know the room is
reachable, only that something failed, so nothing on screen claims a connection.
A notice at the top centre appears only when something is known to be wrong:
the connection closed or a message couldn't be sent ("The game can't be
reached", with **Reconnect**; the game takes no input until the room is reached
again), players are on different builds, or this build can't replay the room's
game. How rooms work is in [tech-stack.md](tech-stack.md#online-play).

## Debug menu

`~` toggles a panel over everything. It sends the engine's debug commands (force
the next dice, set the Alarm, set locks, place a rogue, give a card, give an
injury, spawn an enemy, reveal a location) and adds undo (replay all but the last
command, through the same path as backing out of a test), a restart with a chosen seed, and a copy of the command log.

Its first line shows which build is running: "Build 143 · ec24ccc · 2026-12-21".
The build number counts the commits leading up to the build, so a later build
always has a higher number; the short commit and its date identify it exactly. A
build made with uncommitted changes says so.

## Styles

The game has one look, and its styles are in two layers, so the look can change
without touching layout or logic.

- **Layout** is in `apps/web/src/styles/base/`, one stylesheet per part of the
  UI (`map.css`, `room.css`, `hand.css`, `card.css` and the rest; a part's
  file opens with what it styles). `styles/base.css` imports them in cascade
  order, so where two rules tie, the later file's wins: a new part's file goes
  where its rules should fall in that order. Layout styles a fixed set of parts
  (`r-panel`, `r-room`, `r-token`, `r-card`, `r-face`, `r-menu`,
  `r-option`, `r-seg` and the rest) and uses only `--r-*` tokens for colour,
  type, borders and shadows. State is carried by `data-*` attributes
  (`data-shown`, `data-active`, `data-selected`, `data-class`,
  `data-state`, `data-size`, …), so a state gets its look without a new
  class name. A card's state is `data-state` (`ready`, `waiting`,
  `blocked`) on the `r-card` that holds its face.
- **The look** is `apps/web/src/styles/look.css`: it sets every token and how
  each part looks. Colours, fonts, borders and shadows live there and nowhere
  else, and a change to how the game looks is a change to that file.

The look: dark slate surfaces with a faint light dot grid on the map, one blue
accent for focus, rounded parts, weight rather than size for hierarchy, and
deep shadows that lift whatever can be acted on (rooms with something to do,
cards in hand, menus and prompts). Text is in system type; the wordmark has its
own face. Cards are full-art and dark. Muted text keeps 4.5:1 contrast on
panels.

The class colours (`--r-class-mastermind`, `-brute`, `-burglar`,
`-grifter`, `-neutral`, plus a readable text colour on each) are a
requirement of the design: cards and the two-colour rogue tokens all use them.

## Known bugs

- **The Resolution panel clips its text in windows under about 1000px wide.**
  The panel is designed at 560 × 292 but may not overlap the side columns, so
  it narrows to the gap between them (394px at 950px wide, 344px at 900px). The
  stage keeps its full width and the text column is left about 110px: the title
  wraps to three lines, "2d6 + 2 Dexterity" wraps, and the odds ("72% chance to
  succeed") are cut off at the panel's edge. Ways out: shrink or drop the stage
  in narrow windows, or let the panel cover the columns' inner edges while
  something resolves.

## Ideas to explore later

- **A lobby before the game.** New game would open the room first, before
  there is a game in it: players gather there, each picks the rogue they'll
  play, and the game starts once the team is set, rather than its maker
  choosing every rogue and the others taking seats afterwards. The room needs a
  pre-game state for it: the players and their picks, but no setup or command
  log yet.

- **Diegetic controls.** Pass, End turn and Roll are buttons. Each could become
  an object in the game's world instead:
  - End turn: hand the lantern the active rogue holds to the next rogue, or to the
    guards in the threat phase; the lantern also shows whose turn it is.
  - Pass: click the encounter card to let it happen.
  - Roll: click or flick the dice.
  - Draw: click your deck. Scrap: drag a card onto your gear.

  The Menu stays a button: it's about the program, not the game. Each object needs
  to show it can be used (hover, focus, a tooltip), and keyboard and gamepad keep a
  direct key for each.

- **A gold accent, and class colours that stay clear of it.** The accent (focus
  rings, the main button, a ticked box, the glow on a ready card) is a blue,
  `#2f6fe4`, that is nearly the Mastermind's `#2f62c8`. The brand's gold,
  `#d49b17`, would tie the game to its title screen, but it is exactly the
  Grifter's colour. Measured as distance in OKLab, where the two closest class
  colours are 0.15 apart and anything under that reads as one colour when a ring
  sits round a card's edge: the blue is 0.05 from Mastermind, and the gold 0.00
  from Grifter. The options are drawn on the
  [Rogues palette and accent options](https://claude.ai/artifact/NKXE2VMEHaFgH2FKpWV8T9)
  canvas.
  - **The proposal:** the accent becomes the brand's gold, and the classes
    become four jewels: Mastermind sapphire `#1e55a4`, Brute ruby `#c52d1f`,
    Burglar jade `#46cdb7`, Grifter amethyst `#ac77fa`, with neutral steel
    `#80878f`. They came from searching for the set whose closest pair is
    furthest apart, counting the gold and the neutral, for full colour vision
    and for both common kinds of red-green colour blindness. Every pair is at
    least 0.19 apart, and 0.14 for a red-green colour-blind player, to whom
    Brute and Burglar are 0.05 apart with the colours as they are.
  - **What goes with a gold accent:** gold only at full strength, as a line, a
    ring or a solid fill. Thinned over the dark slate it turns brown, so a
    selected or hovered thing is lighter slate with a gold ring, never a gold
    tint, and a ready card has a crisp ring, not a glow. Gold then means one
    thing, "act here": the room a rogue stands in becomes lighter slate with
    its bone edge, and a unique enemy gets a double bone ring.
  - **What it costs:** Burglar leaving green and Grifter leaving gold are the
    designer's calls, and change the printed cards. Amethyst is 0.11 from
    Grasping Shadows' purple; one is a card's edge and the other a haze on a
    room, so they never sit side by side. Ruby is 0.12 from the danger red, as
    Brute's red is, so low health would want a lighter colour. To a red-green
    colour-blind player Mastermind and Grifter are both blue, told apart by
    brightness.
  - **If the class colours can't move:** a bone accent, `#e6eaf0`, is at least
    0.26 from every class colour and changes none of them, with gold kept for
    the brand. Moving only Grifter, to a clear yellow, reaches 0.18 from the
    gold, but it is then yellow, not gold.
