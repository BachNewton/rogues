/**
 * The Resolution panel's view: whatever is being resolved, at the bottom centre
 * above the hand, sized to its content. A test waiting for its roll, a reaction
 * window with its trigger on stage, a choice, or the result of the test just
 * resolved. A pure view: it draws only its props, which `resolutionData`
 * derives from a scene. Every number comes from the engine (`testStatus`, the log).
 *
 * Responses are played from the cards themselves, which light up where they
 * are; the panel offers only the decisions with no object: Roll, Pass, a
 * choice's answers.
 */
import {
  type CardState,
  cardStates,
  type GameState,
  getCardDef,
  type SkillTest,
  type TestResult,
  type Trigger,
  testStatus,
  type Uid,
} from "@rogues/engine";
import { useLayoutEffect, useRef } from "react";
import { location, percent, rogueById, shownSide, viewedRogue } from "../game/describe.ts";
import { effectLines } from "../game/events.ts";
import { type PanelEntry, panelEntries, sheetOption } from "../ui/menuModel.ts";
import type { Device } from "../ui/store.ts";
import { CardFace, CardThumb } from "./Card.tsx";
import { Glyph } from "./Glyph.tsx";
import { classColours, type RogueBadge, rogueBadge, Swatches } from "./RogueBadge.tsx";
import type { Scene } from "./scene.ts";

const CONFIRM_HINT: Record<Device, string | null> = {
  keyboard: "Enter",
  mouse: "Enter",
  touch: null,
  gamepad: "A",
};

// ── Data ─────────────────────────────────────────────────────────────────────

/** "Pick a lock · Front Office · Lydia" */
export interface TestTitleData {
  label: string;
  place: string | null;
  who: RogueBadge;
}

/** A test's numbers, as `testStatus` gives them. */
export interface TestNumbersData {
  /** Changes with each roll, so the dice land again. */
  rollKey: string;
  target: number;
  /** The terms added to the dice: "+ 3 Dexterity + 1 Good Luck Charm". */
  sum: string;
  dice: [number, number] | null;
  total: number;
  /** After the roll: the outcome, and whether it's final (the engine logged it) or as it stands. */
  outcome: { success: boolean; final: boolean } | null;
  chance: number;
}

/** A boost added to the test: the card's art (or the rogue's colours, for their own ability), its name and what it adds. */
export interface BoostRow {
  /** The card it came from, for the motion that flies a played card here. */
  uid: Uid | null;
  /** The card's def id, for its art. */
  art: string | null;
  /** The rogue, when it's their own ability. */
  mark: RogueBadge | null;
  label: string;
  value: string;
}

/** What heads the panel: a choice's question, a test's title, or what started the window. */
export type StageData =
  | { kind: "choice"; message: string }
  | { kind: "test"; title: TestTitleData }
  | { kind: "encounterDrawn"; who: RogueBadge; card: string }
  | { kind: "wouldTakeDamage"; who: RogueBadge; amount: number; from: string }
  | { kind: "afterMove"; who: RogueBadge; place: string | null }
  | { kind: "startOfRound"; round: number }
  | { kind: "none" };

export interface PanelButton {
  key: string;
  /** The option's kind, or "view" for another rogue's hand. */
  kind: string;
  /** Roll: the panel's main button. */
  primary: boolean;
  /** Highlighted for the keyboard and gamepad, with the cursor ring shown. */
  focused: boolean;
  /** The confirm key, on the highlighted button. */
  hint: string | null;
  /** An answer's label; null for another rogue's hand ("Lydia can respond"). */
  label: string | null;
  who: RogueBadge | null;
  entry: PanelEntry;
}

export type ResolutionData =
  | {
      showing: "prompt";
      label: string;
      /** The encounter card on stage, by def id. */
      encounter: string | null;
      stage: StageData;
      test: TestNumbersData | null;
      boosts: BoostRow[];
      hint: string | null;
      buttons: PanelButton[];
    }
  | {
      showing: "result";
      label: string;
      title: TestTitleData;
      test: TestNumbersData;
      effects: string[];
    };

/** Where a dragged card is: not over the panel, able to drop on it, or over it. */
export type DropState = "none" | "drop" | "over";

// ── Deriving it ──────────────────────────────────────────────────────────────

function signed(n: number): string {
  return n < 0 ? `− ${-n}` : `+ ${n}`;
}

function testTitle(state: GameState, test: SkillTest): TestTitleData {
  return {
    label: test.label,
    place: test.cell ? shownSide(location(state, test.cell)).name : null,
    who: rogueBadge(rogueById(state, test.rogue)),
  };
}

/**
 * A test's numbers: what it needs, what it adds up to and its odds before the
 * roll; the dice, the total and the outcome after it. `final` is the outcome the
 * engine logged when the test resolved; without it, a rolled test's outcome is
 * as it stands, and responses can still change it.
 */
function testNumbers(state: GameState, test: SkillTest, final?: TestResult): TestNumbersData {
  const status = testStatus(state, test);
  const result = final ?? status.result;
  const dice = final?.dice ?? test.dice;
  return {
    rollKey: dice ? `${test.id}:${dice[0]}:${dice[1]}` : `${test.id}`,
    target: status.target,
    sum: status.terms.map((t) => `${signed(t.value)} ${t.label}`).join(" "),
    dice,
    total: result?.total ?? status.total,
    outcome: result ? { success: result.success, final: final !== undefined } : null,
    chance: status.chance,
  };
}

function boostRows(state: GameState, test: SkillTest): BoostRow[] {
  return test.boosts
    .filter((b) => b.amount !== 0 || b.bonusDamage !== 0 || b.extraLocks !== 0)
    .map((b) => {
      const extras = [
        b.amount !== 0 ? signed(b.amount).replace(" ", "") : null,
        b.bonusDamage !== 0 ? `${signed(b.bonusDamage).replace(" ", "")} damage` : null,
        b.extraLocks !== 0
          ? `${signed(b.extraLocks).replace(" ", "")} lock${b.extraLocks === 1 ? "" : "s"}`
          : null,
      ].filter(Boolean);
      const card = b.card !== null ? state.cards[b.card] : undefined;
      return {
        uid: b.card,
        art: card?.defId ?? null,
        mark:
          b.card === null && b.rogueAbility ? rogueBadge(rogueById(state, b.rogueAbility)) : null,
        label: b.label,
        value: extras.join(" · "),
      };
    });
}

/** What starts a window, shown on stage: an encounter card, incoming damage, a move, a new round. */
function triggerStage(state: GameState, trigger: Trigger | undefined): StageData {
  switch (trigger?.kind) {
    case undefined:
    case "beforeTest":
    case "afterRoll":
      return { kind: "none" };
    case "encounterDrawn": {
      const card = state.cards[trigger.card];
      return {
        kind: "encounterDrawn",
        who: rogueBadge(rogueById(state, trigger.rogue)),
        card: card ? getCardDef(card.defId).name : "a card",
      };
    }
    case "wouldTakeDamage":
      return {
        kind: "wouldTakeDamage",
        who: rogueBadge(rogueById(state, trigger.rogue)),
        amount: trigger.amount,
        from: {
          enemy: " from an enemy",
          danger: " from a danger",
          fatigue: " from fatigue",
          other: "",
        }[trigger.source],
      };
    case "afterMove": {
      const rogue = rogueById(state, trigger.rogue);
      return {
        kind: "afterMove",
        who: rogueBadge(rogue),
        place: rogue.location ? shownSide(location(state, rogue.location)).name : null,
      };
    }
    case "startOfRound":
      return { kind: "startOfRound", round: state.round };
  }
}

/** The encounter card being resolved, if one is: on stage beside whatever it asks. */
function encounterOnStage(state: GameState, trigger: Trigger | undefined): string | null {
  const uid = trigger?.kind === "encounterDrawn" ? trigger.card : state.resolving.at(-1);
  return uid === undefined ? null : (state.cards[uid]?.defId ?? null);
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

/** What the panel shows for a scene; null when nothing is resolving and it isn't there. */
export function resolutionData({ state, lastResult, ui, seat }: Scene): ResolutionData | null {
  const prompt = state.pending;
  if (prompt && prompt.kind !== "action") {
    const viewed = viewedRogue(state, ui.viewRogue, seat);
    const trigger = prompt.trigger;
    const test =
      trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll" ? trigger.test : null;
    const ready = viewed ? cardStates(state, viewed.id).filter((c) => c.status === "ready") : [];
    const sheet = viewed !== null && sheetOption(state, viewed.id) !== null;
    const confirm = CONFIRM_HINT[ui.device];
    return {
      showing: "prompt",
      label: prompt.message,
      encounter: encounterOnStage(state, trigger),
      stage:
        prompt.kind === "choice"
          ? { kind: "choice", message: prompt.message }
          : test
            ? { kind: "test", title: testTitle(state, test) }
            : triggerStage(state, trigger),
      test: test ? testNumbers(state, test) : null,
      boosts: test ? boostRows(state, test) : [],
      hint: hintFor(prompt, ready, sheet),
      buttons: panelEntries(state, viewed?.id ?? null, seat !== null).map((entry, i) => ({
        key: entry.kind === "option" ? entry.option.id : `view:${entry.rogue}`,
        kind: entry.kind === "option" ? entry.option.kind : "view",
        primary: entry.kind === "option" && entry.option.kind === "roll",
        focused: i === ui.menuIndex && ui.cursorVisible,
        hint: i === ui.menuIndex ? confirm : null,
        label: entry.kind === "option" ? entry.option.label : null,
        who: entry.kind === "view" ? rogueBadge(rogueById(state, entry.rogue)) : null,
        entry,
      })),
    };
  }
  // A result stays until the next answer, unless a menu is open over its place.
  if (lastResult && !ui.menu && !state.result) {
    return {
      showing: "result",
      label: "Result",
      title: testTitle(state, lastResult.test),
      test: testNumbers(state, lastResult.test, lastResult.result),
      effects: effectLines(state, lastResult.effects).slice(0, 3),
    };
  }
  return null;
}

// ── Pieces ───────────────────────────────────────────────────────────────────

function Who({ who }: { who: RogueBadge }) {
  return (
    <span className="r-res-who">
      <Swatches classes={who.classes} />
      {who.name}
    </span>
  );
}

/** A rogue's two class colours, in a thumbnail-sized square: their own ability, where a card would show its art. */
function RogueMark({ who }: { who: RogueBadge }) {
  return (
    <span className="r-rogue-mark" aria-hidden="true" style={classColours(who.classes)}>
      {who.name[0]}
    </span>
  );
}

function TestTitle({ title }: { title: TestTitleData }) {
  return (
    <div className="r-res-title">
      <span>{title.label}</span>
      {title.place && <span className="r-res-sep">{title.place}</span>}
      <span className="r-res-sep">
        <Who who={title.who} />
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

function TestNumbers({ test }: { test: TestNumbersData }) {
  const { dice, outcome } = test;
  return (
    <div className="r-res-test">
      <span className="r-need">
        <span className="r-need-label">Need</span>
        <span className="r-need-value">{test.target}</span>
      </span>
      <div className="r-res-sum">
        {dice ? (
          <>
            <span className="r-dice" key={test.rollKey}>
              <Die value={dice[0]} index={0} />
              <Die value={dice[1]} index={1} />
            </span>
            <span>
              {test.sum} = <b>{test.total}</b> vs {test.target}
            </span>
          </>
        ) : (
          <span>2d6 {test.sum}</span>
        )}
      </div>
      {outcome ? (
        <span
          className="r-outcome"
          data-success={outcome.success}
          data-final={outcome.final}
          role="status"
        >
          <Glyph name={outcome.success ? "success" : "failure"} />
          {outcome.final
            ? outcome.success
              ? "Success"
              : "Failure"
            : outcome.success
              ? "Succeeding"
              : "Failing"}
        </span>
      ) : (
        <div className="r-odds">
          <span className="r-odds-bar" aria-hidden="true">
            <span style={{ width: percent(test.chance) }} />
          </span>
          <span>{percent(test.chance)} chance to succeed</span>
        </div>
      )}
    </div>
  );
}

function Boosts({ boosts }: { boosts: BoostRow[] }) {
  if (boosts.length === 0) return null;
  return (
    <div className="r-boosts">
      {boosts.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: boosts are append-only
        <div key={i} className="r-boost" data-uid={b.uid ?? undefined}>
          {b.art !== null && <CardThumb defId={b.art} />}
          {b.mark && <RogueMark who={b.mark} />}
          <span className="r-boost-name">{b.label}</span>
          <span className="r-boost-value">{b.value}</span>
        </div>
      ))}
    </div>
  );
}

function Stage({ stage }: { stage: StageData }) {
  switch (stage.kind) {
    case "none":
      return null;
    case "choice":
      return <div className="r-res-title">{stage.message}</div>;
    case "test":
      return <TestTitle title={stage.title} />;
    case "encounterDrawn":
      return (
        <div className="r-res-line">
          <Who who={stage.who} /> drew {stage.card}
        </div>
      );
    case "wouldTakeDamage":
      return (
        <div className="r-res-stage-line">
          <span className="r-res-big" data-tone="danger">
            <Glyph name="damage" />−{stage.amount}
          </span>
          <span>
            <Who who={stage.who} /> is about to take {stage.amount} damage
            {stage.from}
          </span>
        </div>
      );
    case "afterMove":
      return (
        <div className="r-res-stage-line">
          <span className="r-res-big">
            <Glyph name="move" />
          </span>
          <span>
            <Who who={stage.who} /> moved{stage.place ? ` to ${stage.place}` : ""}
          </span>
        </div>
      );
    case "startOfRound":
      return <div className="r-res-title">Round {stage.round} is starting</div>;
  }
}

function Buttons({
  buttons,
  onHover,
  onPress,
}: {
  buttons: PanelButton[];
  onHover: ((index: number) => void) | undefined;
  onPress: ((entry: PanelEntry) => void) | undefined;
}) {
  if (buttons.length === 0) return null;
  return (
    <div className="r-res-buttons">
      {buttons.map((b, i) => (
        <button
          key={b.key}
          type="button"
          className="r-button r-res-button"
          data-kind={b.kind}
          data-primary={b.primary}
          data-focused={b.focused}
          onPointerEnter={() => onHover?.(i)}
          onClick={() => onPress?.(b.entry)}
        >
          {b.who ? (
            <>
              <Who who={b.who} /> can respond
            </>
          ) : (
            b.label
          )}
          {b.hint && <span className="r-key">{b.hint}</span>}
        </button>
      ))}
    </div>
  );
}

// ── The panel ────────────────────────────────────────────────────────────────

export function ResolutionView({
  data,
  drop = "none",
  panelRef,
  onHover,
  onPress,
}: {
  /** What it shows; null: nothing is resolving, and there is no panel. */
  data: ResolutionData | null;
  drop?: DropState;
  panelRef?: React.RefObject<HTMLElement | null>;
  /** The pointer is over a button: it becomes the highlighted one. */
  onHover?: (index: number) => void;
  onPress?: (entry: PanelEntry) => void;
}) {
  const local = useRef<HTMLElement>(null);
  const ref = panelRef ?? local;
  const height = useRef(0);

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

  if (!data) return null;
  return (
    <section
      ref={ref}
      className="r-resolution r-panel"
      data-showing={data.showing}
      data-drop={drop !== "none"}
      data-over={drop === "over"}
      aria-label={data.label}
    >
      {data.showing === "prompt" ? (
        <div className="r-res-body" data-staged={data.encounter !== null}>
          {data.encounter !== null && (
            <div className="r-res-stage">
              <CardFace defId={data.encounter} size="large" />
            </div>
          )}
          <div className="r-res-main">
            <Stage stage={data.stage} />
            {data.test && <TestNumbers test={data.test} />}
            {data.test && <Boosts boosts={data.boosts} />}
            {data.hint && <div className="r-res-hint">{data.hint}</div>}
            <Buttons buttons={data.buttons} onHover={onHover} onPress={onPress} />
          </div>
        </div>
      ) : (
        <div className="r-res-body">
          <div className="r-res-main">
            <TestTitle title={data.title} />
            <TestNumbers test={data.test} />
            {data.effects.length > 0 && (
              <div className="r-res-effects">
                {data.effects.map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
