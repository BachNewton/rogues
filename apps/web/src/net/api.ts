/** The Worker's HTTP API: the list of games, making a room for one, and deleting one. */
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

/** Deletes a game for good. One that is gone already is no failure. */
export async function deleteRoom(code: string): Promise<void> {
  const response = await fetch(`/api/rooms/${code}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`The game ${code} couldn't be deleted (${response.status})`);
}

export function roomSocketUrl(code: string): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}/api/rooms/${code}/ws`;
}
