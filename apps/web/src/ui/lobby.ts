/**
 * What can be done in a campaign's lobby, between scenarios: turning the
 * storybook to the scenario to play, taking rogues from the pool, and starting.
 * Anyone may do any of it, for everyone but the rogues: a player takes and gives
 * back only their own.
 */
import { allRogueDefs, MAX_ROGUES, type RogueId } from "@rogues/engine";
import type { Book, Player } from "@rogues/server/protocol";
import { holdSeats, setBook, startScenario, useOnline } from "../net/online.ts";
import { useUi } from "./store.ts";
import { pageIndex, STORYBOOK, type StoryPage } from "./storybook.ts";

/** Every rogue there is, in the order the pool lays them out. */
export function allRogues(): RogueId[] {
  return allRogueDefs().map((r) => r.id);
}

/** Every rogue someone holds, each once, in the order the room lists its players: the team, in seat order. */
export function teamOf(players: readonly { seats: readonly RogueId[] }[]): RogueId[] {
  return [...new Set(players.flatMap((p) => p.seats))];
}

/** Who holds what, as this tab knows it: its own seats even while the room can't say. */
export function tableOf(online: {
  players: readonly Player[];
  me: string | null;
  name: string;
  seats: readonly RogueId[];
}): { id: string; you: boolean; name: string; seats: readonly RogueId[] }[] {
  const { players, me, name, seats } = online;
  return [
    { id: me ?? "me", you: true, name, seats },
    ...players
      .filter((p) => p.id !== me)
      .map((p) => ({ id: p.id, you: false, name: p.name, seats: p.seats })),
  ];
}

/** The page the storybook is open at, or closed on. */
export function bookPage(book: Book): StoryPage {
  return STORYBOOK[pageIndex(book.page)] as StoryPage;
}

/** Whether there's room in the team for a rogue nobody has taken. */
export function teamHasRoom(): boolean {
  return teamOf(tableOf(useOnline.getState())).length < MAX_ROGUES;
}

/** Why the scenario can't start yet; null when it can. */
export function notReady(
  team: readonly RogueId[],
  book: Book,
): "scenario" | "none" | "many" | null {
  if (book.open || !bookPage(book).playable) return "scenario";
  if (team.length === 0) return "none";
  return team.length > MAX_ROGUES ? "many" : null;
}

/** Takes a rogue from the pool. */
export function takeRogue(rogue: RogueId): void {
  const { seats } = useOnline.getState();
  useUi.getState().setLifted(null);
  if (seats.includes(rogue) || !teamHasRoom()) return;
  holdSeats([...seats, rogue]);
}

/** Puts a rogue of the player's own back in the pool. */
export function giveBack(rogue: RogueId): void {
  const { seats } = useOnline.getState();
  useUi.getState().setLifted(null);
  if (seats.includes(rogue)) holdSeats(seats.filter((s) => s !== rogue));
}

/**
 * A click on a rogue in the pool, or on one of the player's own. The first
 * picks them up and commits to nothing; a second puts them where they can go.
 */
export function pressRogue(rogue: RogueId): void {
  const ui = useUi.getState();
  const mine = useOnline.getState().seats.includes(rogue);
  if (!mine && !teamHasRoom()) return;
  if (ui.lifted !== rogue) ui.setLifted(rogue);
  else if (mine) giveBack(rogue);
  else takeRogue(rogue);
}

/** Turns the storybook's page, as far as it goes. */
export function turnPage(by: -1 | 1): void {
  const { book } = useOnline.getState();
  const next = STORYBOOK[pageIndex(book.page) + by];
  if (book.open && next) setBook({ page: next.id, open: true });
}

/** Chooses the scenario the storybook is open at: the book closes on it. */
export function chooseScenario(): void {
  const { book } = useOnline.getState();
  const page = bookPage(book);
  if (book.open && page.playable) setBook({ page: page.id, open: false });
}

export function openBook(): void {
  const { book } = useOnline.getState();
  useUi.getState().setLifted(null);
  if (!book.open) setBook({ page: bookPage(book).id, open: true });
}

/** Begins the chosen scenario with every rogue taken, for everyone. */
export function startChosen(): void {
  const { players, book } = useOnline.getState();
  const team = teamOf(players);
  if (notReady(team, book) === null) startScenario(bookPage(book).id, team);
}
