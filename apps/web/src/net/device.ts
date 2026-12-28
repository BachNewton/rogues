/**
 * What this device keeps for the player between visits, in localStorage: the
 * name they go by, an id that says it's them whatever name they go by, and the
 * campaigns they have held a rogue in, with the rogues they last held there.
 * Clearing the browser's data forgets it all; the campaigns are still in their
 * rooms, at their addresses.
 */
import type { RogueId } from "@rogues/engine";
import type { RoomCode } from "@rogues/server/protocol";

const NAME_KEY = "rogues.playerName.v1";
const WHO_KEY = "rogues.player.v1";
const CAMPAIGNS_KEY = "rogues.campaigns.v1";

/** The most campaigns remembered: past it, the one longest unplayed is forgotten. */
export const REMEMBERED_MAX = 100;

export interface RememberedCampaign {
  code: RoomCode;
  seats: RogueId[];
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: it lasts until the page closes.
  }
}

/** The name the player gave themselves; "" until they give one. */
export function savedName(): string {
  return read(NAME_KEY) ?? "";
}

export function saveName(name: string): void {
  write(NAME_KEY, name);
}

let who: string | null = null;

/** This device's player, by an id made the first time it's asked for. */
export function deviceId(): string {
  who ??= read(WHO_KEY);
  if (!who) {
    who = crypto.randomUUID();
    write(WHO_KEY, who);
  }
  return who;
}

/** The campaigns played on this device, the last one played first. */
export function rememberedCampaigns(): RememberedCampaign[] {
  try {
    const saved: unknown = JSON.parse(read(CAMPAIGNS_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(
      (c): c is RememberedCampaign => typeof c?.code === "string" && Array.isArray(c.seats),
    );
  } catch {
    return [];
  }
}

/** Remembers the rogues the player holds in a campaign, once they have held any there. */
export function rememberCampaign(code: RoomCode, seats: readonly RogueId[]): void {
  const known = rememberedCampaigns();
  if (seats.length === 0 && !known.some((c) => c.code === code)) return;
  const others = known.filter((c) => c.code !== code);
  const now = [{ code, seats: [...seats] }, ...others].slice(0, REMEMBERED_MAX);
  write(CAMPAIGNS_KEY, JSON.stringify(now));
}

export function forgetCampaign(code: RoomCode): void {
  const now = rememberedCampaigns().filter((c) => c.code !== code);
  write(CAMPAIGNS_KEY, JSON.stringify(now));
}
