/**
 * Keeps the UI in step with the game: a rogue's turn puts the map cursor on
 * their room (the cursor, never the camera, which only the player moves); a new or changed prompt clears the picked
 * hand, and a window, test or choice starts with its first button focused and
 * the cursor off the cards, so a stray confirm can't play a card it didn't mean to.
 * What the pointer was on is forgotten once it has gone from under it, and
 * what was picked up is put down.
 */
import { type Prompt, zoneOf } from "@rogues/engine";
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
  if (cell) useUi.setState({ cursor: { zone: "map", cell } });
});

// A thing that went from under the pointer (a card played, an enemy defeated) says nothing of leaving.
useGame.subscribe((now, before) => {
  if (now.state === before.state) return;
  const { hover, over } = useUi.getState();
  const at = (state: typeof now.state, uid: number) => JSON.stringify(zoneOf(state, uid));
  const gone =
    hover?.kind === "card"
      ? at(now.state, hover.card) !== at(before.state, hover.card)
      : hover?.kind === "enemy" && !now.state.enemies.some((e) => e.uid === hover.enemy);
  if (gone) useUi.setState({ hover: null });
  if (over !== null && promptKey(now.state.pending) !== promptKey(before.state.pending))
    useUi.setState({ over: null });
});

// Something just came to rest (a roll's result, what a room did): it shows until the player points at something anew.
useGame.subscribe((now, before) => {
  if (now.rest && now.rest !== before.rest) useUi.setState({ pointing: null });
});

useGame.subscribe((now, before) => {
  const prompt = now.state.pending;
  if (promptKey(prompt) === promptKey(before.state.pending)) return;
  const ui = useUi.getState();
  // What was picked up went to a place the last prompt offered.
  if (ui.taken || ui.ending) useUi.setState({ taken: null, ending: false });
  if (ui.viewRogue !== null) useUi.setState({ viewRogue: null });
  if (!prompt || prompt.kind === "action") return;
  const cell = now.state.rogues.find((r) => r.id === prompt.players[0])?.location;
  useUi.setState({
    menu: null,
    menuIndex: 0,
    ...(ui.cursor.zone !== "map" && cell ? { cursor: { zone: "map", cell } } : {}),
  });
});
