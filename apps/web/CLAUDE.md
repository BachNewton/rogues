# Client

The React client. Paths here are in `src/`.

- **The client never re-implements a rule:** anything it needs to know (legal
  options, test odds, a test's running total) comes from the engine. Add an
  engine helper (as in the engine's `preview.ts`) rather than computing a rule
  here.
- **One way to commit to each action: the intuitive one.** A card, a basic
  action (Attack, Pick lock, Sneak) or the rogue's piece is put on what it's
  for: dragged there, or clicked and then the target clicked. A choice's answer
  that picks a card is given on the card. Never add a second control for the
  same action as a fallback. Buttons are for a room's own action, on that room,
  for decisions with nothing to click (Roll, Pass, End turn, "Yes") and for
  picking a rogue (their token and name). Each input device reaches that one
  control its own way.
- **Show it, don't write it.** The UI says what can be done by how things look
  and move: a lit edge, a dashed place, a card standing up. Never add text that
  tells the player what to press or how to play. If something is only clear with
  words, change how it looks or works.
- **A card is drawn in one of two layouts, mini or full, and no other**
  (`view/Card.tsx`): a new kind of card fills in the same layout's places. The
  one exception is an objective's card (`view/SettledCard.tsx`), which is only
  an animation of it being achieved or lost.
- **Dialogs, menus and buttons come from the kit** (`view/kit.tsx`): a
  `Panel`'s header holds its title and, at the right, Close or Back with its
  key; only its body scrolls; its footer's actions are right-aligned with the
  default rightmost and the only primary. Never write a `<button>` or
  `r-button` by hand: `kit.test.ts` names the things that are clickable on
  their own (cards, basic actions, rooms, piles) and fails on anything else.
- **More about a thing is on its details card** (`DetailsCard` in
  `view/kit.tsx`): put `data-details` on the thing (`view/detailsKey.ts`) and
  the one layer shows its card and places it. Never give a view a hover card
  of its own. **No tooltips:** nothing sets a `title`, and `kit.test.ts` fails
  on any. What a thing would say on hover is on its details card; a name for
  screen readers is its `aria-label`.
- **Odds are shown in one place**: the roll's own row in the "now" box, as a
  preview of the option the player is pointing at (`ui/weighing.ts`,
  `view/proposal.ts`). Never put a chance anywhere else: not on a button, the
  box's own included, nor on a card, a room or an enemy, which say at most what
  is rolled.
- **The game is played with a keyboard and mouse, together.** A player at a
  computer always has both, so the two are one way to play and neither has to
  be complete by itself. Controllers and phones aren't supported for now: both
  are wanted later and neither is a priority, so their code is left as it is,
  neither checked nor developed, and no decision is made for their sake. A
  controller player will have only the controller, which has to reach
  everything alone. Every device dispatches the same intents
  (`input/intents.ts`): a new control gets an intent, not a device-specific
  path.
- The game has one look, in two layers. `styles/base/` holds all layout, one
  stylesheet per part of the UI (`map.css`, `band.css`, …), imported in
  cascade order by `styles/base.css`, and uses only `--r-*` tokens and
  `data-*` state attributes. `styles/look.css` sets the tokens and how each
  `r-*` part looks. Don't put colours, fonts or borders anywhere else: a change
  to how the game looks is a change to `look.css`.
- **The map moves through the camera controller** (`ui/camera.ts`): a drag, the
  wheel, keys, a gamepad and every centring call it, and nothing else sets the
  UI store's `camera`. It writes the map layer's transform once a frame, so
  moving the map never renders in React. Things on the map are positioned in
  world coordinates inside that layer. Centring puts a room in the middle of
  the map's free area, what the HUD leaves clear (`ui/freeArea.ts`), not the
  middle of the screen.
- **The screen has three fixed HUD regions**: the round strip across the top
  (`view/Round.tsx`), the "now" box in the column at the right
  (`view/Now.tsx`), and the band along the bottom with the rogue on screen's
  piles, cards, basic actions and plate, which has End turn (`view/Band.tsx`,
  `view/Pile.tsx`). The objectives and the
  log are one press away: their controls at the top left, under the round,
  open them in one place down the left side, one at a time (`view/Left.tsx`).
  What is happening now is shown in the "now" box, which one function fills
  from a scene (`nowData`). Nothing else comes up over the map to say it, with
  two exceptions that are moments, not messages: a card just played, held up
  while its effect happens, and an objective's card when it is achieved or
  lost.
- **Everything that moves because the game changed moves in one layer**
  (`view/Motion.tsx`), planned from the events between what the screen showed
  and what it shows now (`game/motions.ts`): the player's own click, a
  partner's command and a step alike. Views never animate a game change
  themselves; they only say what each thing is (`data-motion`, by what it is,
  not by its markup), so a redesigned token or card keeps its motion.
- **Views render from props.** Each HUD part in `view/` is a pure view drawn
  from a `Scene` (`view/scene.ts`), with a thin wrapper that reads the stores, so
  it can be shown alone in any example state (`dev/examples.ts`).
- **The class colours stay** (`--r-class-*`): the designer requires class
  colour coding.

## Online play

How it works is in "Online play" in
[docs/tech-stack.md](../../docs/tech-stack.md). The room's own rules are in
[apps/server/CLAUDE.md](../server/CLAUDE.md).

- **Every campaign is in a room,** which is in its lobby or playing a scenario.
  There is no local game: one player holding every rogue is how it's played
  alone. Nobody hosts: everyone in a room can do all there is to do there. The
  room's code is the `room` parameter of the address; with none, the page is
  the title screen. The device keeps the player's name, a random id for them,
  and the campaigns they've played with the rogues they held (`net/device.ts`,
  localStorage); each tab keeps the seats it held in each room
  (sessionStorage). A game with no room exists only for dev tools and tests
  (`/?report=`, `/?render=`): it's detached, and its viewer holds every rogue.
- **A scenario is played only on the engine that began it:** it carries its
  build's engine fingerprint (`STAMP` in `build.ts`), and a client with another
  one shows it as outdated. The campaign outlives it: the scenario starts over
  from the lobby.
- **A player's pointer is their own.** The others are told what a player has
  done and what the game asks of them, never what they are thinking about:
  where their pointer or cursor is, the card they are reading, the option they
  weigh. The one thing shared before they commit is the room or enemy that
  something they have picked up is held over (`net/attention.ts`).
- **Good faith about hidden information.** Players only look at what the UI
  shows: they don't open the console or read network traffic. Clients may hold
  the whole game; the UI must show each player only what they should see.
- **A player acts only for the rogues they hold.** A seat is a rogue. Seats
  are shared and permissive: a player holds any number, several players or
  devices can hold the same one, and the room never decides who holds what. It
  passes on who sits where and takes the first command to arrive that was made
  on the log as it is. The game store's state offers only the options of the
  rogues the player holds (`seats` beside it), and the screen shows the hand of
  one of them. Build new controls from that state, so they follow the seats
  without knowing about them.
- **The rogue on screen is decided in one place** (`ui/handOver.ts`, by
  `viewedRogue`), and a change from one rogue to another is a hand-over that a
  view presents (`view/HandOver.tsx`). Never switch the hand on screen any
  other way.
- **Every client runs the engine;** the room only puts the commands in order.
  The game store talks to the room only through its link (`net/online.ts`).
- **No retry loops and no waits.** Nothing retries on a timer or waits for
  timing to settle. With no heartbeat, nothing claims a connection: only a known
  failure (the connection closed, a send failed) shows, as offline, until an
  event reconnects it (network back, tab shown, the player's Reconnect).
- Every change applies locally at once, and says the id of the command it was
  made after. One that loses a race is dropped with everything made on top of
  it, and corrected silently from the room's log. A client whose game isn't the
  room's in any other way gets the whole game, and takes no input until it has
  it.
- **The game goes at the pace of its leader.** What the rules do on their own is
  shown a step at a time: a step with nothing new passes on a timer, and one to
  take in waits for the rogue who leads it, whose holder's one press moves every
  screen in the room. What a player only needs to know while they can act rests
  beside what they're asked, with nothing to press. `game/steps.ts` says what
  waits, what rests and who leads; the queue is in `game/store.ts`. The store's
  `state` is what the screen shows; its `game` is the game as it stands. Never
  make the engine wait, and never let a timeout or another player's press stand
  in for the leader's.
