# Rogues — UI

How the client in `apps/web` looks and is played. It renders whatever the engine
is asking (see the engine design in [tech-stack.md](tech-stack.md)); it never
decides a rule itself.

## Principles

- **The map is the screen.** The grid fills the whole window and can be panned
  and zoomed, with a line between each pair of connected rooms. Everything else is
  a HUD layer on top of it.
- **Show only what matters now.** The HUD carries the round, the rogues, the
  Alarm, a mark for each objective, the cards of the rogue on screen and whatever the engine is asking.
  Anything else (another rogue's hand, a card's rules text, what's in a pile,
  the whole log) is one press away, not on screen.
  A line saying there's nothing to do isn't shown: no options already says it.
- **The source is always readable.** When something happens, a player looks for
  what caused it. So a room or a card keeps its text where it can be read, the
  parts the engine carries out included: Sudden Portcullis still says why it has
  locks long after it added them.
  What isn't shown is text that tells a tabletop player how to arrange, set up
  or operate the physical board ("Rogues start here"). The engine does that for
  them: that's what makes the game digital. Players are shown what is relevant
  to them as players, what the game does to them and what they can do.
- **What is new is acknowledged, unless there is something to do.** What is
  normal and expected goes on by itself: enemies moving and attacking, the
  Alarm rising, Refresh, a card already read taking effect again. What is new,
  has to be read, or changes how the game stands waits for a press when that
  press is all there is to do: a threat card, what the Alarm sets off, a
  death. When the player can act, the same information asks for
  nothing: it rests in the "now" box, never closed or dismissed, as the last
  thing that happened, and they act. A decision is different: it's always the
  player's to make, however few options it has.
- **Weight follows attention.** What is happening now is the loudest thing on
  screen, what you can do next comes second, status (health, gear, Alarm, actions)
  is a glance, and reference is on demand. Nothing gets equal weight just because
  it has a box.
- **One control per action.** Two ways to do the same thing on one screen is
  confusing, so each action has one control: a dialog has its Close button and
  no Back or Done beside it, and a list has no Close item when its header has
  one.
- **The camera is the player's.** The map moves only when the player moves it, or
  picks something that says it will (Show on map). Nothing that happens in the
  game pans, zooms or centres it for them: not a turn beginning, not an enemy
  moving out of view.
- **Show things where they happen.** A guard moving is shown on the map, damage
  lands on the rogue, a played card leaves the hand. The "now" box adds only what
  they can't show; it doesn't replace the map.
- **One place says what is happening now.** What is being resolved is said in the
  "now" box, at the one place and the one size, and it is gone when there is
  nothing of the kind. What comes next is to the right of the lit phase in the
  round strip. Nothing pops up over the map to say it.
- **Words are earned too.** What the map, a card, a hand or a health bar already
  shows is never said again in words. A figure says it before a sentence does, and
  no text tells the player how to play.
- **Space is earned.** The HUD keeps to the screen's edges: the round across
  the top, "now" at the right, the cards along the bottom, which is the one
  edge with the full width. What opens over the map (a menu, a pile's list)
  appears when there is something to show, goes when there isn't, and keeps
  off the "now" box and the band.
- **The game goes at the pace of understanding, and one player sets it.**
  Everyone in a game is at the same place in it. What the rules do on their own
  is shown a step at a time, and at each step that waits, one player leads: the
  one it is about. Their press moves every screen on; the others follow along,
  see who they are waiting for, and have the log for anything they missed.
  There is no time limit, and nobody else can press in the leader's place. A
  step either waits for a press or passes on a timer, never both: with a button
  on a timed step, a player couldn't tell whether to press or wait, and a press
  as the timer ran out would land on whatever came next.
- **Nothing is taken before it is final.** Until an action does something that
  can't be taken back, the player can back out of it, whatever it is asking, and
  what it costs shows as held rather than gone (see
  [Backing out](#backing-out)).
- **Nothing is missed for good.** A player watching can follow everything from
  the screen itself changing. Anyone who looked away finds everything that
  happened in the log, one press away.
- **Never move things out from under the player.** Anything a player may be
  reading or about to click keeps its place when something else appears or goes.
  Controls that are unavailable are shown disabled, not removed, and each part of
  the HUD has a fixed place and size that its contents don't change.
- **Pick it up and put it where it goes.** Everything a rogue does is one gesture:
  a card, an action, their own piece or the deck's top card is dragged onto what
  it is for, or clicked, and then its target clicked. What a room or an enemy can
  have done to it is never listed on it. Buttons are only for
  decisions with no object: Roll, Pass, End turn, Hold, the menu.
- **A card has two layouts and no others:** full, to read, and mini, for
  everywhere else (see [Card layouts](#card-layouts)). A card is never scaled to
  fit; cards that don't fit overlap.
- **A highlight stays inside what it marks.** A ring, an outline or a focus mark
  is drawn within the edge of its thing, so it never moves the layout or lies
  over a neighbour.
- **The default action is on the right.** Where actions sit side by side, the
  one Enter picks is rightmost, and it alone is filled. Every panel and button
  is built from one kit that puts them there (see
  [Panels and controls](#panels-and-controls)).
- **The game is played with a keyboard and mouse, together.** A player at a
  computer always has both, so neither has to be a complete way to play by
  itself. A controller and a touch screen aren't supported for now (see
  [Input](#input)); when they are, each gets a complete way to play of its
  own, not a translation of this one.
- **Retro by feel, never by ASCII.** The game should feel like 1980s computer
  dungeon games through its palette, type, sound, framing and motion, never through
  text-character art.
- **Icons and colour before text.** Where an icon or colour says the same thing as
  a line of text, use the icon: text on screen is read as noise. Colour never
  carries meaning alone (it reinforces an icon or shape), and every icon's name is
  one step away: on the details card of the thing it's on (see
  [Panels and controls](#panels-and-controls)), and to screen readers.
- **More about anything is on its card.** Every thing in the game has a card:
  a card, an enemy, a rogue, a room, an attached danger, an injury, an
  objective, a partner's pile, a button that is only an icon. What changes during play and matters now is on the thing
  itself, as a mark (health, locks, hidden, uses left); its card says what its
  marks mean in words, and what is fixed (stats, ability, rules, Defense,
  Awareness and Damage). Hovering a thing, focusing it or putting the
  cursor on it shows its card beside it. The pointer is over some room nearly all
  the time, so a room shows its card only from its name and rules, and after a rest.
  - **Say it once.** What the UI already shows visually isn't said again in
    text. A card's state is in how it looks, so it carries no label.
    Words are for what the picture can't carry, and for the step-away
    explanation on hover, focus and screen readers.
  - **Text in the HUD is never truncated.** Cut-off text is useless, so no HUD
    text ends in an ellipsis or runs under something else. It fits in full
    (wrapping between words, or breaking a long word with a hyphen), or it's
    replaced by an icon with the full words one step away.
- **Animation communicates.** It's never required to understand something, and
  never there only for style. It reinforces and adds to what is happening on
  screen. It's tuned to be satisfying, and balanced so that a new player can
  follow what happened and an experienced player isn't slowed down by it. The
  game goes at one speed, animation and pacing together, the same for everyone
  in it. Animation is part of the game, so it doesn't turn off with the system's
  reduce-motion setting. How the screen moves is in [Motion](#motion).

## Screen layout

The layout is for a desktop landscape screen. Phones aren't supported: they
aren't the priority, though the game should support them one day, held upright
too. The phone layouts below are left as they were, and are neither checked
nor developed.

The portrait layout is for touch screens held upright (`orientation: portrait`
and `pointer: coarse`). A desktop window that is narrower than it is tall keeps
the desktop layout, which is what its mouse and keyboard are for.

All HUD elements anchor to the window's edges and safe areas. Wide screens
give the map more room, not the HUD.

Every part of the HUD has a fixed place and size, set by layout tokens in the
stylesheets (`--r-strip-h`, `--r-now-w`, `--r-band` and the rest in
`styles/base/app.css`). No part's size depends on what another part holds, so
nothing moves when something appears, goes or changes.

| Element | Landscape | Portrait |
|---|---|---|
| The round: its phases, over a frame per rogue and the Alarm | A strip across the top, 90px tall: the phases the full width, and under them a box each for the rogues (200px wide) and the Alarm (260px) | The same, scrolling sideways |
| A rogue's menu: switching to them, finding them on the map | Under the strip, from their frame's left edge, inside the map's free area | A sheet from the bottom |
| A details card (while a thing is hovered, focused or under the cursor) | Beside the thing, inside the map's free area | The same |
| The "now" box | Right, just above the band, 264 × 370px in any window, with the card it is about to its left, 200 × 280px. Gone when there is nothing to say | The same |
| The objectives' summary, and the log's button on the row under it | Top left, under the round: 36px tall each | The same |
| The log or the objectives (only while one is open) | A panel down the left side, below both controls: 340px wide, the log to the band, the objectives as tall as they need up to it | The same |
| The band: the discard pile, the rogue on screen's cards in play, the basic actions, their hand, their plate, the deck | Along the bottom, the full width: a mini card's height and 42px | The same, with the piles above the row |
| A pile's list (only while it's open) | Over the map's free area | The same, to the right edge |
| Game menu | Centre, over everything | Centre, over everything |
| Room notice (only when something failed) | Top centre, under the strip | The same |
| Title screen, or a campaign's lobby (no game on screen) | The whole window, alone | The same |

**The map's free area** is what the HUD leaves clear: under the strip, left of
the "now" column and above the band (1000 × 452px in a 1280 × 720 window,
1640 × 772px at 1920 × 1080). The open log or
objectives lie over its left side and take nothing from it. The map fills the whole screen, behind the HUD, but
it's the free area that it is centred in:
fitting the map when a game first shows, Show on map and the map cursor all put
their room in the middle of the free area, not the middle of the screen. Whatever opens over the map keeps inside it where it
can: a pile's list fills it, and a details card stays within it. The
camera asks the page where the strip, the column and the band are
(`ui/freeArea.ts`), so their sizes are set in one place.

**The map is the whole screen, and the HUD lies over it.** The strip's
phases and the band are glass, and so is each rogue's frame and the Alarm: the
map goes on under them, edge to edge, and shows through. Between the frames
and the Alarm there is nothing but the map, in reach of the pointer. The frost is very slight, a light blur and a faint darkening, there
only to give the text over it a little contrast. A room dragged under the
band is still there, plain to see behind the cards. The "now" box and the open log or objectives are solid
panels on the map, since they are read closely. Nothing in the HUD is drawn again while the map moves: the
browser only composites the map under the glass.

**The round strip** (`view/Round.tsx`) says two things, a row each: where the
round is, and who is playing.

The top row is the round's phases, joined into one track across the very top
of the screen, left to right in the order they happen, so what comes next is always to
the right:

- **Refresh**; in round 1 **Opening hands**, which takes its place (see
  [The opening hands](#the-opening-hands));
- **Turns**, with how many are done ("1/4");
- **Phase end**, the end of the player phase, only in a round where a card on
  the map has to do with it (Grasping Shadows): in most rounds nothing does;
- the threat phase's steps: **Move**, **Attack**, **Alarm** and **Draw threats**.

The phase happening now is solid; a finished one is quieter, with a tick. Beside
its name is only a number, and only when there is something to count: how many
enemies will move or attack and how many threats will be drawn, how far a
phase under way has come ("1/2"), and how many there were. No number means that
nothing will happen there. Refresh, the opening hands and the Alarm have none:
what they do shows in the hands and on the Alarm's meter.
Hovering a phase shows its details card: what the phase is, and in words what it
did or what to expect of it, or why it will do nothing. The order of play, what to expect and why nothing happens come from
the engine (`roundProgress`, `turnState`, `roundOutlook`); what a phase did is
read back from the log (`roundPhases` in `game/round.ts`). Phases have set
widths, so nothing moves as their numbers change.

Under the phases is the party: a frame per rogue from the left, in seat order
(see [Rogues on screen](#rogues-on-screen)), and at the right the **Alarm**:
its level, the next level that sets something off ("Next escalation at 10"), and
its meter across the whole box with those levels marked. It rises every round,
so it counts the rounds too. Each is a box of its own, no wider than what it holds
needs, and the map is clear between them: the fewer rogues, the more
of it shows.

**The band** (`view/Band.tsx`) holds one rogue's things, the rogue on screen's,
left to right: their discard pile; their cards in play; the three basic actions;
their hand; their plate; and their deck. Whose cards they are shows in the name
on the plate and in the ringed frame in the strip.

**The basic actions** (`view/Actions.tsx`) are a column between what's in play
and what's in hand: **Attack**, a sword; **Pick lock**, a set of lockpicks; and
**Sneak**, a hood. Each is put on what it is done to (see
[Acting](#acting)). They are always there, dimmed while there is nothing to do
them to and chained while something in play stops them. Hovering one shows what
it rolls against, its key, and what stops it.

**The plate** (`view/Plate.tsx`) is what a player needs beside their cards to
decide what to do with them, from top to bottom: the rogue's name; their
health, a heart and a segment per point with the number (the danger colour at 2
or less, as on their frame); their gear, large, with their status marks beside
it (hidden, each danger in front of them, Barlo, a test still to come), as on their frame; and a
pip per action, lit for each action left while they act and dimmed while anyone
else does, with a diamond after them for the action Whisper has for an event
(see [Whisper's diamond](#whispers-diamond)). What an action still being built
up to costs is marked there as held (see [What is held](#what-is-held)). The
numbers come from the engine, as the frame's do (`turnState` for whether they
act). Their stats and ability aren't on it: they are for reference, on their
card, shown when the plate or their frame is hovered.

The plate's foot ends the turn. **End turn** is quiet while there is something
to lose by it, and pressed then it asks once more, **End anyway?**, in amber;
anything else the player does takes the question back. Once their actions are
spent, or nothing is left to do with them (`turnLeft`), it is filled in the
focus colour and one press ends the turn. **Hold** is beside it for as long as
the turn can still be passed on (see [rules.md](rules.md#holding-a-turn)). A
player who doesn't hold the rogue sees End turn dimmed.

The plate is no part of the row of cards. It keeps its place whatever is in the
row and whoever is on screen: at a hand-over the cards slide and the plate stays
and becomes the next rogue's.

**The row** is the cards in play, the actions and the hand, centred between the
discard pile and the plate, and its layout comes from the window's size and the
number of cards alone:

- Every card in it is a mini (see [Card layouts](#card-layouts)), whatever the
  number of cards.
- When they don't fit side by side they overlap, in play and in hand. Each lies
  over the right edge of the one before, so its left edge always shows, and on
  it its cost or its uses, and the start of its name. A name wraps to the part
  that shows, upward from its type. Every card casts a shadow to its right, so
  the depth reads at a glance.
- **The hand is held in a fan** (`fanned`): each card turned a little for how
  far it is from the middle, two degrees at most from one to the next and less
  the more there are, and a little lower.
- **The card pointed at grows into the full card where it lies** (`view/Grown.tsx`),
  on the same lower edge, and its neighbours move aside: every other card still
  shows its cost, and nothing covers the actions. It is there at once, whole and
  still: it is read from the moment it shows, so nothing on it fades, moves or
  changes size. Only its neighbours slide. It waits 90 ms, so a pointer
  crossing the hand opens nothing, and from one card to the next it doesn't
  wait. What the pointer is on is the card's place in the row, which never
  moves, so growing never takes it off the card.

The cards in play always have a place, even when there are none: an empty
outline that says **In play**, which is where an item goes.

**The piles** (`view/Pile.tsx`) are real places on screen, a mini card's size, so a card has somewhere to come from and go to:

- **The deck**, at the right end, shows the card back and how many cards are
  left. Its top card is drawn by dragging it into the hand, or by clicking the
  deck twice; hovered or focused, it says what that costs
  ("Draw · 1 action"). When Draw isn't offered (a test, a window, another
  rogue's turn) it rests dimmed, and pressing or dragging it does nothing, nor
  does its key.
- **Look**, a tab beside the deck and not on it, opens the list of the cards
  left in the deck, sorted by name, with a line saying that the order they
  will be drawn in is hidden. A rogue's deck is theirs to look through: a
  player watching a rogue they don't hold has no Look tab.
- **The discard pile**, at the left end, shows how many cards are in it;
  pressing it opens its list, newest first, unless a card that can be
  scrapped is held up: the press scraps it then. It's also where a card from hand
  is scrapped: put on it (see [Acting](#acting)).

One viewer lists either pile, over the map's free area: whose pile it is, how
many cards, how they're sorted, and each card in full. A choice about
the cards in a pile is answered in it (see
[Choosing from a pile](#choosing-from-a-pile)). Its
**Close** button closes it, as do back and pressing the pile again. What's in a
pile comes from the engine (`deckContents`, `discardPile`), so the client
never holds a deck's order to show.

**Moving the map.** The map goes exactly where the input puts it, at the
display's refresh rate. Nothing is eased, and nothing carries on after the
input stops: no smoothing and no momentum.

- **A drag** (mouse or one finger) keeps the map under the pointer, and leaves
  it where it's let go.
- **The wheel and a pinch** zoom about the pointer, or the point between the
  fingers, each notch at once.
- **WASD** pan for as long as they're held, and **+ and −** zoom about the
  middle of the map's free area. A gamepad's **right stick** pans and its **triggers**
  zoom. All of them go by time, so they're as fast at any frame rate.
- **Centring** is a jump, at once, to the middle of the map's free area: the
  map cursor moving to a room, and Show on map.

Nothing else moves the map: it's the player's (see [Principles](#principles)). When a
game first shows, the camera has to start somewhere: on the acting rogue's
room, at the zoom that shows that room and half of the rooms above and below
it (`openingZoom` in `view/geometry.ts`). The zoom follows the free area's
height, so every screen opens on that much of the map, and a free area too
narrow for a room and its corridors is fitted by its width. That happens once
for each game, so a turn, a
step the rules play, a resize, an undo or a reconnect leaves the map where the
player put it. When a rogue's turn begins, the map cursor goes to their room,
and the camera stays.

The camera's centre stays within the map, and the zoom within its limits.

A details card can't follow the map frame by frame, so it is put away when the
map starts to move.

How it's built: the camera lives in a small controller outside React
(`ui/camera.ts`), and every input reaches the map through it. While the map
moves, the controller writes the map layer's `transform` itself, once an
animation frame however many inputs arrived, and nothing renders in React.
When the map has been still for a moment, the UI store's `camera` is set to
match, which is what the rest of the app reads (a bug report);
the notches of one turn of the wheel, or a held key, cost one update. Rooms, links and pieces
sit in the map layer in world coordinates, and a room is drawn again only when
its own data changes (`MapRoom` in `view/MapView.tsx`). While the map moves,
the browser slides and scales the layer as it was last drawn, so text is a
little soft mid-zoom, and draws it sharp again at rest.

**Rooms.** A room is its location card on the map: 320 × 240, the 4:3 shape of
the engravings it shows. Its name, rules and actions sit at the top left, its
Defense and locks in its top-right corner, the pieces in it along the bottom,
each on a darkened edge, and its art fills the rest. Its type isn't shown: no decision needs it. Every room shows all of
this at every zoom, each part sized by how much it matters: the pieces and the
name largest, then the rules and actions, which are sized to be read at the
zoom a game opens at, without zooming in. Nothing appears or disappears with
zoom.

- **Art.** Every location card, front and back, has an art box, so every room
  shows the art of the side players can see: an old engraving, painting or
  photograph that is free to use (mostly Piranesi for Jailbreak and Doré for The
  Warrens), cropped to 4:3 and stored in grey (`apps/web/src/assets/location-art/`, named
  after the side's id, looked up by `view/cardArt.ts`; a test checks every side
  has one, and `sources.txt` there names each one). The look tints it
  (`--r-room-art-tint`): dark ink on a slate paper.
- **Face down**, a room shows its card's back: the back's art, much darker,
  under a faint lattice and an inset frame like a card back, with the back's
  name ("Passage", "Prison Cell") where a revealed room has its own, so nothing
  moves when it's revealed. Revealed, it turns over like a card: its back turns
  away and its face turns in, while the pieces in it stay standing (see
  [Motion](#motion)).
- **Text a room shows** is what its card says to a player, for as long as it's
  face up: its On Reveal, labelled as printed ("On Reveal: Place 1P locks on
  this location."), then its rules and actions. The engine puts it together
  (`locationText`), and the room, its own card and its label for screen readers
  all show that. The card's setup line ("Rogues start here") is
  for laying out a physical board, so it isn't shown.
- **Locks and Defense** sit in the room's top-right corner, readable with the
  whole map on screen: a padlock with the room's Defense on it, the number to
  beat to pick each lock, and a mark per lock growing to its left, six to a
  row, the rows centred on the padlock (up to eighteen, then the rest as a
  count). The padlock never moves. An unlocked room shows a dimmed shield with
  its Defense instead, since cards like Hail of Arrows still test against it,
  and a face-down room shows its Defense too. The number comes from the engine
  (`defenseAt`).
- **Rules and actions.** The card's rules, as printed. A room's own action
  (drawing a card in a Cell Block, facing the Trapped Hallway) is on the room,
  the one action that is, since only that room has it: a button with the
  action's name when it can be taken now, which one click takes, and otherwise
  a quiet pill that can still be read. What an enemy in the room or a danger
  attached to it lets a rogue do about it (pay a Street Tough to leave, cut the
  Razor Wire) is there too, one button for each kind; with several Street Toughs,
  the one to pay is then picked on the map. One that must be done several times to
  come to anything (subverting a boss) has a dot for each time, filled once done.
  Several buttons are smaller, and share
  lines where they fit.
- **A room's own card** shows when the pointer rests on its name and rules: the
  full card, with its locks and Defense as they stand, and under it what is
  attached to it and what keeps pieces in it. For a room the acting rogue stands
  next to and can't move to, for more than its locks, it says why (`cantMoveTo`).
- **While something is picked up** (see [Acting](#acting)), the rooms it can go
  to have a dashed ring, the one it is over a solid one, and the rest of the map
  goes back. A room the rogue's piece is kept from by something in play is
  chained, across its art and never over its name and rules.
- **Pieces** stand along the room's foot, rogues in from the left and enemies
  in from the right, with open floor between. Each is a token that says what
  is happening to it, each part sized by how much it matters; what is printed
  on its card and never changes is on its details card instead
  (`view/Piece.tsx`):
  - **A rogue's token** is their initial, dark, on a disc of their own colour
    with a thin light rim. A plate beneath has a pip per health point, red at
    2 or less. The acting rogue has a light halo and, above, a pip per action
    left. The dangers in front of them are a red badge at the disc's top right
    with the first one's icon, and a count for several. Hidden, the token empties to a dark disc
    with a thick dashed rim in their colour, the initial in it under a struck
    eye.
  - **An enemy's token** is its card's icon on the enemy colour, Varick's with
    a gold edge, over a plate with a pip per health point (two rows of half
    each past eight; never red, since an enemy's full health can be 2). Its
    marks say what it would do if the turns ended now. A white badge at its top
    left means it will move: its arrow points to the side of the room it leaves
    by. A red sword badge at its top right means it will attack: every rogue
    who isn't hidden in its room, or in the room it moves to. An enemy that
    moves and then attacks has both. Each mark goes once the threat phase has
    played what it stands for. The engine says both (`enemyForecast`), as it
    does for the round strip's counts, so they always agree; every mark stays on the token's own
    outline, so neighbours never cover each other.
  - **A piece a choice picks** has one ring in the focus colour round the whole
    of it, its marks, plate and actions included, edged dark to read on any
    art.

  Hovering a token shows its
  card beside the room (see [Panels and controls](#panels-and-controls)). An
  enemy's is its card, large: its Defense, Awareness, Damage, its health now
  (red when it's hurt) and its rules, and under it whom it sees and what it
  does next, with "N of these here" for a stacked token. A rogue's is the card their frame shows. Hover is the mouse's: the
  cursor doesn't reach a token, and a rogue's card is also on their frame in
  the strip. Pieces stand 46 apart, 40 when there are more than five. When more
  than seven share a room, identical enemies (same card, same damage, same marks) share one
  token with a count at its bottom-right corner; past that, the pieces spread
  evenly across the room and touch. No piece ever leaves the room.
- **What a partner holds over a room** is a ring round it, in their rogue's
  colour, with that rogue's token standing on it, above the room: a card, a
  basic action or their piece that they have picked up and brought over the
  room or an enemy in it. It never gets in the way: it covers no room, lets the
  pointer through and has no card. Who plays the rogue is on the rogue's own
  card. Where a partner's pointer merely is shows nothing, and is never sent to
  the others.
- **An attached card** (Grasping Shadows) is a danger to anyone in the room: a
  haze in its colour creeps in from the room's edges and its icon sits in a
  column under the padlock, one per copy. Hovering an icon shows its card; its
  name and rules are also under the room's own card and in its label for screen readers.
- **A room pieces can't leave** (Lure, or Grav while hidden) has an anchor at the
  top of that same column. Hovering it shows what keeps them there, Lure's card or
  Grav's own, and whom it keeps (`roomNotes`), which the room's own card and its label say too. The rogue it keeps
  has the same anchor on their frame and plate.

**Phones in landscape** (under 500px tall). The HUD shrinks: the strip is
lower and scrolls sideways, and the "now" box is as tall as the window leaves it.

**Ultra-wide (21:9 and wider).** The map is centred in its free area, with its
pan limits set so it can't drift off-screen. Edge HUD stays at the edges, and
the band's row stays within a centred 16:9 area so the eye doesn't travel too
far.

## Input

The game is played with a keyboard and mouse, which a player at a computer
always has together: the two are one way to play, and neither has to reach
everything by itself. Controllers aren't supported: they aren't the priority,
though the game should support them one day, as it should phones and their
touch screens. A controller player has only the controller, so it will have to
reach everything alone. The gamepad and touch controls below are left as they
were, and are neither checked nor developed.

Every device shares one set of intents: point at or select something, confirm,
back, open the game menu, pan, zoom, end turn, hold the turn. Button hints always show the
device that was used last.

| Intent | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Point at a location or enemy | Hover; arrow keys move a cursor over the rooms | — | D-pad or left stick moves a cursor |
| Point at something in the band | Hover; Q and E step along it, left to right: the discard pile, the cards in play (with the rogue's ability when it's lit), the basic actions that can be taken, the hand, the deck, its Look tab | — | LB and RB step along it |
| Attack, pick a lock, sneak | Drag the action onto its target, or click it and then the target, or click it again when there is only one; 1, 2 and 3 | — | A on it |
| Move | Drag the rogue's piece to a room, or click it and then the room; Enter on the room, twice | — | A on the room, twice |
| Take a room's own action | Click it on the room; Enter on the room | Tap it | A on the room |
| Aim what is held up | Click its target; arrow keys, then Enter | — | D-pad, then A |
| Put back what is held up | Backspace, Esc, or click the map or another thing that can be picked up | — | B |
| A rogue's menu (open or close) | Click their frame in the round strip | Tap their frame | — |
| Bring another rogue the player holds on screen | `[` and `]` step through them; Switch in their menu | Switch in their menu | Select + LB and Select + RB |
| Move through a menu | Arrow keys | Tap | D-pad or left stick |
| Confirm | Click, Enter | Tap | A |
| Back, close a menu or a pile's list | Backspace, or click any empty part of the map | Tap the map | B |
| Game menu (open or close) | Esc | Tap the menu button at the strip's left end | Select (Back, View), on release, unless LB, RB or Start was pressed while it was held |
| Pan | Drag, or hold WASD | One-finger drag | Right stick |
| Zoom | Wheel, + and − | Pinch | Triggers |
| Play a card, use an item, add a boost | Drag it where it goes, or click it and then its target, or click it again when there is only one; Enter on it, twice | — | A on it, twice |
| Scrap a card from hand | Drag it onto the discard pile, or click it and then the pile; Enter on it, the arrow keys to the pile, then Enter | Drag it onto the discard pile | — |
| Mark a card of the opening hand, or unmark it | Click it; Enter on it | Tap it | A on it |
| Replace the cards marked, or keep the hand | The Replace button (Enter while no card is under the cursor) | Replace button | A on the Replace button |
| Roll a test | Enter, whatever is focused, or the Roll button | Roll button | A, or the Roll button |
| Back out of an action, until it is final | Backspace, or the Back button | Back button | B, or the Back button |
| Pass a window | The Pass button (Enter while it's focused) | Pass button | A on the Pass button |
| Move everyone on from a step that waits, for the player who leads it | The Continue button, or Enter | Continue button | A, or the Continue button |
| Draw | Drag the deck's top card into the hand, or click the deck twice; R twice; Enter on the deck, twice | — | X; A on the deck, twice |
| Look through the deck | Click its Look tab; Enter on it | Tap its Look tab | A on it |
| Look through the discard pile | Click the pile; Enter on it | Tap the pile | A on it |
| Scroll a pile's list | Wheel; up and down | Drag | D-pad or left stick, up and down |
| End turn | Space, or End turn on the plate; again, with something left to do | End turn on the plate | Start |
| Hold the turn | H, or Hold on the plate | Hold on the plate | L3 |
| Log (open or close) | L, or click its button under the round | Tap its button | Y |
| Objectives (open or close) | O, or click their summary under the round | Tap the summary | — |
| Debug menu | `~` | Long press on the menu button | Select + Start |

The mouse plays with its left button alone. The right button is the
browser's, and opens its menu: no part of the game answers it, and giving it a use is a decision
for the whole game, not one control.

Each action has one control on screen, and a key or button that reaches it:
the deck draws, and R and X press it; the basic actions are in the band, and 1,
2 and 3 press them; End turn is on the plate, and Space and Start press it; Hold
is beside it until the rogue does something, and H and L3 press it; the log's button
opens and closes it, and L and Y press it; the objectives' summary does the
same for them, and O presses it. A key whose control isn't offered
now does nothing: R during a test, Space during a window. The band's controls
are the rogue on screen's, and so are their keys: a player who holds two rogues
and has brought up the one whose turn it isn't sees that rogue's deck, actions
and End turn dimmed, and neither a click nor a key acts for the other. To act,
they switch back.

The cursor steps along the band as one row (Q and E, LB and RB), round and
round. From the map it steps onto the hand first: its first card going right,
its last going left. On the band, left and right step along it too, up goes
back to the map, and down from the map's lowest room steps onto the band.

The game menu has no button with a keyboard, mouse or gamepad: Esc (Select on a
gamepad) opens it, as in most games. A touch screen has no such key, so there
a button at the strip's left end opens it.

Esc means the game menu, whatever else is open: it never closes a menu, a panel
or a prompt. The one thing it does first is put back what is held up, or take
back End turn's question. Typing in a text field never triggers a
game key, except Esc (and `~` in the debug panel's fields).

The arrow keys and the d-pad move the map cursor to the nearest room in that
direction, whether or not it connects to the room the cursor is on: the cursor
navigates the screen, it doesn't follow the map's connections.

Back never passes a window or skips a choice: passing is a button of its own, so
it never happens by accident. While a window, test or choice waits, back only
takes the cursor off the band. The one
exception is an action the player is still building up to on their turn, which
they can back out of whatever it is asking (see
[rules.md](rules.md#backing-out)): off the cards, back backs out of it, as the
box's Back does. Up and down
(the d-pad) step through what can answer it, the "now" box's buttons and the
things a choice rings on the map alike, and confirm picks the one highlighted;
a card answer is reached along the band (Q and E, LB and RB). A pile's list
can be opened whatever is waiting, since it only shows things.

## Cards in hand

The engine knows at every moment which cards can be played; the hand shows it,
so a player never has to guess.

To a player a card has three states: it can be used now, it can't, or it could be
but for something in play that stops it. The last is for the special and
unexpected: with what stops it gone, the card could be used this instant.
Lockpicks on your turn, with a lock in reach and Varick beside you, are stopped;
on another rogue's turn they just can't be used.

- **Ready:** it can be used now. It is plain: a hand with nothing special about
  it is a hand that can be played.
- **Not now:** a Fast card waiting for its moment, or a card that can't be played
  for an ordinary reason. It is dimmed. A player who wonders
  why hovers or focuses it, and the reason shows beside its card, in one plain line:
  "Waits for an attack", "Needs 2 gear", "No wounded rogue here",
  "Not your turn". The same words are the card's description for screen readers.
  A waiting card becomes ready when its moment comes.
- **Stopped:** it is chained, two chains crossed over its art, with its colours
  as they are: the card is fine, and something holds it. Its full card says what
  in a red box ("Varick stops lock picks", "Lure
  keeps you here", "Can't be hidden here"), and the engine
  gives the enemy, card or room itself, so it can be pointed at. A basic action
  is stopped the same way, chained from corner to corner with its name over the chains, and so are the rooms the
  rogue's piece can't be moved to.
- **Picked up:** the one card that glows, its edge lit from within. Only what the
  player has chosen does, so it never reads as "can be played".

The states come from the engine (`cardStates`, see
[tech-stack.md](tech-stack.md#engine-design)) as structured data (for example
`notEnoughGear {need 2, have 1}`, `conditionNotMet`, `notYourTurn`,
`noActionsLeft`, `stopped {by Varick}`, waiting for
`{beforeTest, "an attack"}`), each with its two lines already worded; the client only shows them. They're also the card's
description for screen readers. **Detail mode**, a toggle in the debug menu
(off at every page load), shows the detail line instead of the plain one
wherever a reason appears. It's worded the way the rules and the engine see it,
for the designer and the engineer: "First Aid targets a Rogue at your location
(B1) who is damaged or injured. Spider: 8/8 health, no injuries. Lydia is at
C2."

**Cards in play** are in the same row, left of the actions, with the same mini
as in hand. They have no cost: it's paid. In its place, along the top from the
left, is a bar with a segment per use, the spent ones dark: uses are an item's
health, and health is a bar everywhere. The full card says it in words too
("3 of 4 uses"). An exhausted item is dimmed, with a circular arrow at the right
of its type. Injuries on the rogue are there
too. They take the same states, from the engine's states for their abilities. A
rogue whose own ability is used in play (Falo) has it there too, in the first
place: a mini card with their token for its art and "Ability" for its type,
which shows the rogue's card when hovered or focused. It keeps that place
whatever comes and goes.

## Odds

**Odds are shown in one place: the roll's own row in the "now" box.** Nothing
on the map, on a card or on a button, the box's own included, has a chance on
it. To explore, a player points: while the
pointer, or the keyboard's cursor, is on something a click would choose, the box
shows the roll that would come of it, before anything is committed to. Moving
away brings back what the box showed.

What is pointed at is the option a click there would choose
(`weighedOption`, `ui/weighing.ts`): a room's
own action, a card in hand or in play, a rogue's ability, the room, the enemy or
the button that answers a choice. While something is picked up, it is what
putting it down would do: on the place it is over, or on the only place it can
go. The pointer and the
cursor count alike, whichever was used last. Something that rolls nothing
changes nothing in the box.

| When | What the box shows |
|---|---|
| On a turn | The roll it would be: whose, what for, what they add, **Need 8** and the chance, with the enemy's card beside the box when it is against one. A card pointed at in hand is shown there and not a second time beside the box. No dice and nothing to press |
| What the last action came to rests in the box | The same, covering what rests, which is back when the pointer moves away. A pointer that hasn't moved since it came in shows nothing, so it never covers something nobody has read |
| It would ask something first | One roll, when every answer comes to the same; otherwise a line for each answer, up to six ("Mind · Need 9 · 42%"). Nothing, when an answer rolls nothing: then only the answers can say |
| A choice is asked | The roll of the answer pointed at, with the choice's own buttons where they were, and still the card that asks |
| A roll waits, on what would help it | The roll stays, with one more line, in the colour of what is only considered, for what would be added ("Skillful +3"), and the chance as "72% → 97%". What else it adds is said with it ("72% → 83%, +1 lock") |
| A failed roll can still be answered | The same, and what it would come to: "Succeeds", or "Fails, damage 2 → 1" |
| Steps are being shown | Nothing: the box isn't the player's to change |

A roll only considered is told from one being made at a glance: the box's light
edge goes quiet and it has no Roll. It fades in, since nothing in the
game has changed, and a short linger (`NowPanel.tsx`) carries it across the gap
from one card to the next. The thing's details card opens beside it as ever,
clear of the box, and says nothing of odds.

**What a partner weighs is theirs.** Neither the box nor the map shows it, and
it never leaves their screen. Only a room or an enemy they hold something over
is marked, where it is (`net/attention.ts`).

**The box's own buttons say only the answer**: Mind and Might, Roll, Pass.
Pointing at one, or moving to it with the keyboard, shows its roll in the row
over it, Pass included when passing leads to a roll, and the buttons stay where
they are. Pointing at End turn shows the roll an injury asks for as the turn
ends.

**A proposal never tells what a player couldn't know.** Moving into a face-down
room, or anything that draws a card, has none. The rolls are the engine's
(`optionPreviews`, see [tech-stack.md](tech-stack.md#engine-design)); the
client words them (`game/odds.ts`) and lays them out (`view/proposal.ts`).

**For screen readers**, a room or an enemy that answers a choice says its roll
in its name ("Shiv: 2d6 + 5 against 8, 97%"), and a card's description says its roll while it is pointed at or has
the focus. The box announces what is being weighed, politely, once the player has
rested on it for half a second.

## Acting

A player picks up what they act with and puts it where it goes (`ui/acting.ts`,
`input/useTaking.ts`). What can be picked up is a card, one of the basic
actions, the acting rogue's own piece, Falo's ability and the deck's top card;
where each can go comes from the engine's options.

| Picked up | Goes to |
|---|---|
| Attack | An enemy in the room |
| Pick lock | The rogue's room, or one next to it, with a lock |
| Sneak | The rogue's own room |
| The rogue's piece | A room they can move to |
| An item or ally from the hand | The cards in play |
| An event, or an item in play | The room or the enemy it is about; each of them, when it asks which. The map, anywhere, when it isn't about one |
| A card or an ability that answers a roll or a window | The "now" box, which asks |
| A card from the hand, to scrap it | The discard pile |
| The deck's top card | The hand |

- **A dashed edge says "it goes here", and nothing else has one while a thing is
  held.** So there is one, unless there really is a choice: a room for each it
  can move to. The ring of the room a roll happens in goes meanwhile. While the
  card has anywhere else to go, the discard pile only says what scrapping gives,
  and gets its ring once the card is over it.
- **Dragged**, it goes with the pointer, the places it can go are lit, and
  letting go over one does it: dragging a thing onto its target is the
  confirmation. Let go anywhere else, it springs back.
- **Clicked**, it is held up where it is, glowing, with the same places lit.
  A click on one of them does it. When there is only one thing it can do, a
  second click on the thing itself does it too, never for the rogue's piece,
  whose room is always chosen on the map. A click anywhere else on the map, or on
  another thing that can be picked up, Backspace or Esc puts it back, and so does
  bringing another rogue on screen. No words say what to press: the thing stands up with a lit
  edge, and the place it goes has a dashed one.
- **With the keyboard**, Enter on a thing is a click on it. The arrow keys aim at
  the places in turn, those on the map by where they lie, and Enter does it.
- **Nothing is chosen until it is put down.** Until then the "now" box shows what
  it would roll (see [Odds](#odds)). A card that asks which room or enemy is
  answered by where it is put, and asks nothing more.
- **Scrapping** is putting a card on the discard pile, dragged there or held up
  and then the pile clicked, which scraps it and doesn't open the pile's list.
  It has no button and no key of its own, and it is the one place that never
  counts as the only one, so a second click on the card never scraps it. While a
  card that can be scrapped is held, the pile says what that does,
  "Scrap · +2 gear · 1 action"; one dragged over the pile covers it, and carries
  those words beside it. Drawing
  is worded the same way, "Draw · 1 action".
- **A card that can't be played but can be scrapped** is picked up like any
  other, and the discard pile has the dashed edge, as the one place it can go.
  Why it can't be played stays beside the card while it is pointed at.
- **A card that can't be used at all refuses**: clicked or dragged, it gives a
  small shake and shows its reason beside it for a
  moment ("Needs 2 gear", "Waits for an attack"), and nothing else happens. The
  rogue's piece can still be picked up when something keeps it where it is: the
  rooms next door are chained then, which is the answer.
- **What the game asks for takes one click.** A choice that picks a card (which
  card to discard, which item to lose) lights those cards up where they are,
  even when it's a single card, and clicking one, or Enter on it, answers. The
  "now" box shows the question, with no button for those answers. A room or an enemy a choice picks is the same,
  and so is a card of the opening hand to mark. A room's own action is a button
  on the room.

A card played goes where it went, and one drawn comes from the
deck, turning over on the way (see [Motion](#motion)); one dragged travels
from where it was let go.

**Card feel.** Cards feel like physical things in the hand: the one pointed at
stands up out of the fan to be read, a dragged one trails the pointer and leans the
way it is pulled, a played one is held up for everyone and then put down, and
one let go where it can't go springs back.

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

## The "now" box

One box, at the right just above the band, for what is being resolved: a roll,
a chance to respond, a choice, a threat, a step of the rules' own
(`view/Now.tsx`). There are only ever two things: the box, and at its left,
outside it, the card the moment is about. Each has one place and one size
whatever it shows, 264 × 370px and 200 × 280px. With nothing to say, both are
gone.

**The card comes first, and the dice come first.** A card is seen by itself for
a moment before the box says anything of it, and dice are seen lying still
before any number is put on them. A player learns what a thing is from the card,
as at a table, and the game's own information comes after.

**What is already on screen isn't said.** The card says what it does, the map
where things are, the plate what a rogue has left, the strip whose turn it is.
So the box has no card text, no reasons and no instructions, and what is left is
figures and a few words: "−1 health", "+2 locks". Its parts, from the
top:

- **Whose moment it is**: their token and name on a bar in their colour, and
  beside it what they are rolling for ("Pick a lock", "Lockpicks") when the card
  doesn't say it.
- **What is asked or rolled**: a choice's question, the damage about to land, or
  the roll (see [A roll](#a-roll)).
- **What came of it**, in figures (`game/figures.ts`): "−2 health", "−1 lock",
  "Died". When it was more than one rogue's, each is named: "Lydia −2 health".
- **The actions**, at its bottom right, the default one (what Enter picks)
  rightmost: Roll, Back, Pass, a choice's answers, Continue. A choice with more
  answers than fit scrolls there, so the default answer is always in view.

**The card** is the one that asks for what is happening, or that it is up
against: the threat being resolved, the event or the item that asks a
question, the Spell whose price is rolled for, the enemy attacked or attacking,
the card the Alarm brought in. A room is never shown as a card: it is on the
map. Any other card a rogue uses for a roll is named in the sum.
It lets the pointer through, so a room partly under it can still be pointed at
and clicked.

One function fills the box from a scene (`nowData`), and from nothing else, so
whatever can make a scene can fill it: the live game, an example, a game shown
part-way through an automatic step. Every number in it comes from the engine
(`testStatus`, the log); the client adds nothing up. It shows, in this order of
precedence:

- **A step the rules played on their own** (see
  [The rules' own steps](#the-rules-own-steps)). On a step that waits, the player
  who leads it has one action, **Continue**. Anyone else has nothing to press, and
  sees **Waiting for Spider** only when the box isn't already Spider's. When
  nobody holds Spider, everyone sees it whoever's the box is, with **No player**
  after his name, marked as on [his frame](#a-rogues-frame). So does a roll, a
  window or a choice that is his to answer.
- **The opening hands** (see [The opening hands](#the-opening-hands)).
- **A test**, with **Roll** and its key. The cards that can boost it are the ones
  that aren't dimmed, in hand and in play, a rogue's own ability among them. The
  box has no buttons for them. What a success
  would settle for good is said, "Kills it" or "Opens" (`wouldSettle`), and what
  is added to what it does ("+1 damage", "+1 lock"). **Back** sits to the left of
  Roll (see [Backing out](#backing-out)).
- **A window**: the threat just drawn, the roll that can still be answered, or
  the damage about to land ("1 damage"), and **Pass**. Its responses are the
  cards that aren't dimmed. A failed roll reads **Failure** while a card can still change
  it, and turns to **Success** if one does. When another rogue the player holds
  can respond too, the box names them ("Lydia can respond"), and choosing that
  brings their cards on screen. The rogue asked first is on screen (the tester,
  or the active rogue), and once they pass the next one is.
- **A choice** ("Treat whom?", "Pick a lock where?") waits for the player to
  answer it even when there is only one answer: the one room is ringed, the one
  card lit. A new player learns from it what the card does, and a player who
  knows the game can count on the same action always taking the same steps. With
  no answer at all there is no choice, and no step. An answer that's a card, a
  room or an enemy is chosen on that thing and has no button: a room or an enemy
  is ringed on the map and clicking it answers; a card lights up where it is (see
  [Acting](#acting)). A rogue is picked with a button, their token
  and name; their token on the map doesn't answer. Answers with nothing to click
  ("Yes", "Gain 4 gear", "Mind") are buttons too, and so is an injury First Aid
  can treat: it lies in front of a rogue who may not be the one on screen. A
  choice about the cards in a pile is answered in that pile's list (see
  [Choosing from a pile](#choosing-from-a-pile)).
- **What rests on a turn that goes on** (see [What rests](#what-rests)).
- **A turn** with nothing waiting has no box: what is left of it, End turn and Hold
  are on the rogue's plate.

**Another player's moment** uses the same box, when they roll or draw a
threat: the same card and the same roll, with nothing to press. Before the
dice it also lists what they could still add from the cards they have in play and
their own ability, each with what it would make of the chance; a card in their
hand is theirs to know. While they only take their turn, there is no box.

The room where a test or window happens, or where the step on screen
happened, has a dashed ring on the map, except while something is held.

### A roll

A roll is counted out in the order a player at a table would (`view/Roll.tsx`,
`game/rollPlay.ts`): the dice, what they come to, each thing added to them, and
only then how it came out.

- **Before the dice**: their two places, empty; a line for each thing the rogue
  adds, by name with its number; **Need 8**; and, quietly, the chance.
- **The dice** are thrown over everything on screen, roll to their places in the
  box, and lie there a moment by themselves. They are drawn flat, with no
  perspective (`view/Dice.tsx`, `view/diceThrow.ts`; what a die looks like is
  `view/diceArt.ts`).
- **Their sum** appears beside them, and as the first stretch of a track under
  the lines, which has a mark at what is needed.
- **Each thing added goes on in turn**: its line lights, the track grows by it and
  the total under it goes up. With many, each goes quicker, so seven take little
  longer than three.
- **The outcome**, last: a badge that says **Success** or **Failure** and nothing
  more, in green or red. The badge is all that has the colour: the box doesn't
  light up with it.

**Every line names where its number came from**: the tester's stat
("Dexterity"), or the card or ability that gave it ("Lockpicks", "Falo's
ability"). A bonus that lasts the round names its card on every test it adds to
("Masterstroke"), and two cards are two lines. A second stat says the card that
adds it ("Might (Crowbar)"). The engine names them (`testStatus`,
`resolvedTestTerms`), so the "now" box and the log say the same;
`rollSources.test.ts` tries every card and ability. With many lines each is less
tall, so seven fit and the box never grows.

A card that changes a roll already made (All According to Plan) is one more line,
which goes onto the total as the others did, and the outcome changes after it.

### Backing out

Nothing the player clicks on their turn traps them. While an action is still
being built up to (which room, which enemy, which stat, which cards, the roll),
the box has **Back** at the left of its buttons, on every question alike: a plain
button with its key, quieter than the main one. It returns the game, in one
press, to the turn as it was before the action was chosen. The engine says when
it is there (see [rules.md](rules.md#backing-out)): once a die is rolled, a card
drawn or a room turned over, it is gone. A partner watching sees no Back: it's
for whoever plays the acting rogue.

### What is held

Until then the action has cost nothing yet, and the screen says so. What it will
cost is **held**: shown where it is, still the rogue's, with a mark of its own
that never relies on colour.

- **An action** is a pip that is a ring round a dot, between the full pip of one
  left and the empty ring of one spent: on the plate, in the rogue's frame in the
  round strip and over their token.
- **Gear** keeps its number, with what is held beside it in a dashed tag:
  **5** and **−1**.
- **An item in play** used for it isn't dimmed. Its face has a dashed outline;
  the use it spends is an outlined segment of its bar, and the circular arrow has
  a dashed ring if it will be exhausted.
- **A card played for it**, the event itself or a boost, is beside the box, with a
  dashed outline, or a line of the roll, with a dashed line under its name.

A dashed edge means held wherever a tag or an outline says it. When the roll, or
whatever else makes the action final, comes, all of it is spent together: the
pip empties, the gear drops, the card loses its dashes. Backed out of, it
all comes back the same way. Every player sees the same.

### Where a played card is

A card is in one place at a time. For as long as the "now" box has one, beside it
or on a line of its roll, it isn't in the discard pile, its count or its list; it
goes there when the box is done with it (`cardsInBox` in `game/held.ts`):

- **A card on a roll** (a boost, a Spell, Chokehold) stays through the dice and
  their outcome, and goes as the result comes to rest or gives way to something
  else. What rests keeps its numbers and the names beside them, as a record,
  with no card beside it.
- **A card that asks a question** stays until its last one is answered:
  Chokehold's "Spare Imperial Guard?" comes after its roll, so it goes after that.
- **A card that sends its rogue into a room** (Quick) goes as they set off. What
  the room then asks is the room's.
- **A card with something still to do later** is in the pile meanwhile, where it
  can be looked up or shuffled back. Transmutation comes out of the pile to its
  place beside the box for its roll at the end of the turn, and goes back after.

#### Whisper's diamond

The action Whisper has for an event is a pip like the others, last in their row,
but a diamond where they are round: full while it is left, a diamond round a dot
while held, an empty diamond once spent. Its shape says that it isn't one more
of the same. A card it can't pay for
says so when it is refused: "The action left is for an event".

### Choosing from a pile

Cool Head shuffles cards of a discard pile back into their deck, and Holding
Cells lets a rogue take an item from their own deck. The question is about the
pile, so the pile's list opens with it, over the map and clear of the "now"
box, and is where it's answered. The cards that can be picked are ringed, and
the rest are dimmed.

- **One card** (Holding Cells' item): clicking it answers. "Gain 4 gear" is a button in the box, as ever.
- **Several cards** (Cool Head, up to three): clicking a card marks it, and
  again takes the mark off, as in an opening hand. A marked card is dimmed under
  the same round badge, with a tick: it's chosen. Once as
  many are marked as the card takes, the rest are dimmed. The box's main
  button answers with them all at once and counts them, **Shuffle back: 2**,
  or **Shuffle none back** when none is marked.
- **Whose pile:** Cool Head asks "Whose discard pile?" first, answered with a
  rogue's button; then the list is that rogue's, whoever is on screen.
- **The list is still the player's to close**, to look at the map: its Close,
  or the pile itself. The back key closes it too, except while the question can
  be backed out of: then the key is the box's Back, as on any
  question, the list closes with the action, and its Close shows no key. The question waits, the marks stay, and the pile
  (the deck's Look tab, for the deck) is ringed: pressing it opens the list
  again. While the question waits, that is the list it opens, another rogue's
  included. Answering closes it.
- **A partner** sees the question in the box, with nothing to press and no
  list opened for them.

### The opening hands

A game opens on the opening hands: round 1's first step, where Refresh is in
every other round. Each rogue may replace any of the five cards they were
dealt, once. Every rogue's hand is settled at the same time, each by whoever
holds that rogue, and the first turn begins when all are.

- **The cards are marked where they are**, in the band's hand. Every card of
  the hand is lit; clicking one marks it to be replaced, and clicking it again
  takes the mark off. A marked card sinks back, dimmed, under a round badge
  with two arrows, and says "Marked: it will be replaced" when hovered or
  focused. Marks are only marks: nothing is sent until Replace, and nobody
  else sees them.
- **The "now" box asks the question**: **Choose cards to replace**, under the
  rogue's name.
- **One button answers**, the box's main one: **Replace: 2**, counting the
  cards marked, and **Keep hand** when none is. There is no other way to
  settle a hand, and no time limit.
- **What Replace does is shown**, in the rules' order: a card comes from the
  deck to each place, the marked cards go to the deck, and the deck shakes as
  it's shuffled. The new cards are then raised and outlined among the dimmed
  ones that were kept. A player with another hand still to
  settle, which would take its place, is shown this as a step ("2 new cards"), and
  **Continue** goes on to that hand. The hands are settled all at once, so
  nobody leads here and this waits on no other screen. A hand that was kept has
  no such step.
- **The phase's details card counts** those still choosing
  ("1 choosing"), and once all are ready says how it went ("2 cards replaced",
  "Hands kept").
- **A player who holds several rogues** settles them one at a time. The box
  names the others still to do ("Lydia is still choosing"), which brings that
  hand on screen; once one is settled the next comes on by itself.
- **A player whose rogues are all ready**, or who is watching, sees who the
  game is waiting for ("Waiting for Lydia"). Another player's replacement is no step on this screen:
  that count goes down and the log says how many cards they replaced,
  never which.

### The rules' own steps

Between one decision and the next the rules often do several things on their
own: a roll landing, the end of the player phase, every
enemy moving and attacking, the Alarm rising, each rogue's threat card, the
next round's Refresh. The screen plays them one at a time, in order. While a
step is shown, the whole screen is the game as it stood at that step: the map, the round strip (its phase lit),
the rogues' health, the cards, and the log up to there. Nothing can be played
until the screen has caught up, and then the "now" box shows whatever the game
is asking. A step that the map, the strip or a plate shows in full has no box:
an enemy moving, the Alarm rising, a Refresh that only gives. A card looked at meanwhile says so: "Something is still happening",
or which phase it is.

| What happens | Waits? | Who leads |
|---|---|---|
| An enemy moves or attacks, in the threat phase or as a rogue leaves its room, whatever it does | No | |
| A card already read takes effect again (Grasping Shadows), Refresh | No | |
| The Alarm rises, to a threshold or not | No | |
| A roll lands | No | |
| A rogue draws a threat | Yes | Whoever drew it |
| The Alarm reaches a threshold that does something (Varick at 10) | Yes | On a turn, the rogue whose turn it is; in the threat phase, whoever drew the threat that raised it, or else the rogue who draws the round's first |
| A rogue dies | Yes | That rogue |
| A roll comes to something, or a room's On Reveal does | It rests, if that rogue's turn goes on; before anything else that is asked, or a threshold it brought the Alarm to, it passes; otherwise yes | Whoever rolled, or walked in |

A step **passes** by itself, once its motion has played and then a moment more:
about two seconds when there is something to read (2.8 when it hurt someone), one
when there isn't:

- the dice of any roll, a partner's too: the step is their motion alone, and
  passes the moment that ends. Nothing the roll did shows yet, and no card is lit
  to answer it;
- a roll's result, when something else is asked straight after it: the choice it
  led to (Chokehold asking whether to spare the enemy it defeated, a chance to
  Dodge what an attack back would do), or the next rogue's turn (Spider's Sprained
  Ankle, tested as his turn ended); and when the roll brought the Alarm to a
  threshold, which has the step after it (Knock, failed at Alarm 9). A threat's
  roll waits even then, since it is the one step that card has;
- an enemy moves, one step for each enemy that does, or none does: the map shows
  it. Enemies that something holds back are named in the first of these steps, or
  in the one in which no enemy moves, with why, since the map can't show it
  ("Imperial Guard stays", "Grav keeps it out of Cell Block A while hidden."), and
  that one stays a little longer to be read;
- an enemy attacks, one step for each attack, seen on the map (see
  [Where it happens](#the-rules-own-steps) below), with the enemy's card beside
  the box and what it did ("−1 health"), or none does;
- an enemy attacks a rogue who moves out of its room, on that rogue's turn: one
  step for each attack, with the rogue still in the room they are leaving, and
  then the move. It passes like any attack, since the player chose to leave. If
  it kills them, that is told next and waits for them, and there is no move;
- a danger in play hurts a rogue for what they did on their turn (Razor Wire as
  they leave, Best Served Cold on a second move): the same, with the danger's
  card beside the box. One set off by a roll or a threat is told with it, by
  name: "Dig Two Graves: −2 health";
- the Alarm rises, which the strip shows. What a threshold does is said nowhere
  until the Alarm reaches it, and the rise that reaches one leaves it to the step
  that follows;
- a card attached to a room takes effect at the end of the player phase: the
  card (Grasping Shadows), and whom it hurt ("Spider −2 health"). With none, the
  end of the player phase is no step at all;
- Refresh, during which the card each rogue drew travels from their deck to their
  hand. A rogue with no card left to draw took damage, which the box says.

A step **waits**, with no time limit, when it is new or has to be read, and
nobody can act until it is over:

- a threat card has been resolved: the card, and what it did ("+2 locks"). A
  guard is only its card, since the map shows where it landed. A card that asked
  for a roll shows as that test's result. If the card asks something after the
  roll (Hail of Arrows, then a chance to Dodge), the card's own step says what
  came of it. Every threat card is shown, whether or not anyone could answer
  it. The one that doesn't wait is a card that ended with an answer its rogue
  picked (Encumbered, "Discard which item?"): they have read it and chose what it
  did, so that step passes by itself, for the others to see what was chosen;
- the Alarm reached a threshold that did something, right after the step in which
  it rose, whatever raised it (the round, a failed roll, a threat, an attack):
  "Alarm 10", the threshold's text, and the card it brought into play
  when it brought one. When it kills every rogue still in the scenario, the first
  of them leads it. A threshold that did nothing has no step;
- a rogue died, by itself after whatever killed them. When a roll or a threat
  that waits for that same rogue killed them, one press covers both. The last
  rogue's death is shown this way too, and only its **Continue** brings the game
  over;
- a roll was resolved, or a room's On Reveal did something, and the game asks
  nobody anything next (Sprained Ankle's test at the end of the round's last
  turn), or it brought a death.

The engine says where each step ends and what happened in it (see
[tech-stack.md](tech-stack.md#engine-design)); `game/steps.ts` says which
steps wait, who leads them and what rests, and the "now" box says them
(`stepNow` in `view/Now.tsx`).

**The threat deck** is on screen only while threats are drawn
(`view/ThreatDeck.tsx`): it comes on, face down, as the round reaches
Draw threats, and goes as it leaves. Each rogue's card is pulled from it to the
card's place beside the box, turning over on the way, and between draws the deck
is tucked behind that card with its edge showing. It has no count and nothing to
open: what is in it, and how much is left, isn't the players' to know.

**Who leads is a rogue, and whoever holds that rogue presses.** A player with
several rogues leads for each of them, and a player with every rogue leads
throughout. On a turn it is the acting rogue; between turns, for what belongs to
nobody else, the first rogue in seat order still in the game, who draws the
first threat and takes the first turn. If the player who leads is away, the
game waits for them, or for anyone who takes that rogue's seat, and the box says
that the rogue has no player.

**One control moves on from a step that waits**: **Continue**, at the box's
bottom right, where the default action always is (Enter, or A on a gamepad).
Only its leader has it. A step that passes has no button, and no key does
anything to it: seeing Continue always means the game is waiting for you, and
nothing you reach for is ever gone by the time you press it. A press while the
step's motion is still playing brings the motion to its end at once and goes no
further, so a card is always seen to land before it can be moved on from, and a
second press of a double click never moves on from a step nobody saw. It can
never answer a prompt by accident either: a held key does nothing, and for a
third of a second after the last step a press does nothing, so one press too
many doesn't roll a test or pass a window. Back doesn't move on.

**Every screen in a room is at the same step.** The leader's press moves them
all, and so does anyone's next command: whoever made it had been through
everything before it. A step that passes does so on each screen's own timer, so
screens can be a moment apart until the next press or command brings them
together. A player who joins, or comes back, is at the step still waiting, or at the game as it stands.

**Where it happens.** The step's room has the dashed ring. The map stays where
the player has it, whether or not that room is in view. What changed moves
there (see [Motion](#motion)): a piece that changes rooms is carried, an enemy
attacking lunges at the rogue it attacks and the blow lands on their token.
For as long as an attack is on screen, its step or a window on the damage it
would do (Dodge), the enemy attacking is ringed in the danger colour and raised
above the others, and the rogue it attacks has a dashed ring: two identical
enemies in one room are never one token while one of them attacks, so it is
plain which. When the attack's room is out of the map's free area, a marker on
the free area's edge, on the side the room is, shows the attacker, the rogue
and the damage; pressing it centres the map there, as Show on map does
(`view/AttackMarker.tsx`).

### What rests

What an action came to never stands between a player and what they can do. When
a roll is resolved, or a room's On Reveal did something the map doesn't show, and
that rogue's turn goes on, it **rests** in the "now" box, on every screen, with
nothing to press: nobody closes it or puts it away, and it is
replaced by whatever happens next. Spider walks into Sudden Portcullis, reads
"+2 locks", and picks one: there is nothing to press in between. A guard that
came in is on the map, so that room says nothing, and one with no On Reveal just
turns over.

Something being weighed covers it (see [Odds](#odds)), and it comes back.
`playback` (`game/steps.ts`) says what rests.

## Motion

Whatever the game changes moves on screen from where it was to where it is,
so a player watching follows it as it happens: the screen never jumps to a new
state. Each motion says something, and none is needed to understand it: the
screen underneath is already the new state, and the "now" box and the log say
the same in words.

One layer does it all (`view/Motion.tsx`), for the player's own click, a
partner's command arriving from the room and a step of the rules alike. The
screen changes only when the game store presents something, a step or the
game as it stands, and everything that changed is in the events logged
between what it showed and what it shows now. `game/motions.ts` plans the
motions from those events, in beats in the events' order (motions of one kind
next to each other share a beat, as every rogue's draw at Refresh does), and
the layer plays them over the new state. Views only say what each thing is,
with `data-motion` (a card by its uid, a rogue's deck, a piece, a room; a token
identical enemies share, by each of them, so the one that comes or goes moves
alone and the token counts it as it lands or leaves), and
mark what is there only for the pointer (`data-transient`, a pile's "Scrap ·
+2 gear" while a card is over it), which a held look leaves out; a new token
or a new plate keeps its anchor and needs nothing else. A game shown
afresh (rebuilt, undone, a debug change) cuts to it, with no motion; one backed
out of an action shows what was held coming back.

Six rules cover every case:

- **A card goes where the screen shows it next**: to its place in hand or in
  play, beside the "now" box, onto its line of a roll; where it isn't shown, to
  its pile. A card the box has goes to its pile only once the box is done with it
  (see [Where a played card is](#where-a-played-card-is)). It starts where it was shown, and a card dragged starts where it was
  let go, as a piece dragged on the map does.
- **A card shows the side its destination shows**, and turns over on the way
  when they differ: a card drawn turns face up in flight; a partner's stays a
  back; a card a partner plays turns face up as it leaves their hand. It
  turns over into the look it lands in, and a look that changes on the way
  changes as it goes: a card going into play loses its cost, gains its uses
  and dims if it can't be used yet, in flight, and a card lands as its place
  shows it. Nothing changes once it has landed.
- **Every card that leaves a deck is seen to leave it**, wherever it goes and
  as long as that deck is on screen. Several leaving one deck go one after
  another, close enough to read as one act and far enough apart to count, and
  so do several going into one. A card lost (to the discard pile, or anywhere
  but a hand or play) turns face up over the deck and rests there a moment
  before it goes, so the player reads what it was. One that goes nowhere on
  screen, out of the game or set aside, rises and fades. A test fails if a card
  can leave a deck with no motion planned (`game/motions.test.ts`).
- **What stays slides**: the cards in a row and the actions between them make
  room for one arriving and close up after one leaving, and so do the tokens
  in a room, which close up only once the token that left is gone. Nothing
  jumps.
- **The "now" box says it once it is seen.** A card lands beside the box, is seen
  by itself (`CARD_FIRST_MS`: longer for one the game brings than for one the
  player reached for), and then the box opens; what it did comes up when the last
  of that has moved. Until then the box shows what it did before. The box and its
  card fade as they go.
- **A number changes when what changes it lands**: a pile's count as each card
  leaves it or lands in it, gear as the card that gave it lands, a rogue's health as the
  blow lands, a room's locks, the Alarm as the light on the phases reaches it,
  the strip's count of enemies that will attack, and an enemy's token
  until the dice that defeated it have landed. Until then it shows as it was;
  what wasn't there yet stays out of sight.

| What changed | How it moves | What it says |
|---|---|---|
| A card drawn | It leaves the deck as a back, turns over in flight and lands in its place, turned as the fan holds it; the deck's count drops as it leaves | This card came from your deck |
| Cards lost from the deck (Crack Under Pressure, Invisibility) | One after another, each turns face up over the deck, then crosses to the discard pile; the deck's count drops as each leaves, the discard pile's rises as each lands | These are the cards you lost, and this many |
| Cards shuffled back into a deck (Cool Head) | One after another they turn face down and go into it, then the deck shakes | These can be drawn again |
| The round reaching Draw threats, and leaving it | The threat deck comes down onto the screen, face down; when the last card has been dealt with, it goes back up | These are what come now, and that was the last |
| A threat card drawn | The deck slides out from behind the card before it, the next is pulled from it to its place beside the "now" box, turning over on the way, and the deck slips behind it | The threat phase dealt this |
| A card played from the hand | It comes up full in the middle of the screen, where every player can read it, stays a moment while what it does begins, and goes to the discard pile, whose count changes as it lands. One that asks for something or goes on a roll is read in the "now" box instead, and goes from there | This was played, and this is what it says |
| A card scrapped | It goes from the hand to the discard pile; the count and the gear change as it lands | You spent it, and this is what it gave |
| An action chosen that asks something first | Its card goes beside the "now" box, or onto its line of the roll; the pip and the gear it costs are marked held at once | This is what it will cost, and you still have it |
| What was held being spent | As the dice land: each pip and number that changed starts large and settles; the cards stay in the box | Now it's gone |
| The "now" box done with a card | It goes from beside the box, or from its line of the roll, to the discard pile, whose count changes as it lands; what the roll did starts with it | That card is used up |
| A card in the discard pile with a roll still to make (Transmutation) | It comes out of the pile to its place beside the box, and the count drops as it leaves | That card isn't finished yet |
| Backing out | Each card goes back to its place in hand, and each pip and number that was held grows back | You have it all again |
| An item put into play | Across the actions to its place; the row parts for it | It's on the table now |
| An opening hand replaced | The new cards come from the deck, the old go to it, the deck shakes | Which cards changed |
| A rogue or an enemy moving | Its token is carried, lifted above the tokens it passes | It went there |
| A rogue moving into a room that turns over | The rogue walks into the face-down room; its back turns away and its face turns in, the pieces standing; then what its On Reveal brought arrives | You walked into the unknown; this is what it was, and what it brought |
| An enemy appearing, a card attaching to a room | It drops in where it is and lands | Something new is here |
| An enemy attacking | It lunges at the rogue and back; the rogue's token flinches as the blow lands, the damage rises off it, and their health drops then | This enemy hit this rogue, for this much |
| Damage from no enemy | The token flinches, the damage rises off it | Something here hurt them |
| The round going to its next phase | On the strip's track, the light glides over to the next phase in one piece, words darkening as it passes; for a new round it goes off the right end as it comes in at the left. Nothing else moves until it is there | The round is here now |
| A Spell being rolled | What the spell does comes first and is seen to its end (the enemy is hurt, the locks go), with its card beside a roll still to come; then the dice | This was certain; the dice are only about the price |
| A roll | The dice are thrown over everything on screen, into the box, and lie there by themselves; their sum appears; each thing added goes onto the total in turn; then the outcome lands; then what the roll did, or the cards that can answer it light up (`ROLL_MS`) | What the dice gave, what you added, and only then whether it was enough |
| A card changing a roll already made | The card lands on its line; what it adds goes onto the total; then the outcome changes, then what the roll did | This card made it |
| A room's locks changing | What changed them is seen first (the roll's outcome, the card arriving); then the lock marks swell and settle at their new number | These locks went, or came |
| An enemy hit and still standing | Its token flinches as the blow lands, the damage rises off it, and its health drops then. With a sword, the Hand Crossbow or Blood Lance, that is after the swing, the shot or the spell has been heard | You hurt it, by this much |
| An enemy defeated | It waits for the dice to land in the box and the outcome, and for what is heard first as above, then falls over and fades; once it is gone, its row closes up | The roll did this |
| A rogue dying, an enemy discarded | The token falls, or fades | It's gone |
| An objective achieved | Its card is whipped out of the summary to the middle of the map and stays to be read; a sticker with a tick is slapped on it, knocking it askew, and it is tossed off to the side. Its mark is done as the sticker lands | You did it, for good |
| An objective lost | Its card is whipped out and stays to be read; it is ripped in two in one pull, the board's fibres showing along the tear, and the halves are tossed aside. Its mark is lost as the card comes in two | That one is gone, for good |

**Pace.** The game is dense with decisions and players take their time over
each, so nothing that shows the game changing hurries: each motion lasts long
enough for the eye to find what moves, follow it and see where it lands (about
half a second for a card, three quarters for a piece crossing the map), what
surprises is given more (a room turning over, an enemy arriving, a blow), and
beats come one after another with a short rest between them, so a sequence
reads as separate things happening. What answers the player's hand (a card
lifting under the pointer, a menu opening, a refusal's shake) stays quick, so
the controls never feel slow. Every duration is as designed, the motions' in
one table (`MOTION_MS` and `REST_MS` in `game/motions.ts`), and played at the
game's speed (`scaled`). A step that passes on a timer stays for its motion and then its own time, which
already runs while the light goes to its phase, since that says at once what
the phase is. A press of Continue on a step that waits, or
the next change arriving (the player's own command, a partner's), brings
whatever is playing to its end at once, and the next change moves from there:
nothing is lost, since the screen is already right underneath. An attack whose blow
waits on a window (Dodge) keeps the enemy at the rogue until it lands.

An objective's card is the one motion a press doesn't end, since it is easily
missed: it plays over whatever the screen goes on to, with nothing to
acknowledge. It starts once what settled the objective has been seen, or at
once if the player moves on first, and takes no pointer, so play goes on under
it. Handling it is quick; reading it is what takes the time, a little over a
second for one card and half a second more for each beside it (`SETTLED_MS`). Several
settled together come out side by side, in the scenario's order, and are dealt with one just after
another; those settled while others are on screen wait for them
(`view/settledObjectives.ts`). A game undone or rebuilt takes them away.

**Where it moves.** Cards travel over the screen. Pieces move inside the map's
own layer, in world coordinates, so the camera stays the player's: a motion in
a room out of view plays where it is, unseen, and nothing pans to it. When the
rogue on screen changes in the same change, the hand-over plays as ever and
the band's motions for the rogue leaving are dropped.

What isn't a change in the game is the input's own: a card let go where it
can't go goes back where it was picked up, and a card that refuses shakes.

## Sound

The moments that matter are heard as they are seen. A sound belongs to a
motion and lands with it, for the player's own click, a partner's command and a
step of the rules alike, so nothing is heard before it shows; and nothing is
only heard, since the screen says it all.

| What happened | When it is heard | Sounds like |
|---|---|---|
| A card drawn, from a rogue's deck or the threat deck | As it leaves the deck; several from one deck one after another, each at a slightly different pitch | A card sliding |
| An item put into play | As it lands | A belt handled |
| Locks coming off | As the room's marks change: once for each lock, one after another | A key turning in a lock |
| A rogue moving | As their token sets off, the last step as it arrives | Four quiet footsteps |
| A roll | Each time a die lands on the table, and quiet as they lie still | Two dice landing on a wooden table and settling |
| The Alarm rising | As its number changes, once however far it rises | One chime of a church bell in the distance: time passing, outside the dungeon |
| The Alarm reaching a threshold | As the threshold is shown, in place of the chime when the two are shown together | The same bell striking the hour, each stroke fainter |
| A rogue taking damage | As the blow lands | A blade striking leather, and the splatter after it |
| An enemy hit, with the Shiv | As the blow lands | A small blade scraping |
| An enemy hit, with the Rusty Sword or Varick's Silver Sword | The swing, then the blow as it lands, 0.16 s later | A sword swung, then striking |
| An enemy hit, with the Hand Crossbow | The shot, then the bolt as it lands, 0.73 s later | A crossbow shot, then its bolt striking |
| An enemy hurt by Blood Lance | The spell, then the lance, which strikes 1.2 s after the spell began | Magic swelling and crackling, a short silence, then a whoosh and a heavy strike |
| An attack with a sword or the Hand Crossbow missing | With the roll's result | The swing or the shot alone |
| An enemy hit, with anything else, bare hands and Chokehold included | As the blow lands; a miss makes no sound | A heavy punch |
| An enemy killed | After the blow, as its token hits the ground | A body falling, in one heavy thud |
| An objective achieved | As the sticker lands on its card | A stamp brought down on paper |
| An objective lost | As its card is ripped | Paper torn in one pull |
| The game over, and someone escaped | With the game-over panel | Church bells: one quick run of six down the scale, then three struck together in a major chord |
| The Alarm killing whoever is left | As they fall, once for all of them, in place of the hour | A death bell, tolled four times, each toll fainter |
| The game over, and nobody escaped | With the game-over panel; not after the Alarm killed them, when it has rung already | The same death bell |

What happens at the same moment and sounds the same is heard once (every
rogue's draw at Refresh). Discarding makes no sound, nor does losing a card from
a deck, an enemy moving, locks being added or damage prevented.

Sounds keep the game's time: the gaps between them follow the game's speed, though
no sound is itself sped up. When a press or the next change brings a motion to
its end, the sounds still to come are dropped with it. An objective's sound
stays with its card, which a press doesn't end.

Every player's screen makes its own sounds, and nothing about them goes to the
room. A browser allows no sound until the player has clicked or pressed
something, so a page is silent until then, with no prompt. A page out of sight
is silent too. How loud it is, and **Mute**, are in
[Settings](#game-menu).

## The log

The log isn't on screen until it's asked for (`view/Log.tsx`). A small button
at the top left, on the row under the objectives' summary, opens it: a clock
running back, with its key beside it. Its name is on its details card.

**The button opens the whole log** in a panel down the left side of the map,
from under the button to the band, and closes it again: it's the one control
for that on screen, with its key (L; Y on a gamepad). The panel slides in from
the edge, and back out to it when it closes, and scrolls. It has no header, so
all its height is the log's: the button right above it, held down while it's
open, says what it is. A line that arrives while it's open
is highlighted briefly. Back closes it too, but last: only once it has nothing
else to close (a pile's list, a menu, the cursor on the
band).

**It doesn't stop the game.** While it's open the map, the band and the "now"
box all work as ever, so a player can leave it open and play. The newest line
stays in view, unless the player has scrolled back to read: then it holds
still.

**What the whole log shows.** Everything the engine logged, oldest first,
opening with the newest in view (`game/log.ts`):

- A heading for each round, which stays at the top while that round's lines
  scroll under it.
- Under it, a subheading for each phase (Refresh, Threat phase) and for each
  rogue's turn, their token and name. A turn always shows, even with nothing in
  it yet, so the last heading says whose turn it is. A rogue who held has
  "Spider held their turn" under theirs, and another heading when the turn
  comes back to them. A phase shows once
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
  Block A"), then its sum against what it needed, worded as the "now" box
  words it ("5 + 4 + 2 Dexterity + 1 Good Luck Charm = 12 vs 8"), and
  **Success** or **Failure** with its mark, in the outcome's colour.

The closed list shows the same lines, without the headings.

Every number is the engine's: the events themselves, and `resolvedTestTerms`
for what a test added to its dice when it resolved. The client adds nothing up.

## The objectives

What the players are trying to do, and how far along they are, is always on
screen: a summary at the top left, on the first row under the round, with
the log's button on the row below it (`view/Objectives.tsx`). It is one small button with a mark for each of the
scenario's objectives, in its order, and its key.

**A mark** says which objective it is by its glyph (a door for Escape, three
figures for everyone escaping, Barlo's figure, a heart for Value of Life,
scales for Value of Justice; for one about an enemy, such as each boss of The
Warrens, that enemy's own icon) and where it stands by its shape as well as its
colour:

- **open**: the glyph alone;
- **done**: the glyph on a filled square, with a tick at its corner;
- **lost**: the glyph faded, with a cross at its corner.

Its details card is the objective in full, the row the panel has for it. The rest
of the summary has its name and key on one, as a button that is only an icon
does. The summary follows the screen, not the
game behind it: a mark changes with the step that shows what settled it.

**The summary opens the panel**, and closes it again, as O does: down the left
side of the map. As with the log, the panel has no header: the summary, held
down while it's open, is its heading. Each
objective is a row: its mark, its name, what it's worth (its XP, after the name
of any card it also earns; with a plus once it's done, struck through once
it's lost), what it takes, and where it stands: "Open: 1 of 2 rogues
escaped.", "Open: Varick is in play with 5 of 8 health left.", "Lost: 1 human
enemy killed." The key objectives say so. XP found along the way (the
Barracks) has a row of its own under them once there is some, and a last line has
the XP secured so far, in line with the rewards it adds up. All of it fits a
1280 × 720 window without scrolling. Every word and
number is the engine's (`missionScore`).

**The objectives and the log share one place** (`view/Left.tsx`), so only one
is open at a time. Each has its own control and key. Opening one while the
other is open swaps what the place holds, at once; from closed, either slides
in from the edge, and closing slides it back out. Neither stops the game, and
back closes whichever is open, last of all.

**An objective settled during play** also has a line in the log ("Objective
lost: Value of Life"), and its card is shown over the map: stickered when it is
achieved, ripped in two when it is lost (see [Motion](#motion)). The card has
the objective's glyph, its name and what it's worth (`view/SettledCard.tsx`).
It never waits for a press by itself. After the last rogue's
end its cards are shown, and then the
game-over screen lists every objective.

## Card layouts

Every card in the game, in hand, in play, revealed, in a pile's list or on a
details card, or in the lobby, is drawn in one of two layouts (`CardFace`, with
`RoomFace` for a room and `RogueFace` for a rogue, in `view/Card.tsx`), at one
size each. The one exception is an objective's card, which has a look of its
own: nobody holds or reads it, and it shows only for the moment the objective is
achieved or lost.

- **Mini**, wherever a card is a thing on the table: 98 × 138 in a window 720px
  tall, growing with it to 126 × 176. Its size is always whole, even pixels, so
  its edges and marks sit evenly.
- **Full**, wherever it is to be read: 200 × 280. It is the mini with everything
  spelled out: its subtype, its rules, its numbers with their names. What its
  keywords mean stands in boxes beside it.

Both have the same parts in the same places:

- **Its cost** is a circle of the class colour, ringed in white, centred on the
  top left corner, clear of the title. An item in play has paid it, and shows
  its uses along the top instead. A dimmed card's cost stays bright: it is often
  why the card can't be played.
- **Defense** is a shield on the top right corner of an enemy or a room.
- **The art** is the top of the card, and **the title** is under it.
- **The type line** is an icon and a word: Item, Event, Ally, Enemy, Danger, Room
  or Rogue; full adds the subtype ("Item · Weapon"). At its right is the one more
  thing that matters about the card: an enemy's or a rogue's health, a room's locks, a die
  for a danger that is tested against, a circular arrow for an exhausted item.
- **Fast** is a yellow bolt on the left edge. That a card costs an action is
  what every card does, so nothing says it.
- **The class** is the colour of its edge, and has no word. A rogue has two, half
  the edge each, and their full card names them.
- **An enemy's** full card has its Awareness, Damage and Health, with their
  names; **a rogue's** has their four stats and health; **an item's** starts each ability with what it costs, in bold ("Action,
  1 use:").

## Card art

Cards are **full-art**: the art runs to the edges of the card and fades into the
ground the text is on.

- **Text sits on darkened ground**, in white, under the art. Contrast is measured
  against it, so every card passes 4.5:1 whatever its art.
- **The class colour is the card's edge.** The figure on a cost badge passes
  4.5:1 on every class colour: white on Mastermind blue (5.7), Brute red (5.4),
  Burglar green (4.5) and Mage violet (7.2); dark on Grifter gold (6.4) and on neutral grey
  (5.2), where white would fail.
- **Names wrap, never cut off.** A name is on one line where it fits, in a
  condensed bold (Barlow Condensed, bundled with the game), and otherwise wraps
  upward, over the art. A long word
  breaks only where a hyphen is given for it (`breakableName` in
  `view/Card.tsx`; a test checks every long word in a card name has one).
- **The art for now** is an icon from [game-icons.net](https://game-icons.net)
  for each card, centred on a glow of its class colour. Which icon each card has
  is presentation, so it lives in the client: the file named after the card's id
  in `apps/web/src/assets/card-icons/`, looked up by `view/cardArt.ts` (a test
  checks every card has one). `sources.txt` there names each icon and its
  author. The Mage cards' five are drawn for the game in the same manner.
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
- **The title screen:** the wordmark with the game's line under it, and the
  mark large beside them (see [Title screen](#title-screen)). The wordmark is drawn in the
  text colour (`apps/web/src/view/Brand.tsx`); the mark keeps its gold.
- **The back of every card in a rogue's deck** (`card-back.svg`): one upright
  mark in a frame of its own shape, on a gold lattice. *Planned:* the deck pile
  shows it.

The studio, Shipwright Studios, has a lockup of its own: its sailboat, a white
and a red sail over deep water, and its name in JetBrains Mono Bold, always
shown together as one mark (`Studio` in `apps/web/src/view/Brand.tsx`). The
sailboat keeps its colours and the name takes the colour of the text around it.
It is a drawing too, so no font is loaded for it; the font is under the SIL Open
Font License and in the Credits.

The wordmark is ROGUES in Bebas Neue, tall condensed capitals, tracked a
little apart. It is drawn as outlines, so it appears with the rest of the
screen and no font has to load. It is the one place that font is used, under
the SIL Open Font License (it's in the Credits).

Beside the mark's gold the brand has a small palette, set as tokens: the gold for rules (`--r-brand`), a faint gold for the lattice
(`--r-brand-line`), a stronger one for frames and dividers (`--r-brand-rule`),
the glow behind the mark (`--r-brand-glow`), and a steel for small capitals
(`--r-brand-steel`).

## Icons

Icons come from [game-icons.net](https://game-icons.net) (CC BY 3.0: free, with
credit to each icon's author in the credits). Code names an icon by what it
means (`defense`, `recharge`, `attack`, `lock`), and each has one meaning: the
padlock is a room's locks, so picking one is a set of lockpicks, and a card that
is stopped has chains. The few interface glyphs are
drawn in `apps/web/src/view/Glyph.tsx` in the text colour. The report button's
bug is [Lucide](https://lucide.dev/icons/bug)'s (ISC), credited with the rest.

## Rogues on screen

A rogue is shown one way wherever the HUD names them: their token (their
initial on a disc of their own colour), then their name
(`RogueName` in `view/RogueBadge.tsx`). Where a card's art would sit, as for a
rogue's own ability boosting a test, the token alone stands in, at a
thumbnail's size (`RogueToken`).

### A rogue's frame

Every rogue has a frame, the way a video game shows its party members:
everyone's key numbers at a glance, and the rest one press away, in their
menu. The frames are in the round strip, under its phases, in seat order,
so the strip shows the party and whose turn it is in
one place. Every rogue's frame is the same, the rogue on screen's included.
The strip never reorders, whatever order the rogues act in, and a rogue who
dies or escapes keeps their frame, faded, so nothing in it ever moves.

Each frame (`view/Party.tsx`) shows:

- the rogue's token and name, then who plays them: **You** on a seat the
  player holds, and an icon with the name of anyone else who holds it (the icon
  alone when the row has no room for the whole name, and a count when several
  do, with the names on the rogue's card). Seats are shared,
  so a frame can show both: a rogue the player holds that a friend has taken
  too. On a seat nobody holds, **No player**, in the danger colour: no one can
  act for that rogue until someone takes the seat. A player alone in a game,
  holding every rogue, sees none of these: there is nothing to tell apart;
- status marks after them, toward the right: what is true of them for now, in
  the engine's words on their card (`rogueNotes`), a free move waiting
  (footprints), being kept in their room (an anchor) and a test to come at the end of
  their turn (a card with a clock); hidden (an eye struck
  through), each danger in front of them in the danger colour, which shows its
  card when hovered (a bandage for an injury, the card's own icon for any other),
  and Barlo travelling with them. When there are too many to fit, who plays
  the rogue gives way to them (it is on the rogue's card), and then they draw
  closer and smaller;
- where their turn stands, right-aligned on the same row as their name: the
  rogue acting now has the lit frame, with a pip per action left, Whisper's
  diamond among them; a rogue whose
  turn is done this round has a quieter frame and a tick; one still to act is
  plain. A rogue who held their turn is still to act, so their frame is plain
  too, with an hourglass. The engine says where each rogue stands
  (`turnState`);
- a heart and a bar with a segment per point of health, then the health as a
  number; at 2 or less, both turn the danger colour;
- their gear.

A dead rogue's frame shows a skull and "Dead" in place of health and gear, an
escaped rogue's the exit mark and "Escaped".

The rogue on screen, whose piles, hand and cards in play are in the band, has
a ring in the focus colour. It is always a rogue the player holds: the one a
window, test or choice asks, else the one acting, else the one shown last. A
player who holds none watches whoever is asked or acting.

### The hand-over

When the rogue on screen changes from one rogue to another, the change is seen
to happen: it's a deliberate moment, never a silent swap. It happens to a player who holds
several rogues (one's turn ends and the next one's begins, a window asks the
other, they bring another up) and to one who is watching.

The cards that were on screen, in play and in hand, slide down out of the
band, and the next rogue's slide up; the plate stays where it is and becomes the
next rogue's. Nothing is written over them: whose they are is on the plate. A
screen reader is told "Lydia's turn", "Lydia to answer" (a window, test or choice
asks them), or their name alone (the player brought them up).
The piles change to the next rogue's with them, and on the round strip the
ring moves to that rogue's frame, arriving with a pulse. A pile's list that was
open closes: it was the other rogue's.

One place decides that a hand-over is happening, from whom and to whom
(`ui/handOver.ts`), and one view presents it (`view/HandOver.tsx`), so the way
it looks can change without touching the rest: a panel the player dismisses
("Spider's turn is over", "Lydia's turn") would replace that view alone.

**A rogue's card.** Hovering a rogue's frame, their plate, their token on the
map, or their ability in play shows their card
(`RogueCardView` in `view/Details.tsx`). Their token, name and title and their
classes; what their frame's marks say, in words: health, gear, where their turn
stands ("Acting: 3 of 4 actions left", "Held their turn: still to act this
round", "Turn done"), everyone who plays them, that they're hidden, that their
next move is free, what keeps them in their room, and a test they have still to
make and what failing it costs; then their four stats, their ability, what each
danger in front of them does, and their items and allies in play (Barlo, once he's with
them) with the uses left on each and whether it's exhausted. Each stat is its
icon (a dumbbell for Might, a key for Dexterity, chevrons for Agility, a flame
for Mind) over its name and a pip per point, so a rogue's strengths read at a
glance without reading numbers.

**An enemy's card.** Hovering an enemy's token shows its card, and under it what
follows from the game as it stands (`EnemyFactsView` in `view/Details.tsx`):
the rogues it sees in its room and next to it; what it does in the threat phase
(stays and attacks, stays and why, or moves, to which room, and whom it attacks
there or is on its way to); and what each of its keywords means
(Hunter, Retaliate). The engine works all of it out and words it
(`enemySight`, `enemyForecast`, `enemyKeywords`).

**A player card's keywords** (Ranged, Unseen) are explained under its card in the
same way, in the engine's words (`cardKeywords`).

**A rogue's menu.** Pressing a rogue's frame (click or tap) opens
that rogue's menu under it (`view/RogueMenu.tsx`), with their name and what can
be done from it; pressing it again, or back, closes it. It opens whatever is
waiting, since it changes nothing in the game, over the map and inside its free
area: from the frame's left edge, or further left under a frame near the "now"
column, so the menu and what's being decided never cover each other. A dead or escaped
rogue's token in it is greyed, as on their frame. The arrow keys and the d-pad step through its actions, and Enter or A takes one;
opened by a click, it starts with none focused. Its actions:

- **Switch to Lydia**, on a rogue the player holds: brings that rogue's piles,
  hand and cards in play on screen, to look at during another rogue's turn or
  to answer a window. The button shows `[` or `]` when that key would reach the rogue in
  one press. While a window, test or choice waits, only the rogues it asks can
  be switched to. The next change in the game returns the screen to whoever it
  asks. A rogue someone else holds has no Switch, and a player who holds one
  rogue or none has nothing for `[` and `]` to step to.
- **Show on map**: centres the map on the rogue, while they're on it.

## Title screen

With no room in its address, the page opens on the title screen. It is the
brand's own screen, not a menu: a poster, on the card back's lattice fading
into the dark, inside a fine gold frame. At the left, in one column, are the
wordmark, large, a short gold rule, the game's line and the choices. The two
ways into a campaign are boxed, one under the other; **Credits** is on a line
of its own under them, smaller, muted and with no box. Up and down move between
them and confirm picks one. At the right is the mark, as tall as half the window
and lit from behind. The list of campaigns and the credits open in the mark's
place, one at a time, and nothing else moves.

Along the foot is who made the game: the studio's lockup in the left corner,
lined up with the column above it, and the people in the right, each role in
small capitals over the name, with a thin rule between them. The names are the
people in `apps/web/src/credits.ts`.

The game is played as a **campaign**: the same players going from one scenario
to the next, over as many sessions as it takes. Nobody hosts one. Every player
goes back to it on their own, and lands where the others are.

- **New campaign** makes one and goes to [its lobby](#the-lobby).
- **Join a campaign** lists the campaigns someone is in now, whoever they are,
  then the ones this device has held a rogue in that nobody is in, each last
  played first. It is how a player joins a friend, and how they go back to a
  campaign another day. Each row says what they look it up by: who plays in it
  ("Sarah and you", "Only you", "Alex and Tom") and when it was last played
  ("Playing now", "Today", "Saturday", "14 Dec"); then the scenario and how far
  into it they are ("Jailbreak · Round 4", "In the lobby", "Finished", "Not
  started"), with its rogues' tokens. **Refresh** loads the list again.

  A scenario begun on another version of the rules engine says "Has to start
  over", and can still be opened (see [its notice](#game-menu)). While someone
  plays it on that version it says "On another version", and for a player who
  hasn't played in it, it is faded and can't be pressed.

  A **long press** on a campaign of the player's own (see
  [Long presses](#long-presses)) asks to delete it, in a dialog that says whose
  it is, who is in it now and that it can't be undone. **Delete** removes it
  for good, for everyone; Close, Esc or a click outside leaves it.

The list scrolls in its place, fading out where there is more. Esc or Backspace
puts it away. Picking a campaign goes to it.

- **Credits** opens the [game menu](#game-menu)'s own screen, in a panel with
  Close in its header. Esc and Backspace close it too. The report button isn't
  on it: a report carries a game, and there is none here.

**The player's name** is in the top right corner, here and in the lobby
(`view/Profile.tsx`). A click opens their profile under it, which for now is
the name they go by, kept on the device. Until they give one it says "Add your
name", in a ring of the focus colour. Pressing New campaign or
Join a campaign without a name opens the profile first, and **Continue** goes on to what was pressed. A
player who arrives by an invite isn't stopped to give one, and is "Someone"
until they do.

Going to a campaign puts its room code in the address, so a reload returns to it
and the address is the invite; the browser's Back returns to the title screen.
An address whose room doesn't exist opens the title screen, which says so
("There is no campaign K7QM"), and when a campaign is deleted, everyone in it
lands there too ("The campaign K7QM was deleted").

A player back in a campaign holds the rogues they last held there, but for any
someone else has taken since. One who arrives in the middle of a scenario with
none starts on [Players and seats](#players-and-seats), and goes into the game
from there.

## The lobby

Between scenarios, everyone in a campaign is in its lobby (`view/Lobby.tsx`),
and sees the same table: whatever one player does there, all of them see.
Anyone may turn the book, choose the scenario and press Start. The lobby is laid
out on a table of 1280 × 720, scaled as one to fit the window. Along its top are
**Leave**, the room's code with **Copy invite link**, and the player's name.

**The storybook** (`view/Storybook.tsx`) chooses the scenario. It lies open
across the table, a scenario to each pair of pages: its picture on the left,
and its name, its story and its objectives on the right. The arrows at the
book's sides turn the page, as a leaf that goes over from one side to the
other; the left and right keys do too. **Choose**, on the page and Enter, picks
the scenario it's open at. The book then closes into the lower left corner,
with the scenario's name on its cover, and the rogues take its place; a click
on it opens it again.

- **What is still to come shows as a placeholder**: a dashed box with stripes
  that says "Placeholder" and what goes there, so that nobody takes it for the
  real thing. Jailbreak and The Warrens have their pictures and no story yet. The
  last pages keep the next scenario's place, and can't be chosen. The pages are in
  `apps/web/src/ui/storybook.ts`: a picture or a story is added there, and a
  picture's credit in `credits.ts`.
- **A scenario the campaign has finished** says so on its page: a tick or a
  cross at each objective, who played it and when ("Played by Kyle and Sarah,
  14 December"), and **Play again** in place of Choose. Played more than once,
  it shows the last time.

**The rogues** are cards, handled as cards are anywhere in the game. The six
are in a row along the top, the **pool**, each a full card with all there is to
choose by: their token, name and title, two classes, four stats, health and
ability, all from the engine's content. Under the pool is a
row of **areas**, one for each player, the player's own first and named "You".

- **Taking a rogue** is dragging their card down from the pool to the player's
  own area. Or a click picks it up: it rises, and where it can go lights up; a
  second click, on it or on the place, puts it there, and Esc puts it back.
  **Giving one back** is the same, from the area to the pool.
- **In an area a rogue is a mini**, and their full card is their details card. The place they left in the pool stays empty, so
  none of the others move.
- **Only a rogue nobody holds can be taken.** One that someone else takes while
  the player has them in hand, dragged or picked up, leaves the hand for that
  player's area. When two players take the same one at the same moment, both hold
  them: they are in both areas, and each gives back their own. While the room
  can't be reached, the pool dims and nothing can be taken from it.
- **Any player holds any number of rogues**, and there are four at most
  between them. With four taken the pool dims, and no more can be picked up.
- **A player who holds none** has an empty area, with a dashed edge, and in the
  player's own the dashed place of a card. Past six
  areas, those who hold none are named in a line under the row.

**Start**, in the lower right corner and on Enter, begins the scenario for
everyone, with every rogue that is taken. It is dimmed until one is. The order
the rogues are held in, player by player, is their seat order, which decides
nothing: the players choose the order they act in as they play, by holding.

### Players and seats

In a scenario, who holds which rogue is changed on the lobby's own table
(`SeatsView` in `view/Lobby.tsx`), which covers the game. It opens from the
[game menu](#game-menu), and by itself for a player who arrives with no rogue.
The pool has the rogues of this scenario only, and they are taken and given back
as in the lobby, by anyone at any time. There is no storybook and no limit of
four: the scenario and its team are settled.

**To the game**, in Start's corner and on Enter, goes to the scenario with the
rogues the player holds, one, several or none. The screen stays until then, so a
player can take several. Esc and Backspace first put down a rogue that is picked
up, and then go to the game too.

A player acts for every rogue they hold, and only for those: the map, the
cards, the deck and the "now" box offer nothing else. On a turn, test or
window of a rogue they don't hold, the "now" box shows what's happening with
nothing to press. A player who holds none watches whoever is acting, with no
actions. When several players hold the same rogue, or one player's several
devices do, whoever acts for them first, acts.

## Game menu

Esc (Select on a gamepad, or the strip's menu button on a touch screen) opens the game menu over
everything, and the same key closes it. It opens even while a prompt is waiting
for an answer: the prompt stays pending underneath, unchanged. While the menu
is open, nothing else reaches the game: no map, band or "now" box. Up and
down move through its items and confirm picks one. Its header (the title, the
report button and Close) never scrolls, nor a screen's footer (Save report): only the content between them does, and never sideways. Its screens are a series of
decisions, not a stack: back (Esc, Backspace, B), the header's **Close** and
clicking outside all close the whole menu from any screen, and the player
reopens it to choose differently.

- **Players and seats** leaves the menu for [the table](#players-and-seats)
  where rogues are taken and given back, with the room's code, its invite link
  and the player's name.
- **Settings.** The player's own settings, kept on the device, like the player's
  name, and never sent to the room, so each player has the game their own way.
  It's here above Credits, and on the title screen beside it. The settings are
  listed in `SETTINGS` (`apps/web/src/ui/settings.ts`), one under another: each
  has its name and its value on a line and its control under them, and nothing
  that explains it. Up and down step through them, and left and right change the one
  highlighted.
  - **Sound**: a slider for the volume, from 0% to 100% in tens, with its value
    beside its name and **Mute** beside the value. It starts on, at 70%. Dragging or left and right change it,
    and each change plays a sound at the new volume; confirm mutes and unmutes
    while it's highlighted. Muting keeps the volume ("Muted" shows in its place),
    and changing the volume unmutes. See [Sound](#sound).
- **Credits.** How AI was used, and every artist whose work ships with the
  game (icons, illustrations, fonts, sounds), with the licence. Who made the
  game is on the title screen, so it isn't repeated here. Entries live in
  `apps/web/src/credits.ts`.
- **Leave game.** Back to the title screen. The scenario stays where it is, in
  its room, for whoever goes back to the campaign.

A game with no room (a bug report loaded in dev) has neither Players and seats
nor Leave game.

**Reporting a bug or giving feedback** is the bug button in the menu's header,
to the left of Close, on every screen of the menu but the report's own. Its
name ("Report a bug or give feedback") is on its details card. With a keyboard or
gamepad, up from the menu's first item reaches it (and down from its last),
and confirm presses it. It opens a form with a choice of Bug or Feedback and a
text area for what happened. **Save report**, the form's main button at its
bottom right, downloads
`rogues-report-<YYYY-MM-DD-HHmm>.json` to the player's computer, which they
send to the engineer. There is no server: the file is made in the browser.
The text stays as a draft if the menu is closed before saving.

A report carries the player's text, the build it came from, the game's replay
and what the screen was showing when the game menu was opened. How the engineer
reads one is in [tech-stack.md](tech-stack.md#bug-reports).

**The room is assumed.** With no heartbeat, the game can't know the room is
reachable, only that something failed, so nothing on screen claims a connection.
A notice at the top centre, under the round strip, appears only when something is known to be wrong:
the connection closed or a message couldn't be sent ("The game can't be
reached", with **Reconnect** under it at the right; the game takes no input until the room is reached
again), players are on different builds, or this build can't replay the room's
game. How rooms work is in [tech-stack.md](tech-stack.md#online-play).

A scenario begun on another version of the rules engine can't be played on this
one (see [tech-stack.md](tech-stack.md#online-play)). Opened, it shows the
notice alone in the middle of the window. With nobody playing it, the notice
says that the scenario has to start over, and **To the lobby**, its main
button, goes to the campaign's lobby, which has all the rest of the campaign.
While others are still playing it on the version they began it on, the notice
says so, and its one action is **Title screen**. Enter presses the main button,
and Backspace and Esc go to the title screen.

## Game over

When a scenario ends, and the cards of [the objectives it settled](#motion) have
been seen, a panel in the centre says how it went
(`view/GameOver.tsx`): who escaped and who died, each objective, as a row like
those in [the objectives' panel](#the-objectives) without where it stands in
words, any XP found along the way, and the total. Its one action is **Back to
the lobby**, at its bottom right as its main button and on Enter. It takes back
only the player who presses it: the others stay on the panel until they press it
too. In the lobby the storybook opens at the scenario they played, with what
came of it on its page. Everyone in the room is there with the rogues they had,
whoever is still on the panel included, and anyone in the lobby can start the
next scenario, which brings everyone into it, from the panel too. A player who
reloads the page once someone has gone back comes to the lobby.

## Debug menu

`~` toggles a panel over everything. It sends the engine's debug commands (force
the next dice, set the Alarm, set locks, place a rogue, give a card, give a
danger, spawn an enemy, reveal a location) and adds undo (replay all but the last
command, through the same path as backing out of an action), a restart with a chosen seed, and a copy of the command log.

Its first line shows which build is running: "Build 143 · ec24ccc · 2026-12-21".
The build number counts the commits leading up to the build, so a later build
always has a higher number; the short commit and its date identify it exactly. A
build made with uncommitted changes says so.

## Panels and controls

Every dialog, panel, menu and button is built from one kit
(`apps/web/src/view/kit.tsx`), so where a control sits is decided once, not by
each view:

- **`Panel`**: a dialog (the game menu, game over), a panel of the HUD (a
  pile's list, the log, the objectives, the debug panel) or a notice. Its
  **header** has its title at the left and, at the right, any tools (the report
  button) and then the one control that leaves it, with its key: Close, or
  Back. Its **body** is the only part that scrolls, and never sideways. Its
  **footer** is a row of actions.
- **`ActionRow`**: buttons right-aligned, in reading order with the default
  last, so it is rightmost; a line of status at the row's left ("Saved …"). The
  "now" box's actions are one.
- **`Button`**: plain, or primary, filled, for the default of its row and no
  other. The key that presses it follows its words, inside it, for the device
  used last. One that can't be used now stays where it is, dimmed
  (`aria-disabled`, so it keeps its place in the focus order), and a press does
  nothing. A button can be an icon alone (the report button, the log's), or
  only marks (the objectives' summary): then its name and its key are on a
  details card, which the kit gives it.
- **`MenuItem`**: a row of a list (the game menu, a rogue's
  menu, the list of campaigns): its words at the left, and at the
  right what it is set to, or its key. One that can't be used now
  stays where it is, dimmed, as a button does. One can have a second action on
  a long press (deleting a campaign).
- **`DetailsCard`**: more about a thing in the game, shown while it's hovered,
  focused from the keyboard or under the cursor, and gone when the pointer
  leaves, anything is pressed, something is picked up or the map moves. It is the
  thing's card, large (a card's face, an enemy's with what it sees and does
  next, a rogue's card), with a
  note under it for what is true of it now: the reason a card can't be played,
  its uses left, "3 of these here". A thing that is no card has a small one: what
  it is, and a line about it. One function places it, `placeDetails`: beside the thing,
  inside the map's free area, so it never covers the round strip, the "now"
  box or the band; a thing inside one of those has its card just outside it,
  and one about a part of something
  stands beside the whole of it: a token's beside its room, an objective's mark's
  beside the summary. A control in a dialog has its card over the dialog, beside
  the header's controls. Of the places beside it, it
  takes the first that covers nothing the game is asking the player to click,
  no open menu and not the card beside the "now" box. A card in the band grows where it lies instead (see
  [Screen layout](#screen-layout)). Clicking never opens one: a click acts, and
  what comes under a pointer resting where it was let go has none until it moves. The
  pointer is over some room nearly all the time, so a room's card opens only
  from its name and rules, once the pointer has rested there.

A view says what a thing is with one attribute, `data-details`, holding its
key (`view/detailsKey.ts`): a card, a card by what it is, a basic action, a
rogue, a room, a token in one, a partner's pile, an objective, a button. One layer at the root (`Details` in `view/Connected.tsx`) finds the
innermost key under the pointer, the focus or the cursor and draws its card
(`view/Details.tsx`), so no panel clips it and no view places one.

There are no browser tooltips: hovering anything goes through that one layer, so
it always looks and behaves the same. A name for screen readers is an
`aria-label`.

A thing the player acts on is not a button in this sense, and is drawn by its
own component: a card, a basic action, a room, a rogue's frame, the touch screen's menu button, a pile and
its Look tab, the marker of an attack out of view, a rogue's card on the lobby's table and
the place it is put down, the closed storybook. A test (`view/kit.test.ts`) fails when a view writes
a `<button>` or the `r-button` class by hand outside the kit, except for those,
which it names, or brings back a header, footer or button class of its own. It
fails too when anything has a browser tooltip (a `title` on one of the page's own
elements, a `<title>` in an SVG, or one set from code; the examples' test checks
the same of everything they render), when a stylesheet shows something inside
a thing while it's hovered (the pile's tip, which says what pressing it does,
is the one it names), or when a hover card of a part's own comes back.

The kit's layout is `styles/base/kit.css` (the details card's is
`styles/base/details.css`), and its look is in `look.css` with everything
else's.

### Long presses

Two things do something else when they are held down for 0.8 seconds: a
campaign of the player's own in the list (it asks to delete it) and the touch
screen's menu button (it opens the debug menu). One piece does both (`useHold`
in `view/hold.ts`, with the kit's `HoldBar`), so a hold always looks and works
the same:

- **A click shows nothing.** The hold shows only once a press has lasted 0.2
  seconds, longer than an ordinary click.
- **Then a bar fills the background**, left to right behind the words, and reaches
  the far end as the hold is done and its action happens.
- **Letting go early, or the pointer moving off, cancels it**: the bar goes back
  quickly and nothing happens. Once the bar has shown, the press is no longer a
  click, so letting go doesn't open the campaign either.
- **A row that takes its keys natively** is held with Enter or Space the same way,
  so there the key acts when it's let go.

The hold's length is the player's press being timed, so the game's speed doesn't
change it.

## Styles

The game has one look, and its styles are in two layers, so the look can change
without touching layout or logic.

- **Layout** is in `apps/web/src/styles/base/`, one stylesheet per part of the
  UI (`map.css`, `room.css`, `band.css`, `card.css` and the rest; a part's
  file opens with what it styles). `styles/base.css` imports them in cascade
  order, so where two rules tie, the later file's wins: a new part's file goes
  where its rules should fall in that order. Layout styles a fixed set of parts
  (`r-panel`, `r-room`, `r-token`, `r-card`, `r-face`, `r-menu`,
  `r-seg` and the rest, and the kit's `r-sheet`, `r-button` and `r-option`) and uses only `--r-*` tokens for colour,
  type, borders and shadows. State is carried by `data-*` attributes
  (`data-shown`, `data-active`, `data-selected`, `data-class`,
  `data-state`, `data-size`, …), so a state gets its look without a new
  class name. A card's state is `data-state` (`ready`, `waiting`,
  `blocked`) on the `r-card` that holds its face.
- **The look** is `apps/web/src/styles/look.css`: it sets every token, and
  whatever of a part's look takes more than a token. A `base/` file may give a
  part a token's colour, font, border or shadow where it lays the part out,
  and never one of its own. So changing a colour everywhere is a change to
  `look.css` alone; changing how one part looks can take both files.
- **Every duration goes through the game's speed**, `GAME_SPEED` in
  `apps/web/src/game/speed.ts`: one number, for everyone. It is no player's
  setting, since the timed steps run on each screen's own timer and the screens
  in a room have to agree. A stylesheet never names a time: a transition or
  animation lasts a number of `--r-ms`, one millisecond of animation at that
  speed (`calc(200 * var(--r-ms))`). A script's animation, and any timer that
  exists for show (a refused card's reason, a timed step), passes its duration
  through `scaled`, in the same file. A test fails when a
  stylesheet or a script names a duration any other way. What is not
  animation keeps its own time: how long a press is held, a gamepad's key
  repeat, and the moment after the last step in which a press answers nothing.

The look: dark slate surfaces with a faint light dot grid on the map, one blue
accent for focus, rounded parts, weight rather than size for hierarchy, and
deep shadows that lift what lies over something else (cards in hand, a thing being
dragged, menus and prompts). Text is in system type, but for the titles on cards; the wordmark is a
drawing. Cards are full-art and dark. Muted text keeps 4.5:1 contrast on
panels.

The class colours (`--r-class-mastermind`, `-brute`, `-burglar`,
`-grifter`, `-mage`, `-neutral`, plus a readable text colour on each) are a
requirement of the design: cards use them. Each rogue also has a colour of
their own (`--r-rogue-spider`, `-lydia`, `-zara`, `-falo`, `-whisper`, `-grav`), used wherever that
rogue is drawn: their token and the rings of the player looking through them.
Checking the six for colour-blind players waits with phone and controller
support: wanted later, not a priority now.

## Ideas to explore later

- **What a campaign carries from one scenario to the next.** It keeps its
  players, its rogues and what they managed. XP and gold could go with the rogues,
  and be spent in the lobby: the card upgrade screen is a rogue's whole deck,
  the XP earned, and an upgraded version of each card bought for XP and carried
  into later scenarios. None of it is a screen after a single scenario.

- **A ping.** A way for a player to tell their partners "look here" or "what
  about this?" on purpose, for those playing without voice chat or wanting to
  point at the board. Two kinds: a mark a player places on a room, an enemy or
  a rogue, in their rogue's colour with their token on it; and a proposal, a
  card or action they hold over a target and choose to show, with its odds.
  One per player, moved by placing another, and kept until its owner moves or
  clears it, so the board never fills with them. Showing a card from one's own
  hand this way is a question for the designer, since hands are hidden.

- **A warning before leaving a guarded room.** A rogue who isn't hidden is
  attacked by each enemy in the room they leave, and nothing on screen says so
  before they go. Picking up the rogue's piece could show it where the eye
  already is: on the enemies that would strike, as the forecast of an attack
  does in the threat phase.

- **Diegetic controls.** Pass, End turn, Hold and Roll are buttons. Each could become
  an object in the game's world instead:
  - End turn and Hold: hand the lantern the active rogue carries to the next rogue, or to the
    guards in the threat phase; the lantern also shows whose turn it is.
  - Pass: click the threat card to let it happen.
  - Roll: click or flick the dice.

  The Menu stays a button: it's about the program, not the game. Each object needs
  to show it can be used (hover, focus, its details card), and keyboard and gamepad keep a
  direct key for each.

- **A palette in line with the brand's colours.** The game's palette could be
  brought in line with the brand's, gold above all. What stops it is colours
  clashing: the accent and the class colours have to stay clear of each other,
  and the brand's gold is one of the class colours. It's a design challenge of
  its own, for another time, and not a priority. What's below is where the
  thinking stands, not a decision. The accent (focus
  rings, the main button, a ticked box, the glow on a card picked up) is a blue,
  `#2f6fe4`, that is nearly the Mastermind's `#2f62c8`. The brand's gold,
  `#d49b17`, would tie the game to its title screen, but it is exactly the
  Grifter's colour. Measured as distance in OKLab, where the two closest class
  colours are 0.15 apart and anything under that reads as one colour when a ring
  sits round a card's edge: the blue is 0.05 from Mastermind, and the gold 0.00
  from Grifter. The options are drawn on the
  [Rogues palette and accent options](https://claude.ai/artifact/NKXE2VMEHaFgH2FKpWV8T9)
  canvas.
  - **One proposal:** the accent becomes the brand's gold, and the classes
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
    tint, and a card picked up has a crisp ring, not a glow. Gold then means one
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
