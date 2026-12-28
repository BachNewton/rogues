/**
 * The basic actions, a button each, in a column between the cards in play and
 * the hand: Attack, Pick lock and Sneak. One is picked up as a card is, and put
 * on the enemy or the room it is done to. One that something in the game stops
 * is chained; one with nothing to do it to is dimmed.
 *
 * A pure view of `actionsData`.
 */
import { actionStops, type RogueState } from "@rogues/engine";
import { againWords, sameSource } from "../ui/acting.ts";
import { BASIC_ACTIONS, type BasicAction } from "../ui/basicActions.ts";
import { Again, type AgainData, againData } from "./Again.tsx";
import type { BandEvents } from "./Band.tsx";
import { Chains } from "./Chains.tsx";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import type { Scene } from "./scene.ts";
import { takeKey } from "./takeKey.ts";

export const ACTION_NAMES: Record<BasicAction, { name: string; glyph: GlyphName }> = {
  attack: { name: "Attack", glyph: "attack" },
  pickLock: { name: "Pick lock", glyph: "lockpick" },
  sneak: { name: "Sneak", glyph: "sneak" },
};

export interface ActionData {
  action: BasicAction;
  ready: boolean;
  /** What in the game stops it, everywhere it could be done; null when nothing does. */
  stopped: string | null;
  /** It's held up, by a click or the keyboard. */
  selected: boolean;
  /** It's being dragged. */
  lifted: boolean;
  again: AgainData | null;
  cursor: boolean;
}

/** What in the game stops an action a rogue could take but for that, in words; null when nothing does, or it can be taken somewhere. */
export function actionStopped({ state }: Pick<Scene, "state">, action: BasicAction): string | null {
  const rogue = state.pending?.kind === "action" ? state.pending.players[0] : undefined;
  if (!rogue || state.pending?.options.some((o) => o.kind === action)) return null;
  const stops = actionStops(state, rogue).filter((s) => s.action === action);
  return [...new Set(stops.map((s) => s.plain))].join("\n") || null;
}

export function actionsData(scene: Scene, rogue: RogueState): ActionData[] {
  const { state, ui } = scene;
  const acting = state.pending?.kind === "action" && state.pending.players[0] === rogue.id;
  return BASIC_ACTIONS.map((action) => {
    const source = { kind: "action", action } as const;
    const taken = acting && ui.taken && sameSource(ui.taken.source, source) ? ui.taken.how : null;
    return {
      action,
      ready: acting && (state.pending?.options.some((o) => o.kind === action) ?? false),
      stopped: acting ? actionStopped(scene, action) : null,
      selected: taken === "click",
      lifted: taken === "drag",
      again: acting ? againData(ui, againWords(ui.taken, source)) : null,
      cursor: ui.cursorVisible && ui.cursor.zone === "action" && ui.cursor.action === action,
    };
  });
}

/** One action's button's face, on the button and as it is dragged. */
export function ActionFace({
  action,
  stopped = false,
}: {
  action: BasicAction;
  stopped?: boolean;
}) {
  const { name, glyph } = ACTION_NAMES[action];
  return (
    <span className="r-act-face" data-stopped={stopped || undefined}>
      <Glyph name={glyph} />
      {stopped && <Chains on="button" />}
      <span className="r-act-name">{name}</span>
    </span>
  );
}

export function ActionsView({
  actions,
  events,
}: {
  actions: ActionData[];
  events?: BandEvents | undefined;
}) {
  // An action aims at something else: pointing at its button alone is pointing at nothing the others can see.
  const { onKeyDown } = events?.({ kind: "answer" }) ?? {};
  return (
    <section className="r-acts" aria-label="Actions">
      {actions.map((a) => (
        <button
          type="button"
          key={a.action}
          className="r-act"
          data-take={takeKey.key({ kind: "action", action: a.action })}
          data-details={detailsKey.action(a.action)}
          data-ready={a.ready}
          data-stopped={a.stopped !== null}
          data-selected={a.selected}
          data-lifted={a.lifted}
          data-cursor={a.cursor}
          aria-disabled={!a.ready}
          aria-description={a.stopped ?? undefined}
          onKeyDown={onKeyDown}
        >
          <ActionFace action={a.action} stopped={a.stopped !== null} />
        </button>
      ))}
      <Again again={actions.find((a) => a.again)?.again ?? null} />
    </section>
  );
}
