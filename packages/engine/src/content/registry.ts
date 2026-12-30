/** Looks up content definitions by id. */
import type { CardDef, LocationDef, PlayerCardDef, RogueDef, ScenarioDef } from "../defs.ts";
import { JAILBREAK } from "./jailbreak.ts";
import { LOCATIONS } from "./locations.ts";
import { PLAYER_CARDS } from "./playerCards.ts";
import { ROGUES } from "./rogues.ts";
import { THREAT_CARDS } from "./threatCards.ts";
import { WARRENS } from "./warrens.ts";
import { WARRENS_BOSSES } from "./warrensBosses.ts";
import { WARRENS_LOCATIONS } from "./warrensLocations.ts";
import { WARRENS_THREATS } from "./warrensThreats.ts";

function index<T extends { id: string }>(kind: string, items: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (map.has(item.id)) throw new Error(`Duplicate ${kind} id: ${item.id}`);
    map.set(item.id, item);
  }
  return map;
}

// Built on first use, so content modules can import engine helpers without an import cycle at load time.
let cards: Map<string, CardDef> | undefined;
let locations: Map<string, LocationDef> | undefined;
let rogues: Map<string, RogueDef> | undefined;
let scenarios: Map<string, ScenarioDef> | undefined;

function lookup<T>(map: Map<string, T>, kind: string, id: string): T {
  const item = map.get(id);
  if (!item) throw new Error(`Unknown ${kind}: ${id}`);
  return item;
}

export function getCardDef(id: string): CardDef {
  cards ??= index<CardDef>("card", allCardDefs());
  return lookup(cards, "card", id);
}

export function getLocationDef(id: string): LocationDef {
  locations ??= index("location", allLocationDefs());
  return lookup(locations, "location", id);
}

export function getRogueDef(id: string): RogueDef {
  rogues ??= index("rogue", ROGUES);
  return lookup(rogues, "rogue", id);
}

export function getScenario(id: string): ScenarioDef {
  scenarios ??= index("scenario", [JAILBREAK, WARRENS]);
  return lookup(scenarios, "scenario", id);
}

export function allCardDefs(): CardDef[] {
  return [...PLAYER_CARDS, ...THREAT_CARDS, ...WARRENS_THREATS, ...WARRENS_BOSSES];
}

/** A location's On Reveal as the card prints it; null for one without. */
export function onRevealText(def: LocationDef): string | null {
  return def.revealText ? `On Reveal: ${def.revealText}` : null;
}

/**
 * What a player card says, whole, as printed: its Ranged keyword, what its
 * ability costs, then its rules.
 */
export function cardText({ ranged, abilities, text }: PlayerCardDef): string {
  return `${ranged ? "Ranged. " : ""}${abilities?.[0]?.costText ?? ""}${text}`;
}

/**
 * What a location says to a player: its On Reveal, then its other rules, as
 * printed. Every place that shows a location's text shows this. Its setup line
 * is left out: it says how to lay out a physical board.
 */
export function locationText(def: LocationDef): string {
  return [onRevealText(def), `${def.actions?.[0]?.costText ?? ""}${def.text}`]
    .filter(Boolean)
    .join(" ");
}

export function allLocationDefs(): LocationDef[] {
  return [...LOCATIONS, ...WARRENS_LOCATIONS];
}

export function allRogueDefs(): RogueDef[] {
  return [...ROGUES];
}
