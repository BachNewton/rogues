/**
 * The site's Worker. Static files (the web client) are served by Workers static
 * assets before this runs; only `/api/*` reaches it:
 *
 * - `GET    /api/rooms?codes=A,B`   the campaigns someone is in now, and those of these there are
 * - `POST   /api/rooms`             makes a room for a new campaign and returns its code
 * - `DELETE /api/rooms/<code>`      deletes a campaign for good
 * - `GET    /api/rooms/<code>/ws`   a room's WebSocket
 */

import type { Lobby } from "./lobby.ts";
import type { HostResponse } from "./protocol.ts";
import { isRoomCode } from "./protocol.ts";
import type { Room } from "./room.ts";

export { Lobby } from "./lobby.ts";
export { Room } from "./room.ts";

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  LOBBY: DurableObjectNamespace<Lobby>;
}

async function make(env: Env): Promise<Response> {
  const code = await env.LOBBY.getByName("lobby").claimCode();
  await env.ROOMS.getByName(code).create(code);
  return Response.json({ code } satisfies HostResponse);
}

async function list(url: URL, env: Env): Promise<Response> {
  const codes = (url.searchParams.get("codes") ?? "").split(",").filter(isRoomCode);
  return Response.json(await env.LOBBY.getByName("lobby").list(codes));
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/rooms") {
      if (request.method === "GET") return list(url, env);
      if (request.method === "POST") return make(env);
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
