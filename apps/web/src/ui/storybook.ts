/**
 * The storybook the players choose a scenario from: a page for each, in order.
 * A scenario's name and objectives are the engine's. Its picture and its story
 * are here, and where one is null the page shows, in plain sight, that it is
 * still to come. The picture's credit is in `credits.ts`.
 */
import { getScenario } from "@rogues/engine";
import jailbreak from "../assets/storybook/jailbreak.webp";
import warrens from "../assets/storybook/warrens.webp";

export interface StoryPage {
  /** What the room knows the page by: its scenario's id. */
  id: string;
  /** Whether there is a scenario to play: a page without one only keeps its place. */
  playable: boolean;
  name: string;
  /** The picture's address. */
  picture: string | null;
  /** What the picture shows, for whoever can't see it. */
  shows: string | null;
  story: string | null;
  objectives: readonly { id: string; name: string }[];
}

function scenarioPage(id: string, page: Pick<StoryPage, "picture" | "shows" | "story">): StoryPage {
  const { name, objectives } = getScenario(id);
  return {
    id,
    playable: true,
    name,
    ...page,
    objectives: objectives.map((o) => ({ id: o.id, name: o.name })),
  };
}

export const STORYBOOK: readonly StoryPage[] = [
  scenarioPage("jailbreak", {
    picture: jailbreak,
    shows: "A prisoner in red, chained by the wrists, sits bowed on the stones of a cell",
    story: null,
  }),
  scenarioPage("warrens", {
    picture: warrens,
    shows: "Hooded figures by dark water, between high walls under a full moon",
    story: null,
  }),
  // The next scenario's place, until there is one.
  {
    id: "next",
    playable: false,
    name: "Next scenario",
    picture: null,
    shows: null,
    story: null,
    objectives: [],
  },
];

/** The place in the book of the page a room is at: its first, for none or one this version doesn't have. */
export function pageIndex(id: string | null): number {
  return Math.max(
    0,
    STORYBOOK.findIndex((page) => page.id === id),
  );
}

/** A scenario's name; its id, for one this version doesn't have. */
export function scenarioName(id: string): string {
  return STORYBOOK.find((page) => page.id === id)?.name ?? id;
}
