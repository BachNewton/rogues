/** The Worker's HTTP API: the list of campaigns, making a room for one, and deleting one. */
import type { HostResponse, RoomCode, RoomSummary } from "@rogues/server/protocol";

/** The campaigns someone is in now, then those of these that nobody is in, for as long as they exist. */
export async function listRooms(codes: readonly RoomCode[]): Promise<RoomSummary[]> {
  const response = await fetch(`/api/rooms?codes=${codes.join(",")}`);
  if (!response.ok) throw new Error(`The campaigns didn't load (${response.status})`);
  return (await response.json()) as RoomSummary[];
}

export async function makeRoom(): Promise<RoomCode> {
  const response = await fetch("/api/rooms", { method: "POST" });
  if (!response.ok) throw new Error(`The campaign couldn't be made (${response.status})`);
  return ((await response.json()) as HostResponse).code;
}

/** Deletes a campaign for good. One that is gone already is no failure. */
export async function deleteRoom(code: RoomCode): Promise<void> {
  const response = await fetch(`/api/rooms/${code}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`The campaign couldn't be deleted (${response.status})`);
}

export function roomSocketUrl(code: RoomCode): string {
  const scheme = location.protocol === "https:" ? "wss" : "ws";
  return `${scheme}://${location.host}/api/rooms/${code}/ws`;
}
