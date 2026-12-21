/**
 * The Resolution panel's view: whatever is being resolved, at the bottom centre
 * above the hand, at one fixed size whatever it shows. A test waiting for its roll, a reaction
 * window with its trigger on stage, a choice, or the result of the test just
 * resolved. A pure view: it draws only its props, which `resolutionData`
 * derives from a scene. Every number comes from the engine (`testStatus`, the log).
 *
 * Responses are played from the cards themselves, which light up where they
 * are; the panel offers only the decisions with no object: Roll, Pass, a
 * choice's answers that aren't cards (a card answer is chosen on the card),
 * Back, which backs out of a test the player chose to start, and Done, which
 * puts a result away, always at its bottom right with the default rightmost.
 *
 * Like the game menu, its header (what's resolving) and its footer (the
 * actions) never scroll: only what's between them does, and never sideways.
 */
import {
  type CardState,
  cardStates,
  type EffectSource,
  type GameState,
  getCardDef,
  getRogueDef,
  type Prompt,
  printedText,
  type SkillTest,
  type TestResult,
  type Trigger,
  testStatus,
  type Uid,
} from "@rogues/engine";
import {
  location,
  percent,
  rogueById,
  shownSide,
  signed,
  termsText,
  viewedRogue,
} from "../game/describe.ts";
import { effectLines } from "../game/events.ts";
import {
  answersOnMap,
  cardUnder,
  type PanelEntry,
  panelEntries,
  sheetOption,
} from "../ui/menuModel.ts";
import type { Device } from "../ui/store.ts";
import { CardFace, CardThumb } from "./Card.tsx";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { type RogueBadge, RogueName, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import { type Scene, viewerOf } from "./scene.ts";

const CONFIRM_HINT: Record<Device, string | null> = {
  keyboard: "Enter",
  mouse: "Enter",
  touch: null,
  gamepad: "A",
};

const BACK_HINT: Record<Device, string | null> = {
  keyboard: "Backspace",
  mouse: "Backspace",
  touch: null,
  gamepad: "B",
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
  /** The least and the most the total can come to: the roll bar's ends. */
  lowest: number;
  highest: number;
  /** After the roll: the outcome, and whether it's final (the engine logged it) or as it stands. */
  outcome: { success: boolean; final: boolean } | null;
  chance: number;
}

/** A boost added to the test: the card's art (or the rogue's token, for their own ability), its name and what it adds. */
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
export type HeadData =
  | { kind: "choice"; message: string }
  | { kind: "test"; title: TestTitleData }
  | { kind: "encounterDrawn"; who: RogueBadge; card: string }
  | { kind: "wouldTakeDamage"; who: RogueBadge; amount: number; from: string }
  | { kind: "afterMove"; who: RogueBadge; place: string | null }
  | { kind: "none" };

export interface PanelButton {
  key: string;
  /** Its place among what the keyboard steps through (`panelEntries`), which also has the answers on the map. */
  index: number;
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
  /** The rogue an answer picks, or whose hand it shows. */
  who: RogueBadge | null;
  /** Another rogue's hand ("Lydia can respond"), rather than an answer. */
  view: boolean;
  entry: PanelEntry;
}

/**
 * What's on stage, in the panel's left column, whatever it shows: the card
 * being resolved or that started the test (an encounter, an event, an item);
 * a rogue's or a location's own ability; the dice of a basic action's test; or
 * what started a window with no card (damage, a move, a new round).
 */
export type StagePiece =
  | { kind: "card"; defId: string }
  /** `text`: their ability's, when it's what's being resolved; null when the rogue is only who's deciding. */
  | { kind: "rogue"; who: RogueBadge; title: string; text: string | null }
  | { kind: "location"; name: string; type: string; text: string }
  | { kind: "dice"; dice: [number, number] | null; rollKey: string }
  | { kind: "glyph"; glyph: GlyphName; big: string | null; danger: boolean };

export type ResolutionData =
  | {
      showing: "prompt";
      label: string;
      stage: StagePiece;
      head: HeadData;
      test: TestNumbersData | null;
      boosts: BoostRow[];
      hint: string | null;
      buttons: PanelButton[];
      /** Back, beside Roll: backs out of a test the player chose to start, when the engine allows it. Its hint is the back key. */
      back: { hint: string | null } | null;
    }
  | {
      showing: "result";
      label: string;
      stage: StagePiece;
      title: TestTitleData;
      test: TestNumbersData;
      effects: string[];
      /** Done, which puts the result away: the panel's default action. */
      done: {
        /** The confirm key, while it picks Done: with the cursor on a card, it acts on the card. */
        hint: string | null;
        /** Highlighted for the keyboard and gamepad, with the cursor ring shown. */
        focused: boolean;
      };
    };

/** Where a dragged card is: not over the panel, able to drop on it, or over it. */
export type DropState = "none" | "drop" | "over";

// ── Deriving it ──────────────────────────────────────────────────────────────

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
    sum: termsText(status.terms),
    dice,
    total: result?.total ?? status.total,
    lowest: status.lowest,
    highest: status.highest,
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

/** What heads a window: who drew an encounter, incoming damage, a move, a new round. */
function triggerHead(state: GameState, trigger: Trigger | undefined): HeadData {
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
  }
}

function cardPiece(state: GameState, uid: Uid): StagePiece {
  return { kind: "card", defId: state.cards[uid]?.defId ?? "" };
}

function roguePiece(state: GameState, id: string, own: boolean): StagePiece {
  const rogue = rogueById(state, id);
  const def = getRogueDef(rogue.defId);
  return {
    kind: "rogue",
    who: rogueBadge(rogue),
    title: def.title,
    text: own ? def.ability : null,
  };
}

/** What an effect belongs to, as it shows on stage. */
function sourcePiece(state: GameState, source: EffectSource): StagePiece {
  switch (source.kind) {
    case "card":
      return cardPiece(state, source.card);
    case "rogue":
      return roguePiece(state, source.rogue, true);
    case "location": {
      const side = shownSide(location(state, source.cell));
      // The whole card while it acts: its On Reveal is what's happening now.
      return { kind: "location", name: side.name, type: side.type, text: printedText(side) };
    }
  }
}

/** A test's stage: what started it, or its dice when a basic action did. */
function testStage(state: GameState, test: SkillTest, dice: [number, number] | null): StagePiece {
  if (test.source) return sourcePiece(state, test.source);
  return { kind: "dice", dice, rollKey: dice ? `${test.id}:${dice[0]}:${dice[1]}` : `${test.id}` };
}

/**
 * What's on stage while a prompt waits: an encounter just drawn; else the
 * effect asking (`state.effects`); else the test's own stage; else the
 * encounter being resolved; else what started the window; else the rogue
 * deciding.
 */
function promptStage(state: GameState, prompt: Prompt, test: SkillTest | null): StagePiece {
  const trigger = prompt.trigger;
  if (trigger?.kind === "encounterDrawn") return cardPiece(state, trigger.card);
  const effect = state.effects.at(-1);
  if (effect) return sourcePiece(state, effect);
  if (test) return testStage(state, test, test.dice);
  const encounter = state.resolving.at(-1);
  if (encounter !== undefined) return cardPiece(state, encounter);
  switch (trigger?.kind) {
    case "wouldTakeDamage":
      return { kind: "glyph", glyph: "damage", big: `−${trigger.amount}`, danger: true };
    case "afterMove":
      return { kind: "glyph", glyph: "move", big: null, danger: false };
  }
  return roguePiece(state, prompt.players[0] ?? state.activeRogue ?? "", false);
}

/** One plain line on how to respond, when the rogue on screen has a card lit up. */
function hintFor(prompt: GameState["pending"], ready: CardState[], sheet: boolean): string | null {
  if (prompt?.kind === "choice") {
    const on = prompt.options;
    if (on.some((o) => o.card !== undefined)) return "To choose, click a card that's lit up";
    if (on.some((o) => o.cell !== undefined)) return "To choose, click a room that's ringed";
    if (on.some((o) => o.enemy !== undefined)) return "To choose, click an enemy on the map";
    return null;
  }
  if (!prompt || (ready.length === 0 && !sheet)) return null;
  const what = ready.length === 0 ? "your ability" : sheet ? "a card or your ability" : "a card";
  if (prompt.kind === "test") return `Boost before rolling: click ${what} that's lit up`;
  if (prompt.kind === "window") return `To respond, click ${what} that's lit up`;
  return null;
}

/** The rogue a panel entry names: whose hand it shows, or the rogue an answer picks. */
function entryRogue(state: GameState, entry: PanelEntry): RogueBadge | null {
  const id = entry.kind === "view" ? entry.rogue : entry.option.rogue;
  return id ? rogueBadge(rogueById(state, id)) : null;
}

/** What the panel shows for a scene; null when nothing is resolving and it isn't there. */
export function resolutionData(scene: Scene): ResolutionData | null {
  const { state, lastResult, ui, seats, canBackOut } = scene;
  const prompt = state.pending;
  if (prompt && prompt.kind !== "action") {
    const viewed = viewedRogue(state, viewerOf(scene));
    const trigger = prompt.trigger;
    const test =
      trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll" ? trigger.test : null;
    const ready = viewed ? cardStates(state, viewed.id).filter((c) => c.status === "ready") : [];
    const sheet = viewed !== null && sheetOption(state, viewed.id) !== null;
    const confirm = CONFIRM_HINT[ui.device];
    return {
      showing: "prompt",
      label: prompt.message,
      stage: promptStage(state, prompt, test),
      head:
        prompt.kind === "choice"
          ? { kind: "choice", message: prompt.message }
          : test
            ? { kind: "test", title: testTitle(state, test) }
            : triggerHead(state, trigger),
      test: test ? testNumbers(state, test) : null,
      boosts: test ? boostRows(state, test) : [],
      hint: hintFor(prompt, ready, sheet),
      // Answers on the map are clicked there, so they get no button.
      buttons: panelEntries(state, viewed?.id ?? null, seats).flatMap((entry, i) =>
        entry.kind === "option" && answersOnMap(entry.option)
          ? []
          : [
              {
                key: entry.kind === "option" ? entry.option.id : `view:${entry.rogue}`,
                index: i,
                kind: entry.kind === "option" ? entry.option.kind : "view",
                primary: entry.kind === "option" && entry.option.kind === "roll",
                focused: i === ui.menuIndex && ui.cursorVisible,
                hint: i === ui.menuIndex ? confirm : null,
                label: entry.kind === "option" ? entry.option.label : null,
                who: entryRogue(state, entry),
                view: entry.kind === "view",
                entry,
              },
            ],
      ),
      back: canBackOut && prompt.kind === "test" ? { hint: BACK_HINT[ui.device] } : null,
    };
  }
  // A result stays until it's put away or the next answer, unless a menu is open over its place.
  if (lastResult && !ui.menu && !state.result) {
    const onCard = cardUnder(ui.cursor, viewedRogue(state, viewerOf(scene))) !== null;
    return {
      showing: "result",
      label: "Result",
      stage: testStage(state, lastResult.test, lastResult.result.dice),
      title: testTitle(state, lastResult.test),
      test: testNumbers(state, lastResult.test, lastResult.result),
      effects: effectLines(state, lastResult.effects).slice(0, 3),
      done: {
        hint: onCard ? null : CONFIRM_HINT[ui.device],
        focused: ui.cursorVisible && !onCard,
      },
    };
  }
  return null;
}

// ── Pieces ───────────────────────────────────────────────────────────────────

function TestTitle({ title }: { title: TestTitleData }) {
  return (
    <div className="r-res-title">
      <span>{title.label}</span>
      {title.place && <span>{title.place}</span>}
      <span>
        <RogueName who={title.who} />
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

/** One die; `value` null: not rolled yet, a blank face. */
function Die({
  value,
  index,
  size = "small",
}: {
  value: number | null;
  index: number;
  size?: "small" | "large";
}) {
  return (
    <span
      className="r-die"
      data-size={size}
      data-blank={value === null}
      role="img"
      aria-label={value === null ? "Not rolled" : String(value)}
      style={{ "--i": index } as React.CSSProperties}
    >
      {Array.from({ length: 9 }, (_, k) => k).map((k) => (
        <span
          key={k}
          className="r-die-pip"
          data-on={value !== null && (PIPS[value]?.includes(k) ?? false)}
        />
      ))}
    </span>
  );
}

/** Where a total sits between the least and the most the test can come to, 0 to 1. */
function along(test: TestNumbersData, value: number): number {
  const span = test.highest - test.lowest;
  return span <= 0 ? 1 : Math.min(1, Math.max(0, (value - test.lowest) / span));
}

/**
 * After the roll, in the odds bar's place: the bar fills to the total, from the
 * least the test can come to up to the most, with a mark where the need is.
 */
function RollBar({ test, success }: { test: TestNumbersData; success: boolean }) {
  return (
    <span
      className="r-roll-bar"
      key={test.rollKey}
      data-success={success}
      aria-hidden="true"
      style={
        {
          "--fill": along(test, test.total),
          "--need": along(test, test.target),
        } as React.CSSProperties
      }
    >
      <span className="r-roll-fill" />
      <span className="r-roll-need" />
    </span>
  );
}

/** `diceOnStage`: the dice are drawn large on stage, so the sum names their values instead. */
function TestNumbers({ test, diceOnStage }: { test: TestNumbersData; diceOnStage: boolean }) {
  const { dice, outcome } = test;
  return (
    <div className="r-res-test">
      <span className="r-need">
        <span className="r-need-label">Need</span>
        <span className="r-need-value">{test.target}</span>
      </span>
      <div className="r-res-sum">
        {dice && diceOnStage ? (
          <span>
            {dice[0]} + {dice[1]} {test.sum} = <b>{test.total}</b> vs {test.target}
          </span>
        ) : dice ? (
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
        <div className="r-odds">
          <RollBar test={test} success={outcome.success} />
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
        </div>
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
          {b.mark && <RogueToken who={b.mark} size="thumb" />}
          <span className="r-boost-name">{b.label}</span>
          <span className="r-boost-value">{b.value}</span>
        </div>
      ))}
    </div>
  );
}

/** The panel's left column: what's being resolved, always in the same place and size. */
function Stage({ piece }: { piece: StagePiece }) {
  switch (piece.kind) {
    case "card":
      return <CardFace defId={piece.defId} size="large" />;
    case "rogue":
      return (
        <div className="r-stage-tile" data-kind="rogue">
          <RogueToken who={piece.who} size="stage" />
          <div className="r-stage-name">{piece.who.name}</div>
          <div className="r-stage-sub">{piece.title}</div>
          {piece.text && <div className="r-stage-text">{piece.text}</div>}
        </div>
      );
    case "location":
      return (
        <div className="r-stage-tile" data-kind="location">
          <div className="r-stage-name">{piece.name}</div>
          <div className="r-stage-sub">{piece.type}</div>
          <div className="r-stage-text">{piece.text}</div>
        </div>
      );
    case "dice":
      return (
        <div className="r-stage-tile" data-kind="dice" key={piece.rollKey}>
          <span className="r-dice">
            <Die value={piece.dice?.[0] ?? null} index={0} size="large" />
            <Die value={piece.dice?.[1] ?? null} index={1} size="large" />
          </span>
          <div className="r-stage-sub">2d6</div>
        </div>
      );
    case "glyph":
      return (
        <div className="r-stage-tile" data-kind="glyph" data-danger={piece.danger}>
          <span className="r-stage-glyph">
            <Glyph name={piece.glyph} />
          </span>
          {piece.big && <div className="r-stage-big">{piece.big}</div>}
        </div>
      );
  }
}

function Head({ head: stage }: { head: HeadData }) {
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
          <RogueName who={stage.who} /> drew {stage.card}
        </div>
      );
    case "wouldTakeDamage":
      return (
        <div className="r-res-stage-line">
          <span className="r-res-big" data-tone="danger">
            <Glyph name="damage" />−{stage.amount}
          </span>
          <span>
            <RogueName who={stage.who} /> is about to take {stage.amount} damage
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
            <RogueName who={stage.who} /> moved{stage.place ? ` to ${stage.place}` : ""}
          </span>
        </div>
      );
  }
}

function Buttons({
  buttons,
  back,
  onHover,
  onPress,
  onBack,
}: {
  buttons: PanelButton[];
  back: { hint: string | null } | null;
  onHover: ((index: number) => void) | undefined;
  onPress: ((entry: PanelEntry) => void) | undefined;
  onBack: (() => void) | undefined;
}) {
  if (buttons.length === 0 && !back) return null;
  // The first entry is the default (what Enter picks before anything is
  // highlighted): drawn last, so it sits rightmost, at the panel's corner.
  // Back is never the default: it comes first, leftmost.
  const drawn = [...buttons].reverse();
  return (
    <div className="r-res-buttons">
      {back && (
        <button
          type="button"
          className="r-button r-res-button"
          data-kind="back"
          onClick={() => onBack?.()}
        >
          Back
          {back.hint && <span className="r-key">{back.hint}</span>}
        </button>
      )}
      {drawn.map((b) => (
        <button
          key={b.key}
          type="button"
          className="r-button r-res-button"
          data-kind={b.kind}
          data-primary={b.primary}
          data-focused={b.focused}
          onPointerEnter={() => onHover?.(b.index)}
          onClick={() => onPress?.(b.entry)}
        >
          {b.view && b.who ? (
            <>
              <RogueName who={b.who} /> can respond
            </>
          ) : b.who ? (
            <RogueName who={b.who} />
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
  onHover,
  onPress,
  onBack,
  onDone,
}: {
  /** What it shows; null: nothing is resolving, and there is no panel. */
  data: ResolutionData | null;
  drop?: DropState;
  /** The pointer is over a button: it becomes the highlighted one. */
  onHover?: (index: number) => void;
  onPress?: (entry: PanelEntry) => void;
  /** Back was pressed: the test is backed out of. */
  onBack?: () => void;
  /** Done was pressed: the result is put away. */
  onDone?: () => void;
}) {
  if (!data) return null;
  return (
    <section
      className="r-resolution r-panel"
      data-showing={data.showing}
      data-drop={drop !== "none"}
      data-over={drop === "over"}
      aria-label={data.label}
    >
      {data.showing === "prompt" ? (
        <div className="r-res-body">
          <div className="r-res-stage">
            <Stage piece={data.stage} />
          </div>
          <div className="r-res-main">
            <div className="r-res-head">
              <Head head={data.head} />
            </div>
            <div className="r-res-scroll">
              {data.test && (
                <TestNumbers test={data.test} diceOnStage={data.stage.kind === "dice"} />
              )}
              {data.test && <Boosts boosts={data.boosts} />}
              {data.hint && <div className="r-res-hint">{data.hint}</div>}
            </div>
            {(data.buttons.length > 0 || data.back) && (
              <div className="r-res-foot">
                <Buttons
                  buttons={data.buttons}
                  back={data.back}
                  onHover={onHover}
                  onPress={onPress}
                  onBack={onBack}
                />
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="r-res-body">
          <div className="r-res-stage">
            <Stage piece={data.stage} />
          </div>
          <div className="r-res-main">
            <div className="r-res-head">
              <TestTitle title={data.title} />
            </div>
            <div className="r-res-scroll">
              <TestNumbers test={data.test} diceOnStage={data.stage.kind === "dice"} />
              {data.effects.length > 0 && (
                <div className="r-res-effects">
                  {data.effects.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              )}
            </div>
            <div className="r-res-foot">
              <div className="r-res-buttons">
                <button
                  type="button"
                  className="r-button r-res-button"
                  data-kind="done"
                  data-focused={data.done.focused}
                  onClick={() => onDone?.()}
                >
                  Done
                  {data.done.hint && <span className="r-key">{data.done.hint}</span>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
