# Rooms

The Worker and the Durable Objects for the rooms games are played in, deployed
with the client from `apps/web/wrangler.jsonc`. How it works is in "Online
play" in [docs/tech-stack.md](../../docs/tech-stack.md); the client's side of
these rules is in [apps/web/CLAUDE.md](../web/CLAUDE.md).

- **The room orders commands and never runs the engine.** It keeps the campaign
  (the storybook's page and the scenarios finished) and the setup and command
  log of the scenario being played, and relays each command to every
  connection; every client runs the engine on that log. Whether a command is
  legal is for the clients' engines.
- **The room never decides who holds what.** Seats are shared and permissive:
  it passes on who sits where and takes commands from anyone. The first to
  arrive wins: a change to the log is taken only if it was made after the exact
  command the log ends with, which the room tells by comparing ids it never
  works out.
- **The room never waits**, on a timer or for a player, and it sends no
  heartbeat. It keeps the place everyone has been moved on to beside the log, and
  passes each leader's press on. What a step is, and who leads it, is for the
  clients' engines.
