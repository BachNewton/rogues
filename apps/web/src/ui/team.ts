/**
 * Choosing the rogues for a new game, on the title screen: any of them, from
 * one to `MAX_ROGUES`, each at most once. The order they're chosen in is their seat
 * order. The last team this device started with is kept on it, so the picker
 * opens on it next time.
 */
import { allRogueDefs, MAX_ROGUES, type RogueId } from "@rogues/engine";
import { newGame } from "./rooms.ts";
import { useUi } from "./store.ts";

/** Per device: the rogues of the last new game made here, in seat order. */
const TEAM_KEY = "rogues.lastTeam.v1";

/** The rogues there are to choose from, in the order the picker shows them. */
export function teamChoices(): RogueId[] {
  return allRogueDefs().map((r) => r.id);
}

/** How many tiles the picker has to a row, as it is laid out now: fewer in a narrow window. */
export function teamColumns(): number {
  // Nothing is laid out outside a browser.
  const tiles = [...(document.querySelectorAll?.<HTMLElement>(".r-team-rogue") ?? [])];
  return tiles.filter((tile) => tile.offsetTop === tiles[0]?.offsetTop).length || 3;
}

function savedTeam(): RogueId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(TEAM_KEY) ?? "[]");
    if (!Array.isArray(saved)) return [];
    const choices = teamChoices();
    return [...new Set(saved.filter((id): id is RogueId => choices.includes(id)))].slice(
      0,
      MAX_ROGUES,
    );
  } catch {
    return [];
  }
}

function saveTeam(team: readonly RogueId[]): void {
  try {
    localStorage.setItem(TEAM_KEY, JSON.stringify(team));
  } catch {
    // Not kept: the picker opens empty next time.
  }
}

/** Opens the picker on the last team this device used, with the cursor on Start when there is one. */
export function openTeam(): void {
  const team = savedTeam();
  useUi.getState().setTitle("team");
  useUi.setState({ team, teamTile: 0, titleIndex: team.length > 0 ? teamChoices().length : 0 });
}

/** Adds a rogue to the team, in the next seat, or takes them out of it. A full team takes no more, and says so. */
export function toggleTeamRogue(rogue: RogueId): void {
  const { team, setTeam } = useUi.getState();
  const full = team.length >= MAX_ROGUES && !team.includes(rogue);
  useUi.setState({ titleNotice: full ? "Four rogues at most: take one out first." : null });
  if (full) return;
  setTeam(team.includes(rogue) ? team.filter((r) => r !== rogue) : [...team, rogue]);
}

/** Makes the game with the team chosen, once there is one. */
export function startTeam(): void {
  const { team } = useUi.getState();
  if (team.length === 0) return;
  saveTeam(team);
  void newGame(team);
}
