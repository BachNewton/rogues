/** Looks up content definitions by id. */
import type { CardDef, LocationDef, RogueDef, ScenarioDef } from "../defs.ts";
import { ENCOUNTER_CARDS } from "./encounterCards.ts";
import { JAILBREAK } from "./jailbreak.ts";
import { LOCATIONS } from "./locations.ts";
import { PLAYER_CARDS } from "./playerCards.ts";
import { ROGUES } from "./rogues.ts";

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
  cards ??= index<CardDef>("card", [...PLAYER_CARDS, ...ENCOUNTER_CARDS]);
  return lookup(cards, "card", id);
}

export function getLocationDef(id: string): LocationDef {
  locations ??= index("location", LOCATIONS);
  return lookup(locations, "location", id);
}

export function getRogueDef(id: string): RogueDef {
  rogues ??= index("rogue", ROGUES);
  return lookup(rogues, "rogue", id);
}

export function getScenario(id: string): ScenarioDef {
  scenarios ??= index("scenario", [JAILBREAK]);
  return lookup(scenarios, "scenario", id);
}

export function allCardDefs(): CardDef[] {
  return [...PLAYER_CARDS, ...ENCOUNTER_CARDS];
}

/** A location's text as printed: setup, then "On Reveal:", then its play text. */
export function printedText(def: LocationDef): string {
  return [def.setupText, def.revealText && `On Reveal: ${def.revealText}`, def.text]
    .filter(Boolean)
    .join(" ");
}

export function allLocationDefs(): LocationDef[] {
  return [...LOCATIONS];
}

export function allRogueDefs(): RogueDef[] {
  return [...ROGUES];
}
