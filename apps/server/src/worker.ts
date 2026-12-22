/**
 * The site's Worker. Static files (the web client) are served by Workers static
 * assets before this runs; only `/api/*` reaches it:
 *
 * - `GET    /api/rooms`             the list of games
 * - `POST   /api/rooms`             makes a room for a new game and returns its code
 * - `DELETE /api/rooms/<code>`      deletes a game for good
 * - `GET    /api/rooms/<code>/ws`   a room's WebSocket
 */

import type { Lobby } from "./lobby.ts";
import type { GameStatus, HostRequest, HostResponse } from "./protocol.ts";
import { isRoomCode } from "./protocol.ts";
import type { Room } from "./room.ts";

export { Lobby } from "./lobby.ts";
export { Room } from "./room.ts";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  LOBBY: DurableObjectNamespace<Lobby>;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Checks a host request's shape. Whether its commands are legal is for the clients' engines. */
function parseHost(value: unknown): HostRequest | null {
  if (!isObject(value) || !isObject(value.setup) || !isObject(value.status)) return null;
  const { stamp, setup, commands, status } = value;
  if (typeof stamp !== "string") return null;
  if (typeof setup.seed !== "number" || !Array.isArray(setup.rogues)) return null;
  if (!setup.rogues.every((r) => typeof r === "string")) return null;
  if (!Array.isArray(commands) || !commands.every(isObject)) return null;
  if (typeof status.round !== "number" || typeof status.over !== "boolean") return null;
  return value as unknown as HostRequest & { status: GameStatus };
}

async function host(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response("Expected JSON", { status: 400 });
  }
  const game = parseHost(body);
  if (!game)
    return new Response("Expected a game: stamp, setup, commands and status", { status: 400 });
  const code = await env.LOBBY.getByName("lobby").claimCode();
  await env.ROOMS.getByName(code).create(code, game);
  return Response.json({ code } satisfies HostResponse);
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/rooms") {
      if (request.method === "GET") return Response.json(await env.LOBBY.getByName("lobby").list());
      if (request.method === "POST") return host(request, env);
      return new Response("Method not allowed", { status: 405 });
    }
    const room = /^\/api\/rooms\/([^/]+)$/.exec(url.pathname);
    if (room) {
      const code = room[1] ?? "";
      if (!isRoomCode(code)) return new Response("No such room", { status: 404 });
      if (request.method !== "DELETE") return new Response("Method not allowed", { status: 405 });
      await env.ROOMS.getByName(code).delete();
      // Last, and whether or not there was a room, so a listing never outlives its room.
      await env.LOBBY.getByName("lobby").remove(code);
      return new Response(null, { status: 204 });
    }
    const socket = /^\/api\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
    if (socket) {
      const code = socket[1] ?? "";
      if (!isRoomCode(code)) return new Response("No such room", { status: 404 });
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket upgrade", { status: 426 });
      }
      return env.ROOMS.getByName(code).fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
