/** The Worker's HTTP API: the list of games, and making a room for one. */
import type { HostRequest, HostResponse, RoomSummary } from "@rogues/server/protocol";

export async function listRooms(): Promise<RoomSummary[]> {
  const response = await fetch("/api/rooms");
  if (!response.ok) throw new Error(`The list of games didn't load (${response.status})`);
  return (await response.json()) as RoomSummary[];
}

export async function hostRoom(game: HostRequest): Promise<string> {
  const response = await fetch("/api/rooms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(game),
  });
  if (!response.ok) throw new Error(`The game couldn't be made (${response.status})`);
  return ((await response.json()) as HostResponse).code;
}

export function roomSocketUrl(code: string): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}/api/rooms/${code}/ws`;
}
