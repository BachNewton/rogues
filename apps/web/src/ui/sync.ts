/**
 * Keeps the UI in step with the game: a rogue's turn puts the map cursor on
 * their room (the cursor, never the camera, which only the player moves); a new or changed prompt clears the picked
 * hand, and a window, test or choice starts with its first button focused and
 * the cursor off the cards, so a stray confirm can't play a card it didn't mean to.
 */
import type { Prompt } from "@rogues/engine";
import { useGame } from "../game/store.ts";
import { useUi } from "./store.ts";

function promptKey(prompt: Prompt | null): string {
  if (!prompt) return "";
  return `${prompt.kind}|${prompt.message}|${prompt.options.map((o) => o.id).join(",")}`;
}

useGame.subscribe((now, before) => {
  const { activeRogue, rogues } = now.state;
  if (activeRogue === before.state.activeRogue) return;
  const cell = rogues.find((r) => r.id === activeRogue)?.location;
  const ui = useUi.getState();
  if (cell) ui.setCursor({ zone: "map", cell }, ui.cursorVisible);
});

useGame.subscribe((now, before) => {
  const prompt = now.state.pending;
  if (promptKey(prompt) === promptKey(before.state.pending)) return;
  const ui = useUi.getState();
  if (ui.viewRogue !== null) useUi.setState({ viewRogue: null });
  if (!prompt || prompt.kind === "action") return;
  const cell = now.state.rogues.find((r) => r.id === prompt.players[0])?.location;
  useUi.setState({
    menu: null,
    menuIndex: 0,
    ...(ui.cursor.zone !== "map" && cell ? { cursor: { zone: "map", cell } } : {}),
  });
});
