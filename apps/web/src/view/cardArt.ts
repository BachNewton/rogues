/**
 * Each card's art, by card id, and each location side's, by location id (a
 * location's front and back are separate ids, each with its own art). Art is
 * presentation, so it lives in the client rather than in the engine's content.
 * A card's art is the icon named after its id in `assets/card-icons/`
 * (game-icons.net, or drawn for the game); a location's is the engraving named after its id in
 * `assets/location-art/`. Both are credited in `credits.ts`, and `sources.txt`
 * beside each set names every file's source.
 */
const FILES = import.meta.glob<string>("../assets/card-icons/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

const LOCATION_FILES = import.meta.glob<string>("../assets/location-art/*.jpg", {
  eager: true,
  query: "?url",
  import: "default",
});

function byId(files: Record<string, string>): Map<string, string> {
  return new Map(
    Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.(svg|jpg)$/g, ""), url]),
  );
}

const ICONS = byId(FILES);
const LOCATION_ART = byId(LOCATION_FILES);

/** The URL of a card's icon, or null if it has none. */
export function cardIcon(defId: string): string | null {
  return ICONS.get(defId) ?? null;
}

/** The URL of a location side's art, or null if it has none. */
export function locationArt(defId: string): string | null {
  return LOCATION_ART.get(defId) ?? null;
}
