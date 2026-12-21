/**
 * The Resolution panel: whatever is being resolved, at the bottom centre above
 * the hand, sized to its content. A test waiting for its roll, a reaction window
 * with its trigger on stage, a choice, or the result of the test just resolved.
 * Nothing is resolving: no panel.
 *
 * Responses are played from the cards themselves, which light up where they
 * are; the panel offers only the decisions with no object: Roll, Pass, a
 * choice's answers. Every number comes from the engine (`testStatus`, the log).
 */
import {
  type CardState,
  cardStates,
  type GameState,
  getRogueDef,
  type RogueState,
  type SkillTest,
  type TestResult,
  type Trigger,
  testStatus,
} from "@rogues/engine";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cardDef, location, percent, rogueById, shownSide, viewedRogue } from "../game/describe.ts";
import { effectLines } from "../game/events.ts";
import { type LastResult, onBeforeChoose, useGame } from "../game/store.ts";
import { useOnline } from "../net/online.ts";
import { type PanelEntry, panelEntries, sheetOption } from "../ui/menuModel.ts";
import { type Device, useUi } from "../ui/store.ts";
import { CardFace, CardThumb } from "./Card.tsx";
import { Glyph } from "./Glyph.tsx";
import { flyFrom } from "./motion.ts";

const CONFIRM_HINT: Record<Device, string | null> = {
  keyboard: "Enter",
  mouse: "Enter",
  touch: null,
  gamepad: "A",
};

// ── Pieces ───────────────────────────────────────────────────────────────────

function Who({ rogue }: { rogue: RogueState }) {
  const def = getRogueDef(rogue.defId);
  return (
    <span className="r-res-who">
      <span className="r-swatch" data-class={def.classes[0]} />
      <span className="r-swatch" data-class={def.classes[1]} />
      {def.name}
    </span>
  );
}

/** A rogue's two class colours, in a thumbnail-sized square: their own ability, where a card would show its art. */
function RogueMark({ rogue }: { rogue: RogueState }) {
  const def = getRogueDef(rogue.defId);
  return (
    <span
      className="r-rogue-mark"
      aria-hidden="true"
      style={
        {
          "--r-k1": `var(--r-class-${def.classes[0]})`,
          "--r-k2": `var(--r-class-${def.classes[1]})`,
        } as React.CSSProperties
      }
    >
      {def.name[0]}
    </span>
  );
}

/** "Pick a lock · Front Office · Lydia" */
function TestTitle({ state, test }: { state: GameState; test: SkillTest }) {
  const place = test.cell ? shownSide(location(state, test.cell)).name : null;
  return (
    <div className="r-res-title">
      <span>{test.label}</span>
      {place && <span className="r-res-sep">{place}</span>}
      <span className="r-res-sep">
        <Who rogue={rogueById(state, test.rogue)} />
      </span>
    </div>
  );
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Die({ value, index }: { value: number; index: number }) {
  return (
    <span
      className="r-die"
      role="img"
      aria-label={String(value)}
      style={{ "--i": index } as React.CSSProperties}
    >
      {Array.from({ length: 9 }, (_, k) => k).map((k) => (
        <span key={k} className="r-die-pip" data-on={PIPS[value]?.includes(k) ?? false} />
      ))}
    </span>
  );
}

function signed(n: number): string {
  return n < 0 ? `− ${-n}` : `+ ${n}`;
}

/**
 * A test's numbers: what it needs, what it adds up to and its odds before the
 * roll; the dice, the total and the outcome after it. `final` is the outcome the
 * engine logged when the test resolved; without it, a rolled test's outcome is
 * as it stands, and responses can still change it.
 */
function TestNumbers({
  state,
  test,
  final,
}: {
  state: GameState;
  test: SkillTest;
  final?: TestResult;
}) {
  const status = testStatus(state, test);
  const result = final ?? status.result;
  const dice = final?.dice ?? test.dice;
  const sum = status.terms.map((t) => `${signed(t.value)} ${t.label}`).join(" ");
  return (
    <div className="r-res-test">
      <span className="r-need">
        <span className="r-need-label">Need</span>
        <span className="r-need-value">{status.target}</span>
      </span>
      <div className="r-res-sum">
        {dice ? (
          <>
            <span className="r-dice" key={`${test.id}:${dice[0]}:${dice[1]}`}>
              <Die value={dice[0]} index={0} />
              <Die value={dice[1]} index={1} />
            </span>
            <span>
              {sum} = <b>{result?.total ?? status.total}</b> vs {status.target}
            </span>
          </>
        ) : (
          <span>2d6 {sum}</span>
        )}
      </div>
      {result ? (
        <span
          className="r-outcome"
          data-success={result.success}
          data-final={final !== undefined}
          role="status"
        >
          <Glyph name={result.success ? "success" : "failure"} />
          {final
            ? result.success
              ? "Success"
              : "Failure"
            : result.success
              ? "Succeeding"
              : "Failing"}
        </span>
      ) : (
        <div className="r-odds">
          <span className="r-odds-bar" aria-hidden="true">
            <span style={{ width: percent(status.chance) }} />
          </span>
          <span>{percent(status.chance)} chance to succeed</span>
        </div>
      )}
    </div>
  );
}

/**
 * Each boost added to the test, as a row: the card's art (or, for a rogue's own
 * ability, the rogue's colours), its name and what it adds.
 */
function Boosts({ state, test }: { state: GameState; test: SkillTest }) {
  const shown = test.boosts.filter(
    (b) => b.amount !== 0 || b.bonusDamage !== 0 || b.extraLocks !== 0,
  );
  if (shown.length === 0) return null;
  return (
    <div className="r-boosts">
      {shown.map((b, i) => {
        const extras = [
          b.amount !== 0 ? signed(b.amount).replace(" ", "") : null,
          b.bonusDamage !== 0 ? `${signed(b.bonusDamage).replace(" ", "")} damage` : null,
          b.extraLocks !== 0
            ? `${signed(b.extraLocks).replace(" ", "")} lock${b.extraLocks === 1 ? "" : "s"}`
            : null,
        ].filter(Boolean);
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: boosts are append-only
            key={i}
            className="r-boost"
            data-uid={b.card ?? undefined}
          >
            {b.card !== null && <CardThumb state={state} uid={b.card} />}
            {b.card === null && b.rogueAbility && (
              <RogueMark rogue={rogueById(state, b.rogueAbility)} />
            )}
            <span className="r-boost-name">{b.label}</span>
            <span className="r-boost-value">{extras.join(" · ")}</span>
          </div>
        );
      })}
    </div>
  );
}

/** What starts a window, shown on stage: an encounter card, incoming damage, a move, a new round. */
function TriggerStage({ state, trigger }: { state: GameState; trigger: Trigger }) {
  switch (trigger.kind) {
    case "beforeTest":
    case "afterRoll":
      return null;
    case "encounterDrawn":
      return (
        <div className="r-res-line">
          <Who rogue={rogueById(state, trigger.rogue)} /> drew {cardDef(state, trigger.card).name}
        </div>
      );
    case "wouldTakeDamage": {
      const from = {
        enemy: " from an enemy",
        danger: " from a danger",
        fatigue: " from fatigue",
        other: "",
      }[trigger.source];
      return (
        <div className="r-res-stage-line">
          <span className="r-res-big" data-tone="danger">
            <Glyph name="damage" />−{trigger.amount}
          </span>
          <span>
            <Who rogue={rogueById(state, trigger.rogue)} /> is about to take {trigger.amount} damage
            {from}
          </span>
        </div>
      );
    }
    case "afterMove": {
      const rogue = rogueById(state, trigger.rogue);
      const place = rogue.location ? shownSide(location(state, rogue.location)).name : null;
      return (
        <div className="r-res-stage-line">
          <span className="r-res-big">
            <Glyph name="move" />
          </span>
          <span>
            <Who rogue={rogue} /> moved{place ? ` to ${place}` : ""}
          </span>
        </div>
      );
    }
    case "startOfRound":
      return <div className="r-res-title">Round {state.round} is starting</div>;
  }
}

/** The encounter card being resolved, if one is: on stage beside whatever it asks. */
function encounterOnStage(state: GameState, trigger: Trigger | undefined): number | null {
  if (trigger?.kind === "encounterDrawn") return trigger.card;
  return state.resolving.at(-1) ?? null;
}

function Buttons({ entries, device }: { entries: PanelEntry[]; device: Device }) {
  const state = useGame((s) => s.state);
  const menuIndex = useUi((s) => s.menuIndex);
  const cursorVisible = useUi((s) => s.cursorVisible);
  const hint = CONFIRM_HINT[device];
  if (entries.length === 0) return null;
  return (
    <div className="r-res-buttons">
      {entries.map((entry, i) => {
        const focused = i === menuIndex;
        const key = entry.kind === "option" ? entry.option.id : `view:${entry.rogue}`;
        const primary = entry.kind === "option" && entry.option.kind === "roll";
        return (
          <button
            key={key}
            type="button"
            className="r-button r-res-button"
            data-kind={entry.kind === "option" ? entry.option.kind : "view"}
            data-primary={primary}
            data-focused={focused && cursorVisible}
            onPointerEnter={() => useUi.getState().setMenuIndex(i)}
            onClick={() => {
              if (entry.kind === "view") useUi.getState().setViewRogue(entry.rogue);
              else useGame.getState().choose(entry.option);
            }}
          >
            {entry.kind === "option" ? (
              entry.option.label
            ) : (
              <>
                <Who rogue={rogueById(state, entry.rogue)} /> can respond
              </>
            )}
            {focused && hint && <span className="r-key">{hint}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** One plain line on how to respond, when the rogue on screen has a card lit up. */
function hintFor(prompt: GameState["pending"], ready: CardState[], sheet: boolean): string | null {
  if (!prompt || (ready.length === 0 && !sheet)) return null;
  const what =
    ready.length === 0 ? "your character sheet" : sheet ? "a card or your sheet" : "a card";
  if (prompt.kind === "test") return `Boost before rolling: click ${what} that's lit up`;
  if (prompt.kind === "window") return `To respond, click ${what} that's lit up`;
  return null;
}

// ── The panel ────────────────────────────────────────────────────────────────

function PromptBody({ state, viewed }: { state: GameState; viewed: RogueState | null }) {
  const device = useUi((s) => s.device);
  const seated = useOnline((s) => s.seat !== null);
  const prompt = state.pending;
  if (!prompt) return null;
  const trigger = prompt.trigger;
  const test =
    trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll" ? trigger.test : null;
  const encounter = encounterOnStage(state, trigger);
  const entries = panelEntries(state, viewed?.id ?? null, seated);
  const ready = viewed ? cardStates(state, viewed.id).filter((c) => c.status === "ready") : [];
  const hint = hintFor(prompt, ready, viewed !== null && sheetOption(state, viewed.id) !== null);
  return (
    <div className="r-res-body" data-staged={encounter !== null}>
      {encounter !== null && (
        <div className="r-res-stage">
          <CardFace state={state} uid={encounter} size="large" />
        </div>
      )}
      <div className="r-res-main">
        {prompt.kind === "choice" ? (
          <div className="r-res-title">{prompt.message}</div>
        ) : test ? (
          <TestTitle state={state} test={test} />
        ) : (
          trigger && <TriggerStage state={state} trigger={trigger} />
        )}
        {test && <TestNumbers state={state} test={test} />}
        {test && <Boosts state={state} test={test} />}
        {hint && <div className="r-res-hint">{hint}</div>}
        <Buttons entries={entries} device={device} />
      </div>
    </div>
  );
}

function ResultBody({ state, last }: { state: GameState; last: LastResult }) {
  const effects = effectLines(state, last.effects).slice(0, 3);
  return (
    <div className="r-res-body">
      <div className="r-res-main">
        <TestTitle state={state} test={last.test} />
        <TestNumbers state={state} test={last.test} final={last.result} />
        {effects.length > 0 && (
          <div className="r-res-effects">
            {effects.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ResolutionPanel() {
  const state = useGame((s) => s.state);
  const last = useGame((s) => s.lastResult);
  const menu = useUi((s) => s.menu);
  const picked = useUi((s) => s.viewRogue);
  const seat = useOnline((s) => s.seat);
  const dragging = useUi((s) => s.dragging);
  const ref = useRef<HTMLElement>(null);
  const height = useRef(0);

  const prompt = state.pending;
  const asking = prompt !== null && prompt.kind !== "action";
  // A result stays until the next answer, unless a menu is open over its place.
  const showing = asking ? "prompt" : last && !menu && !state.result ? "result" : null;
  const showingResult = useRef(false);
  showingResult.current = showing === "result";

  // The panel grows and shrinks to its content.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) {
      height.current = 0;
      return;
    }
    const now = el.offsetHeight;
    if (height.current > 0 && Math.abs(now - height.current) > 2) {
      el.animate([{ height: `${height.current}px` }, { height: `${now}px` }], {
        duration: 180,
        easing: "ease-out",
      });
    }
    height.current = now;
  });

  // The next answer settles a result into Recent.
  useEffect(
    () =>
      onBeforeChoose(() => {
        if (showingResult.current) {
          flyFrom(ref.current, [{ selector: ".r-recent-line", fade: true }]);
        }
      }),
    [],
  );

  if (!showing) return null;
  const viewed = viewedRogue(state, picked, seat);
  return (
    <section
      ref={ref}
      className="r-resolution r-panel"
      data-showing={showing}
      data-drop={dragging?.zone === "play"}
      data-over={dragging?.zone === "play" && dragging.over}
      aria-label={showing === "result" ? "Result" : (prompt?.message ?? "")}
    >
      {showing === "prompt" ? (
        <PromptBody state={state} viewed={viewed} />
      ) : (
        last && <ResultBody state={state} last={last} />
      )}
    </section>
  );
}
