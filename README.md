# Rogues

A digital version of Rogues, a cooperative heist card game.

Live: https://rogues.shipwright-studios.workers.dev

- [docs/rules.md](docs/rules.md): the rules the engine implements
- [docs/content.md](docs/content.md): every card, deck and location
- [docs/tech-stack.md](docs/tech-stack.md): how it is built
- `design/`: the designer's folder: the game as designed, feedback and ideas

## Layout

- `packages/engine`: rules engine and game content, pure TypeScript
- `apps/web`: React + Vite client, deployed to Cloudflare Workers
- `apps/server`: the Worker and Durable Objects for online play

## Commands

Requires Node 24 and pnpm.

| Command | Does |
|---|---|
| `pnpm install` | Install dependencies |
| `pnpm dev` | Run the web app at http://localhost:5173, with the online server |
| `pnpm check` | Lint, typecheck and test everything |
| `pnpm format` | Format and fix lint issues |
| `pnpm build` | Build the web app |
| `pnpm run deploy` | Build and deploy the web app (needs `wrangler login` and a clean working tree) |
| `pnpm report <file>` | Replay a bug report and print the game as text |
