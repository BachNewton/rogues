/**
 * Each card's art, by card id. Art is presentation, so it lives in the client
 * rather than in the engine's content: a card's icon is the file named after its
 * id in `assets/card-icons/` (game-icons.net, credited in `credits.ts`; which
 * icon each is, and by whom, is in `sources.txt` there).
 */
const FILES = import.meta.glob<string>("../assets/card-icons/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

const ICONS = new Map(
  Object.entries(FILES).map(([path, url]) => [path.replace(/^.*\/|\.svg$/g, ""), url]),
);

/** The URL of a card's icon, or null if it has none. */
export function cardIcon(defId: string): string | null {
  return ICONS.get(defId) ?? null;
}
