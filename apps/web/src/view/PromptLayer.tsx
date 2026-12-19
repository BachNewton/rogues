/** Reaction windows and choices: the engine is waiting on an answer before play goes on. */
import { getRogueDef, type Option, type Trigger, testStatus } from "@rogues/engine";
import { cardDef, rogueById, rogueName } from "../game/describe.ts";
import { useGame } from "../game/store.ts";
import { promptOptions } from "../ui/menuModel.ts";
import { OptionRow } from "./Menus.tsx";

function TriggerContext({ trigger }: { trigger: Trigger }) {
  const state = useGame((s) => s.state);
  switch (trigger.kind) {
    case "beforeTest":
    case "afterRoll": {
      const test = trigger.test;
      const { total, result } = testStatus(state, test);
      const who = rogueName(rogueById(state, test.rogue));
      return (
        <span className="r-menu-text">
          {who}: {test.label}, needs {test.target}.{" "}
          {test.dice
            ? `Rolled ${test.dice[0]} and ${test.dice[1]}: total ${total}, ${result?.success ? "succeeding" : "failing"}.`
            : `Adds ${total} to 2d6.`}
        </span>
      );
    }
    case "wouldTakeDamage":
      return (
        <span className="r-menu-text">
          {rogueName(rogueById(state, trigger.rogue))} is about to take {trigger.amount} damage (
          {trigger.source}).
        </span>
      );
    case "encounterDrawn": {
      const def = cardDef(state, trigger.card);
      return (
        <span className="r-menu-text">
          {rogueName(rogueById(state, trigger.rogue))} drew {def.name}: {def.text || "an enemy"}
        </span>
      );
    }
    case "afterMove":
      return (
        <span className="r-menu-text">
          {rogueName(rogueById(state, trigger.rogue))} just moved.
        </span>
      );
    case "startOfRound":
      return <span className="r-menu-text">Round {state.round} is starting.</span>;
  }
}

function optionDetail(option: Option) {
  const state = useGame.getState().state;
  if (option.card === undefined || option.kind === "pass") return null;
  const def = cardDef(state, option.card);
  return <span className="r-prompt-who">{def.text}</span>;
}

export function PromptLayer() {
  const state = useGame((s) => s.state);
  const prompt = state.pending;
  if (!prompt || prompt.kind === "action") return null;
  const ordered = promptOptions(prompt);
  let index = 0;
  return (
    <div className="r-prompt-layer">
      <div className="r-prompt r-panel" role="dialog" aria-label={prompt.message}>
        <div className="r-menu-head">
          <span className="r-menu-title">{prompt.message}</span>
          {prompt.trigger && <TriggerContext trigger={prompt.trigger} />}
        </div>
        {prompt.players.map((player) => {
          const def = getRogueDef(rogueById(state, player).defId);
          const mine = ordered.filter((o) => o.player === player);
          return (
            <div key={player} className="r-prompt-group">
              <span className="r-prompt-who">
                <span className="r-swatch" data-class={def.classes[0]} />
                <span className="r-swatch" data-class={def.classes[1]} />
                {def.name}
              </span>
              {mine.map((o) => {
                const i = index++;
                return (
                  <div key={o.id}>
                    <OptionRow option={o} index={i} />
                    {optionDetail(o)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
