# Rogues — UI

How the client in `apps/web` looks and is played. It renders whatever the engine
is asking (see the engine design in [tech-stack.md](tech-stack.md)); it never
decides a rule itself.

## Principles

- **The map is the screen.** The grid fills the whole window and can be panned
  and zoomed. Everything else is a HUD layer on top of it.
- **Show only what matters now.** The HUD carries the active rogue, the Alarm, the
  hand and whatever the engine is asking. Anything else (the other rogue's hand,
  card rules text, discard piles, the event log) is one press away, not on screen.
- **Every input is first-class.** Keyboard and mouse, touch and gamepad each get
  a complete way to play, not a translation of another one.
- **Retro by feel, never by ASCII.** The game should feel like 1980s computer
  dungeon games through its palette, type, sound, framing and motion, never through
  text-character art.

## Screen layout

All HUD elements anchor to the window's edges and safe areas. They don't grow
with the window, so wide screens give the map more room, not the HUD.

| Element | Landscape | Portrait |
|---|---|---|
| Round, phase, active rogue, actions left | Top left | Top, full width |
| Alarm meter with its thresholds | Top right | Under the round line |
| Active rogue: health, gear, stats, items in play | Bottom left | A row above the hand |
| Hand | Bottom centre | Bottom, full width |
| Other rogues | Bottom right, above the turn controls | Top right, under the Alarm |
| Draw and End turn | Bottom right | Bottom right |
| Location or card menu | Next to the location, or above the hand | A sheet from the bottom |
| Prompt (reaction or choice) | Centre, over the map | Centre, over the map |
| What just happened | Top centre, fading lines | Under the top panels |

The hand never scrolls: when the cards are wider than their area, they overlap
so every card stays on screen.

**Phones in landscape** (under 500px tall). The HUD shrinks: cards show only their
class band, cost and name, the other rogues move to the top right, the turn
controls stack in a column, and the fading lines are hidden.

**Ultra-wide (21:9 and wider).** The map is centred, with its pan limits set so it
can't drift off-screen. Edge HUD stays at the edges, and the hand stays within a
centred 16:9 area so the eye doesn't travel too far.

## Input

The three input methods share one set of intents: point at or select something,
confirm, back, open the menu, pan, zoom, end turn. Button hints always show the
device that was used last.

| Intent | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Select a location or enemy | Click; arrow keys move a cursor | Tap | D-pad or left stick moves a cursor |
| Select a card in hand | Click; Q and E step through the hand | Tap | LB and RB step through the hand |
| Move through a menu | Arrow keys | Tap | D-pad or left stick |
| Confirm | Click, Enter | Tap | A |
| Back, close | Esc, or click the map | Tap the map | B |
| Pan | Drag, or WASD | One-finger drag | Right stick |
| Zoom | Wheel, + and − | Pinch | Triggers |
| Play a card | Drag it onto the map, or select it and choose Play | Drag, or tap then Play | Select it, then A |
| Draw | R, or the Draw button | Draw button | X |
| End turn | Space, or the End turn button | End turn button | Start |
| Log | L | — | Y |
| Debug menu | `~` | Long press on the round panel | Back + Start |

Selecting a location or card opens its menu: what it is, its full rules text, and
what can be done with it now. Options that roll show the target, the bonus and the
chance of success before you commit.

## Debug menu

`~` toggles a panel over everything. It sends the engine's debug commands (force
the next dice, set the Alarm, set locks, place a rogue, give a card, spawn an
enemy, reveal a location) and adds undo (replay all but the last command), a
restart with a chosen seed, and an export of the command log for bug reports.

## Skins

The look is a swappable skin, so the visual direction can be decided later without
touching layout or logic.

- `apps/web/src/skins/base.css` holds all layout and structure. It styles a fixed
  set of parts (`r-panel`, `r-room`, `r-token`, `r-card`, `r-menu`, `r-option`,
  `r-seg` and the rest) and uses only `--r-*` tokens for colour, type, borders and
  shadows. State is carried by `data-*` attributes (`data-shown`, `data-active`,
  `data-selected`, `data-class`, …), so a skin can style it without new class names.
- A skin is one stylesheet that sets the tokens under `[data-skin="<id>"]` and may
  restyle any part under the same selector. It's registered in
  `apps/web/src/skins/index.ts` and chosen from the debug menu.
- **Every skin keeps the class colours** (`--r-class-mastermind`, `-brute`,
  `-burglar`, `-grifter`, `-neutral`, plus a readable text colour on each). Cards,
  class swatches and the two-colour rogue tokens all use them.

The current skin is **Null**: layout only, with system type, plain borders, white
panels and the class colours as flat fills.

The candidate directions are on the
[Rogues visual directions](https://claude.ai/artifact/PeWG8AXjHX6WL1gzu7KBGV)
canvas, at desktop, phone and ultra-wide sizes:

- **A · Phosphor terminal:** amber CRT glow, scanlines, double-ruled vector rooms.
- **B · EGA dungeon:** the 16-colour PC palette, chunky pixel type, dithered fog of
  war, blue DOS-style windows.
- **C · Graph-paper expedition:** the hand-drawn map players kept beside the
  computer, with typewriter labels, index cards and pencil tally marks.
- **D · Architect's drawing:** an ink floor plan on vellum, with period type and
  pigment class colours.
- **F · Candlelight:** a dark map revealed by the rogues' lights, with class colours
  carried by light.
- **Null:** the layout alone, as built.
