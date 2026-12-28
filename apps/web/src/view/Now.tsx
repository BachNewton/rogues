/**
 * The "now" box: the one fixed place, at the bottom of the column on the right,
 * that always says what is happening now and why. A test waiting for its roll, a
 * reaction window with what opened it on stage, a choice, a step of the rules'
 * own; and when nothing is being resolved, whose turn it is and
 * how many actions they have left. It is never empty, and never changes size.
 *
 * A pure view: it draws only its props, which `nowData` derives from a scene,
 * and from nothing else, so anything that can make a scene (the live game, an
 * example, a state part-way through an automatic step) can fill it. Every
 * number comes from the engine (`testStatus`, the log), and so does the line
 * that says why it matters (`promptNote`).
 *
 * Responses are played from the cards themselves, which light up where they
 * are; the box offers only the decisions with no object: Roll, Pass, a
 * choice's answers that aren't cards (a card answer is chosen on the card),
 * Continue, for the player who leads a step that waits, End turn and Hold. They are always
 * at its bottom right, the default rightmost.
 */
import {
  type CardState,
  cardStates,
  type EffectSource,
  enemyNote,
  type GameEvent,
  type GameState,
  getCardDef,
  getRogueDef,
  getScenario,
  type HeldCosts,
  heldEnemies,
  listed,
  locationText,
  type Option,
  onRevealText,
  type Prompt,
  promptNote,
  resultNote,
  roundOutlook,
  type SkillTest,
  stepNote,
  turnLeft,
  type Uid,
} from "@rogues/engine";
import {
  cardName,
  counted,
  location,
  PHASE_NAMES,
  placeName,
  plural,
  rogueById,
  rogueName,
  shownSide,
  signed,
  viewedRogue,
} from "../game/describe.ts";
import { describeEvent } from "../game/events.ts";
import { isHeld, mayBackOut } from "../game/held.ts";
import { type LastResult, resultIn } from "../game/lastResult.ts";
import { effectLines } from "../game/log.ts";
import { anchor } from "../game/motions.ts";
import { type Odds, oddsOf } from "../game/odds.ts";
import { generalOptions } from "../game/options.ts";
import { type TestNumbersData, testNumbers } from "../game/roll.ts";
import { refreshNote } from "../game/round.ts";
import { leads, type PlayedStep, restsOnTurn, type StepShown, stepKind } from "../game/steps.ts";
import { keyHint } from "../input/keys.ts";
import {
  answersOnMap,
  marksFor,
  type PanelEntry,
  type PileChoice,
  panelEntries,
  pileChoice,
  sheetOption,
} from "../ui/menuModel.ts";
import { CardFace, CardThumb } from "./Card.tsx";
import { detailsKey } from "./detailsKey.ts";
import { Glyph, type GlyphName } from "./Glyph.tsx";
import { ActionRow, Button } from "./kit.tsx";
import { OddsMark } from "./Odds.tsx";
import { type ProposedRoll, withProposal } from "./proposal.ts";
import { type RogueBadge, RogueName, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import { RollBar } from "./RollBar.tsx";
import { type DropState, type Scene, viewerOf } from "./scene.ts";
import {
  type Reading,
  ReadingView,
  readingData,
  type TableSeat,
  TableView,
  tableData,
} from "./Table.tsx";

// ── Data ─────────────────────────────────────────────────────────────────────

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
  /** Its card could still go back to the hand: it is held, not spent. */
  held: boolean;
}

/** What pressing one of the box's buttons does. */
export type NowAction =
  | { kind: "entry"; entry: PanelEntry }
  /** Backs out of the action the player is building up to. */
  | { kind: "back" }
  /** Moves everyone on from a step that waits, for the player who leads it. */
  | { kind: "continue" }
  | { kind: "endTurn" }
  /** Holds the turn, passing it to the next rogue. */
  | { kind: "hold" };

export interface NowButton {
  key: string;
  /** Its place among what the keyboard steps through (`panelEntries`), which also has the answers on the map; -1 for Continue, End turn and Hold. */
  index: number;
  /** The option's kind, "view" for another rogue's hand, "continue", "endTurn" or "hold". */
  kind: string;
  /** Roll, End turn, and an answer with the cards marked (Replace, Shuffle back): the box's main button. */
  primary: boolean;
  /** End turn, when it is all that's left to do: it stands out. */
  calling?: boolean;
  /** Highlighted for the keyboard and gamepad, with the cursor ring shown. */
  focused: boolean;
  /** The key that presses it: confirm on the highlighted button, End turn's and Hold's own. */
  hint: string | null;
  /** Its words; for another rogue's hand, what follows their name ("can respond"); null for a rogue an answer picks. */
  label: string | null;
  /** What its answer would do to a roll: odds are shown on this box's own buttons, and nowhere outside it. */
  odds?: Odds | null;
  /** The rogue an answer picks, or whose hand it shows. */
  who: RogueBadge | null;
  /** Another rogue's hand ("Lydia can respond"), rather than an answer. */
  view: boolean;
  action: NowAction;
}

/**
 * What's on stage, at the box's left under its title, a hand card's size whatever it
 * holds: the card being resolved or that started the test (an encounter, an
 * event, an item); a rogue (whose turn it is, or whose ability is resolving);
 * a location whose ability is resolving; the dice of a basic action's test;
 * or what started a window with no card (damage, a move, a new round).
 */
export type StagePiece =
  /**
   * A card; `uid` when it is a card in the game, not one only being read about; `held` when it was
   * played for the action and could still go back to the hand; `quiet` when nothing opens for it.
   */
  | { kind: "card"; defId: string; uid?: Uid; held?: boolean; quiet?: boolean }
  | { kind: "rogue"; who: RogueBadge }
  | { kind: "location"; name: string; type: string }
  | { kind: "dice"; dice: [number, number] | null; rollKey: string }
  | { kind: "glyph"; glyph: GlyphName; big: string | null; danger: boolean };

/** What the last command came to, resting under what the game asks now. */
export interface RestData {
  kicker: string[];
  /** What it was; null for a roll, which its bar tells. */
  title: string | null;
  test: TestNumbersData | null;
  effects: string[];
  why: string | null;
}

export interface NowData {
  /** What it shows: a turn with nothing waiting, what rests on a turn that goes on, a test, a window, a choice, the opening hands, a step the rules played on their own, or a game that isn't waiting on anyone. */
  showing: "turn" | "rest" | "test" | "window" | "choice" | "opening" | "step" | "idle";
  /** Its name for screen readers. */
  label: string;
  stage: StagePiece;
  /** What this is, in small capitals, part by part: "Spider · Pick a lock · Cell Block A". */
  kicker: string[];
  /** The one thing to read: "2 actions left", "Need 8", a choice's question. */
  title: string;
  /**
   * What the thing being resolved says, when the player didn't choose it: an
   * encounter card's text, a location's, a rogue's ability. Under the title;
   * under a test's bar, when the title has the test's sum under it instead.
   */
  summary: string | null;
  test: TestNumbersData | null;
  boosts: BoostRow[];
  /** What a resolved test did. */
  effects: string[];
  /** Why this matters, in the engine's words; null when it has nothing to add. */
  why: string | null;
  /** How to answer, when the answer is something to click elsewhere. */
  hint: string | null;
  buttons: NowButton[];
  /** What is left of the turn, beside its buttons, while what rests on it has the rest of the box. */
  left?: string | null;
  /** The rogue whose player everyone waits for, on a step that waits for someone else. */
  waitingFor?: RogueBadge | null;
  /** What the last command came to, under what is asked now. */
  rest?: RestData | null;
  /** The side of the table of each partner the game is on (`Table.tsx`); none when it's on this player alone. */
  table?: TableSeat[];
  /** What the one partner the game is on is reading, in place of the text beside the stage. */
  reading?: Reading | null;
  /** Something being weighed, by this player or a partner, that would start a roll: its rolls, in place of the rest beside the stage. `more`: how many of them don't fit. `stakes`: what comes of them either way and what a failure costs, for a Spell. */
  proposal?: { rolls: ProposedRoll[]; more: number; stakes: string | null } | null;
  /** What this player is weighing would roll, in one line, for screen readers. */
  spoken?: string | null;
}

// ── Deriving it ──────────────────────────────────────────────────────────────

/** A test's kicker: who, what and where. */
function testKicker(state: GameState, test: SkillTest): string[] {
  const who = rogueBadge(rogueById(state, test.rogue)).name;
  const place = test.cell ? shownSide(location(state, test.cell)).name : null;
  // A room's own test is named after the room: say the name once.
  return [who, test.label, ...(place && place !== test.label ? [place] : [])];
}

function boostRows({ state, held }: Scene, test: SkillTest): BoostRow[] {
  return test.boosts
    .filter((b) => b.amount !== 0 || b.bonusDamage !== 0 || b.extraLocks !== 0)
    .map((b) => {
      const extras = [
        b.amount !== 0 ? signed(b.amount).replace(" ", "") : null,
        b.bonusDamage !== 0 ? `${signed(b.bonusDamage).replace(" ", "")} damage` : null,
        b.extraLocks !== 0
          ? `${signed(b.extraLocks).replace(" ", "")} ${plural(b.extraLocks, "lock")}`
          : null,
      ].filter(Boolean);
      // A rogue's own ability shows the card discarded for it, while that is only held.
      const uid = b.card ?? (b.rogueAbility ? discardedFor(held, test) : null);
      const card = uid !== null ? state.cards[uid] : undefined;
      return {
        uid,
        art: card?.defId ?? null,
        mark:
          b.card === null && b.rogueAbility ? rogueBadge(rogueById(state, b.rogueAbility)) : null,
        label: b.label,
        value: extras.join(" · "),
        // The card the test came from is marked on stage.
        held: uid !== null && !fromCard(test, uid) && isHeld(held, uid),
      };
    });
}

function fromCard({ source }: SkillTest, uid: Uid): boolean {
  return source?.kind === "card" && source.card === uid;
}

/** The held card that is neither what started a test nor a boost to it: the one Falo discarded for his. */
function discardedFor(held: HeldCosts | null, test: SkillTest): Uid | null {
  const boosts = test.boosts.map((b) => b.card);
  return held?.cards.find((uid) => !fromCard(test, uid) && !boosts.includes(uid)) ?? null;
}

function cardPiece(state: GameState, uid: Uid): StagePiece {
  return { kind: "card", defId: state.cards[uid]?.defId ?? "", uid };
}

function roguePiece(state: GameState, id: string): StagePiece {
  return { kind: "rogue", who: rogueBadge(rogueById(state, id)) };
}

/** What an effect belongs to, as it shows on stage. */
function sourcePiece(state: GameState, source: EffectSource): StagePiece {
  switch (source.kind) {
    case "card":
      return cardPiece(state, source.card);
    case "rogue":
      return roguePiece(state, source.rogue);
    case "location": {
      const side = shownSide(location(state, source.cell));
      return { kind: "location", name: side.name, type: side.type };
    }
  }
}

/** A test's stage: what started it, or its dice when a basic action did. */
function testStage(state: GameState, test: SkillTest, dice: [number, number] | null): StagePiece {
  if (test.source) return sourcePiece(state, test.source);
  return { kind: "dice", dice, rollKey: dice ? `${test.id}:${dice[0]}:${dice[1]}` : `${test.id}` };
}

/** What a prompt belongs to: an encounter just drawn, else the effect asking, else the encounter being resolved. */
function promptSource(state: GameState, prompt: Prompt): EffectSource | null {
  const trigger = prompt.trigger;
  if (trigger?.kind === "encounterDrawn") return { kind: "card", card: trigger.card };
  const effect = state.effects.at(-1);
  if (effect) return effect;
  const encounter = state.resolving.at(-1);
  return encounter === undefined ? null : { kind: "card", card: encounter };
}

/**
 * What's on stage while a prompt waits: what it belongs to; else the test's
 * own stage; else what started the window; else the rogue deciding.
 */
function promptStage(state: GameState, prompt: Prompt, test: SkillTest | null): StagePiece {
  const trigger = prompt.trigger;
  const source = promptSource(state, prompt);
  if (source && (trigger?.kind === "encounterDrawn" || state.effects.length > 0)) {
    return sourcePiece(state, source);
  }
  if (test) return testStage(state, test, test.dice);
  if (source) return sourcePiece(state, source);
  switch (trigger?.kind) {
    case "wouldTakeDamage":
      return { kind: "glyph", glyph: "damage", big: `−${trigger.amount}`, danger: true };
  }
  return roguePiece(state, prompt.players[0] ?? state.activeRogue ?? "");
}

/** The stage, with its card marked while it is only held. */
function heldStage({ held }: Scene, piece: StagePiece): StagePiece {
  return piece.kind === "card" && piece.uid !== undefined && isHeld(held, piece.uid)
    ? { ...piece, held: true }
    : piece;
}

/** What a source is called, for a kicker. */
function sourceName(state: GameState, source: EffectSource): string {
  switch (source.kind) {
    case "card":
      return cardName(state, source.card);
    case "rogue":
      return `${rogueName(state, source.rogue)}'s ability`;
    case "location":
      return placeName(state, source.cell);
  }
}

/**
 * What a source says, for the line under the title, when it's what is
 * happening and the player didn't choose it: an encounter card's text, a
 * location's, a rogue's ability. A card the player played says
 * nothing here: they chose it, and it's on stage.
 */
function sourceText(state: GameState, source: EffectSource): string | null {
  switch (source.kind) {
    case "card": {
      const card = state.cards[source.card];
      const def = card ? getCardDef(card.defId) : null;
      if (!def || def.category === "player") return null;
      return def.text || enemyNote(state, source.card);
    }
    case "rogue":
      return getRogueDef(rogueById(state, source.rogue).defId).ability;
    case "location":
      return locationText(shownSide(location(state, source.cell)));
  }
}

const DAMAGE_FROM: Record<string, string | null> = {
  enemy: "From an enemy",
  danger: "From a danger",
  fatigue: "From fatigue",
  other: null,
};

/** The kicker, title and summary of a window with no test: what opened it, or failing that the engine's own words for it. */
function windowHead(
  state: GameState,
  prompt: Prompt,
): Pick<NowData, "kicker" | "title" | "summary"> {
  const trigger = prompt.trigger;
  const name = (id: string) => rogueName(state, id);
  switch (trigger?.kind) {
    case "encounterDrawn": {
      return {
        kicker: [
          ...(state.phase === "threat" ? ["Threat"] : []),
          `${name(trigger.rogue)}'s encounter`,
        ],
        title: cardName(state, trigger.card),
        summary: sourceText(state, { kind: "card", card: trigger.card }),
      };
    }
    case "wouldTakeDamage":
      return {
        kicker: ["Damage incoming"],
        title: `${trigger.amount} damage to ${name(trigger.rogue)}`,
        summary: DAMAGE_FROM[trigger.source] ?? null,
      };
    default:
      return { kicker: [], title: prompt.message, summary: null };
  }
}

/** One plain line on how to respond, when the rogue on screen has a card lit up. */
function hintFor(
  prompt: GameState["pending"],
  ready: CardState[],
  sheet: boolean,
  pile: PileChoice | null,
): string | null {
  if (prompt?.kind === "choice") {
    if (pile?.max === null) return "To choose, click a card in the list";
    if (pile) return "To choose, click cards in the list, and again to unmark one";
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

/** What an answer's button says. One answered with cards says how many are marked for it: "Replace: 2", "Shuffle back: 2"; with none, "Keep hand", "Shuffle none back". */
function optionLabel(option: Option, marked: readonly Uid[]): string {
  if (!option.pick) return option.label;
  const n = marksFor(option, marked).length;
  if (n > 0) return `${option.label}: ${n}`;
  return option.kind === "replace" ? "Keep hand" : "Shuffle none back";
}

/**
 * Back: backs out of the action the player is building up to, on every prompt
 * it asks, whenever the engine allows it. It is never the default, so it is
 * drawn to the left of the rest, and its key is the back key.
 */
function backButton({ ui }: Scene): NowButton {
  return {
    key: "back",
    index: -1,
    kind: "back",
    primary: false,
    focused: false,
    hint: keyHint("back", ui.device),
    label: "Back",
    who: null,
    view: false,
    action: { kind: "back" },
  };
}

/** The buttons for what the keyboard steps through while a prompt waits; answers on the map are clicked there, so they get none. */
function entryButtons(scene: Scene, viewed: string | null): NowButton[] {
  const { state, ui, seats } = scene;
  const confirm = keyHint("confirm", ui.device);
  const main = (option: Option) => option.kind === "roll" || option.pick !== undefined;
  return panelEntries(state, viewed, seats).flatMap((entry, i) =>
    entry.kind === "option" && answersOnMap(entry.option)
      ? []
      : [
          {
            key: entry.kind === "option" ? entry.option.id : `view:${entry.rogue}`,
            index: i,
            kind: entry.kind === "option" ? entry.option.kind : "view",
            primary: entry.kind === "option" && main(entry.option),
            focused: i === ui.menuIndex && ui.cursorVisible,
            hint: i === ui.menuIndex ? confirm : null,
            label:
              entry.kind === "view"
                ? state.pending?.kind === "mulligan"
                  ? "is still choosing"
                  : "can respond"
                : entry.option.rogue
                  ? null
                  : optionLabel(entry.option, ui.marked),
            odds: entry.kind === "option" ? oddsOf(scene.previews(entry.option)) : null,
            who: entryRogue(state, entry),
            view: entry.kind === "view",
            action: { kind: "entry", entry },
          },
        ],
  );
}

const NOTHING: Pick<NowData, "summary" | "test" | "boosts" | "effects" | "why" | "hint"> = {
  summary: null,
  test: null,
  boosts: [],
  effects: [],
  why: null,
  hint: null,
};

/**
 * The opening hands. For a rogue still to settle theirs: the question, how
 * many cards are marked, and the one button that answers with them. For one
 * who has, or a player watching: who is still choosing.
 */
function openingNow(scene: Scene, prompt: Prompt): NowData {
  const { state, ui } = scene;
  const viewed = viewedRogue(state, viewerOf(scene));
  const name = (id: string) => rogueName(state, id);
  const option = prompt.options.find((o) => o.kind === "replace" && o.player === viewed?.id);
  const swap = (big: string | null): StagePiece => ({
    kind: "glyph",
    glyph: "swap",
    big,
    danger: false,
  });
  const base = {
    ...NOTHING,
    showing: "opening" as const,
    label: prompt.message,
    buttons: entryButtons(scene, viewed?.id ?? null),
  };
  if (!viewed || !option) {
    return {
      ...base,
      stage: swap(null),
      kicker: ["Opening hands"],
      title: `Waiting for ${listed(prompt.players.map(name))}`,
      summary: "The first turn begins once every hand is settled.",
    };
  }
  return {
    ...base,
    stage: swap(String(marksFor(option, ui.marked).length)),
    kicker: [`${name(viewed.id)}'s opening hand`],
    title: prompt.message,
    // How to answer sits under the question, where there is always room for it.
    summary: "Click a card to mark it, and again to unmark it.",
    why: promptNote(state),
  };
}

/** A window, test or choice waiting for an answer. */
function promptNow(scene: Scene, prompt: Prompt): NowData {
  const { state } = scene;
  if (prompt.kind === "mulligan") return openingNow(scene, prompt);
  const viewed = viewedRogue(state, viewerOf(scene));
  const trigger = prompt.trigger;
  const test =
    trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll" ? trigger.test : null;
  const ready = viewed ? cardStates(state, viewed.id).filter((c) => c.status === "ready") : [];
  const sheet = viewed !== null && sheetOption(state, viewed.id) !== null;
  const source = promptSource(state, prompt);
  const shared = {
    ...NOTHING,
    label: prompt.message,
    stage: heldStage(scene, promptStage(state, prompt, test)),
    why: promptNote(state),
    hint: hintFor(prompt, ready, sheet, pileChoice(state)),
    // The default comes first and is drawn rightmost: Back, last, is at the left.
    buttons: [
      ...entryButtons(scene, viewed?.id ?? null),
      ...(mayBackOut(scene.held, scene.seats) ? [backButton(scene)] : []),
    ],
  };
  if (prompt.kind === "choice") {
    return {
      ...shared,
      showing: "choice",
      kicker: source ? [sourceName(state, source)] : [],
      title: prompt.message,
      summary: source ? sourceText(state, source) : null,
    };
  }
  if (test) {
    const numbers = testNumbers(state, test);
    return {
      ...shared,
      showing: prompt.kind === "test" ? "test" : "window",
      summary: source ? sourceText(state, source) : null,
      kicker: testKicker(state, test),
      title: `Need ${numbers.target}`,
      test: numbers,
      boosts: boostRows(scene, test),
    };
  }
  return { ...shared, showing: "window", ...windowHead(state, prompt) };
}

/** What something that happened says, with nothing to press: a step's, or what rests. */
type Told = Omit<NowData, "showing" | "buttons">;

/** A test that has resolved: how it came out, and what it did. */
function resultTold(state: GameState, result: LastResult): Told {
  const numbers = testNumbers(state, result.test, result.result);
  return {
    ...NOTHING,
    label: "Result",
    stage: testStage(state, result.test, result.result.dice),
    kicker: testKicker(state, result.test),
    title: `Need ${numbers.target}`,
    test: numbers,
    effects: effectLines(state, result.effects).slice(0, 3),
    why: resultNote(result.test, result.result),
  };
}

/** How to act on a turn: what costs no action is always on a card. Null with only End turn left, which is the button. */
function turnHint(actionsLeft: number, onlyEndTurn: boolean): string | null {
  if (onlyEndTurn) return null;
  return actionsLeft > 0
    ? "Act on a room, a card or the deck."
    : "To do it, click a card that's lit up.";
}

/** A rogue's turn with nothing waiting: whose it is, what they have left, and End turn for whoever plays them, with Hold beside it until they commit to the turn. */
function turnNow(scene: Scene, prompt: Prompt): NowData {
  const { state, ui, seats } = scene;
  const rogue = rogueById(state, prompt.players[0] ?? state.activeRogue ?? "");
  const badge = rogueBadge(rogue);
  // Only for whoever plays the acting rogue: anyone else sees the turn, with nothing to press.
  const offered = (kind: "endTurn" | "hold") =>
    generalOptions(prompt).find((o) => o.kind === kind && seats.includes(o.player));
  const endTurn = offered("endTurn");
  // How much is left of the turn is the engine's to say: the options here are only this player's.
  const left = turnLeft(state, rogue.id);
  return {
    ...NOTHING,
    showing: "turn",
    label: `${badge.name}'s turn`,
    stage: { kind: "rogue", who: badge },
    kicker: [`${badge.name}'s turn`],
    title: left.title,
    summary: left.detail,
    why: promptNote(state),
    hint: endTurn ? turnHint(rogue.actionsLeft, left.onlyEndTurn) : null,
    buttons: endTurn
      ? [
          {
            key: "endTurn",
            index: -1,
            kind: "endTurn",
            // Plain while there are actions to take: ending the turn isn't what comes next yet.
            primary: rogue.actionsLeft + rogue.eventActionsLeft === 0 || left.onlyEndTurn,
            calling: left.onlyEndTurn,
            focused: false,
            hint: keyHint("endTurn", ui.device),
            label: "End turn",
            // An injury can ask for a roll as the turn ends.
            odds: oddsOf(scene.previews(endTurn)),
            who: null,
            view: false,
            action: { kind: "endTurn" },
          },
          ...(offered("hold")
            ? [
                {
                  key: "hold",
                  index: -1,
                  kind: "hold",
                  primary: false,
                  focused: false,
                  hint: keyHint("holdTurn", ui.device),
                  label: "Hold",
                  who: null,
                  view: false,
                  action: { kind: "hold" as const },
                },
              ]
            : []),
        ]
      : [],
  };
}

/** Nobody is being asked anything: the game is over, or it's between two steps. It says where the game is, and the last thing that happened. */
function idleNow({ state }: Scene): NowData {
  const last = state.log.findLast((e) => describeEvent(state, e) !== null);
  const phase = PHASE_NAMES[state.phase] ?? state.phase;
  return {
    ...NOTHING,
    showing: "idle",
    label: phase,
    stage: { kind: "glyph", glyph: "round", big: String(state.round), danger: false },
    kicker: state.result ? [] : [`Round ${state.round}`],
    title: phase,
    summary: last && !state.result ? describeEvent(state, last) : null,
    buttons: [],
  };
}

/** The button that moves everyone on from a step that waits: its leader's default action. */
function moveOn(scene: Scene): NowButton {
  const { ui } = scene;
  return {
    key: "continue",
    index: -1,
    kind: "continue",
    primary: false,
    focused: ui.cursorVisible,
    hint: keyHint("confirm", ui.device),
    label: "Continue",
    who: null,
    view: false,
    action: { kind: "continue" },
  };
}

/** Whether an event is about a rogue's health: damage, what stopped it, or a death, and the objective that lost. */
function hurts(e: GameEvent): boolean {
  return ["fatigue", "damage", "damagePrevented", "died", "objectiveSettled"].includes(e.type);
}

/** A roll as a step shows it: its stage, its numbers and what was added to it. */
function rollHead(
  scene: Scene,
  test: SkillTest,
): Pick<NowData, "label" | "stage" | "kicker" | "title" | "summary" | "test" | "boosts"> {
  const { state } = scene;
  const numbers = testNumbers(state, test);
  return {
    label: test.label,
    stage: testStage(state, test, test.dice),
    kicker: testKicker(state, test),
    title: `Need ${numbers.target}`,
    summary: test.source ? sourceText(state, test.source) : null,
    test: numbers,
    boosts: boostRows(scene, test),
  };
}

/**
 * A step the rules played on their own, shown before the game moves on. On one
 * that waits, the player who leads it has one action, which moves everyone on,
 * and anyone else is told who they wait for. On one that passes nobody has
 * anything to press, so it is plain that it goes on by itself.
 */
function stepNow(scene: Scene, step: StepShown): NowData {
  const leading = leads(step, scene.seats);
  return {
    ...stepTold(scene, step),
    showing: "step",
    buttons: step.hold && leading ? [moveOn(scene)] : [],
    waitingFor:
      step.hold && !leading && step.leader ? rogueBadge(rogueById(scene.state, step.leader)) : null,
  };
}

/** What happened in a step, from the events it logged, with the game as it stood then. */
function stepTold(scene: Scene, step: Pick<StepShown, "events" | "ahead">): Told {
  const { state } = scene;
  const events = step.events;
  const who = (id: string) => rogueName(state, id);
  const place = (cell: string) => placeName(state, cell);
  const after = (e: GameEvent) => effectLines(state, events.slice(events.indexOf(e) + 1));
  const round: StagePiece = {
    kind: "glyph",
    glyph: "round",
    big: String(state.round),
    danger: false,
  };
  const base = {
    ...NOTHING,
    stage: round,
    why: stepNote(state, events),
  };
  // What a Spell does, with its roll still to come.
  if (step.ahead) {
    return {
      ...base,
      ...rollHead(scene, step.ahead),
      effects: effectLines(state, events),
      why: null,
    };
  }
  switch (stepKind(events)) {
    case "roll": {
      const rolled = events.find((e) => e.type === "rolled");
      if (rolled?.type !== "rolled") break;
      // The step is the dice's landing, and passes with it.
      return { ...base, ...rollHead(scene, rolled.test), why: null };
    }
    case "result": {
      const result = resultIn(events);
      if (!result) break;
      const told = resultTold(state, result);
      return { ...told, why: told.why ?? stepNote(state, events) };
    }
    case "reveal": {
      const revealed = events.find((e) => e.type === "revealed");
      if (revealed?.type !== "revealed") break;
      const side = shownSide(location(state, revealed.cell));
      const move = events.find((e) => e.type === "moved");
      return {
        ...base,
        label: `${side.name} revealed`,
        stage: { kind: "location", name: side.name, type: side.type },
        kicker: [...(move?.type === "moved" ? [who(move.rogue)] : []), "Room revealed"],
        title: side.name,
        summary: onRevealText(side),
        effects: after(revealed),
      };
    }
    case "encounter": {
      const drawn = events.findLast((e) => e.type === "encounterResolved");
      if (drawn?.type !== "encounterResolved") break;
      const name = cardName(state, drawn.card);
      // What it did: everything since it was drawn (a card cancelled before it is in the step too).
      const since = events.findLast((e) => e.type === "encounterDrawn" && e.card === drawn.card);
      return {
        ...base,
        label: name,
        stage: cardPiece(state, drawn.card),
        kicker: [
          ...(state.phase === "threat" ? ["Threat"] : []),
          `${who(drawn.rogue)}'s encounter`,
        ],
        title: name,
        summary: sourceText(state, { kind: "card", card: drawn.card }),
        effects: since ? after(since) : effectLines(state, events),
      };
    }
    case "enemyAttacked": {
      const attack = events.findLast((e) => e.type === "enemyAttacked");
      if (attack?.type !== "enemyAttacked") break;
      const title = `${cardName(state, attack.enemy)} attacks ${who(attack.rogue)}`;
      return {
        ...base,
        label: title,
        stage: cardPiece(state, attack.enemy),
        kicker: ["Threat", "Enemies attack"],
        title,
        effects: after(attack),
      };
    }
    case "enemyMoved": {
      const move = events.findLast((e) => e.type === "enemyMoved");
      if (move?.type !== "enemyMoved") break;
      const title = `${cardName(state, move.enemy)} moves to ${place(move.to)}`;
      return {
        ...base,
        label: title,
        stage: cardPiece(state, move.enemy),
        kicker: ["Threat", "Enemies move"],
        title,
        effects: heldEnemies(state, events),
      };
    }
    case "alarm": {
      const title = `The Alarm rises to ${state.alarm}`;
      return {
        ...base,
        label: title,
        stage: { kind: "glyph", glyph: "alarm", big: String(state.alarm), danger: false },
        kicker: ["Threat", "Alarm"],
        title,
      };
    }
    case "threshold": {
      const reached = events[0];
      if (reached?.type !== "alarmThreshold") break;
      const text = getScenario(state.scenario).alarmThresholds.find(
        (t) => t.level === reached.level,
      )?.text;
      // The card it brought into play, or failing that the Alarm.
      const brought = events.find((e) => e.type === "cardMoved" && e.to.kind === "enemies");
      const card = brought?.type === "cardMoved" ? brought.card : null;
      const title = card === null ? `Alarm ${reached.level}` : cardName(state, card);
      return {
        ...base,
        label: title,
        stage:
          card === null
            ? { kind: "glyph", glyph: "alarm", big: String(state.alarm), danger: true }
            : cardPiece(state, card),
        kicker: ["Threat", `Alarm ${reached.level}`],
        title,
        summary: text ?? null,
        effects: after(reached),
      };
    }
    case "death": {
      const died = events.findLast((e) => e.type === "died");
      if (died?.type !== "died") break;
      const title = `${who(died.rogue)} died`;
      return {
        ...base,
        label: title,
        stage: roguePiece(state, died.rogue),
        kicker: [PHASE_NAMES[state.phase] ?? state.phase],
        title,
        effects: effectLines(
          state,
          events.filter((e) => e !== died),
        ),
      };
    }
    case "handReplaced": {
      const replaced = events.find((e) => e.type === "handReplaced");
      if (replaced?.type !== "handReplaced") break;
      const cards = counted(replaced.count, "card");
      const title = `${who(replaced.rogue)} replaced ${cards}`;
      return {
        ...base,
        label: title,
        stage: { kind: "glyph", glyph: "swap", big: String(replaced.count), danger: false },
        kicker: [`${who(replaced.rogue)}'s opening hand`],
        title,
        summary:
          replaced.count === 1
            ? "The new card is outlined in the hand."
            : "The new cards are outlined in the hand.",
      };
    }
    case "refresh":
      return {
        ...base,
        label: `Round ${state.round}`,
        kicker: [`Round ${state.round}`, "Refresh"],
        title: `Round ${state.round} begins`,
        summary: refreshNote(state),
        // What Refresh always gives is summed up; what it did to anyone's health is told in full.
        effects: effectLines(state, events.filter(hurts)),
      };
    case "phaseEnd": {
      const end = { ...base, label: "Phase end", kicker: ["Phase end"] };
      const [first, ...rest] = effectLines(state, events);
      // The cards attached to rooms that took effect: each leaves its room as it does.
      const cards = events.flatMap((e) =>
        e.type === "cardMoved" && e.from.kind === "attached" ? [e.card] : [],
      );
      const [card] = cards;
      if (card === undefined) return { ...end, title: first ?? end.label, effects: rest };
      const names = [...new Set(cards.map((uid) => cardName(state, uid)))];
      return {
        ...end,
        stage: cardPiece(state, card),
        title: listed(names),
        summary: sourceText(state, { kind: "card", card }),
        effects: first === undefined ? [] : [first, ...rest],
      };
    }
    case "noMove": {
      const held = heldEnemies(state, events);
      return {
        ...base,
        label: "No enemy moves",
        stage: { kind: "glyph", glyph: "move", big: "0", danger: false },
        kicker: ["Threat", "Enemies move"],
        title: "No enemy moves",
        // What held each one back; when nothing did, why none had anywhere to go.
        ...(held.length > 0 ? { effects: held } : { summary: roundOutlook(state).move.text }),
      };
    }
    case "noAttack":
      return {
        ...base,
        label: "No enemy attacks",
        stage: { kind: "glyph", glyph: "attack", big: "0", danger: false },
        kicker: ["Threat", "Enemies attack"],
        title: "No enemy attacks",
        summary: roundOutlook(state).attack.text,
      };
  }
  // Anything else: the phase it happened in, and what happened, line by line.
  const phase = PHASE_NAMES[state.phase] ?? state.phase;
  const [first, ...rest] = effectLines(state, events);
  return { ...base, label: phase, kicker: [phase], title: first ?? phase, effects: rest };
}

/** What rests on the acting rogue's own turn, which goes on: it has the box, with the turn's own buttons and what is left of it. */
function restNow(scene: Scene, prompt: Prompt, rest: PlayedStep): NowData {
  const { label, stage, kicker, title, summary, test, boosts, effects, why, hint } = stepTold(
    { ...scene, state: rest.state },
    rest,
  );
  const turn = turnNow(scene, prompt);
  const told = { label, stage, kicker, title, summary, test, boosts, effects, why, hint };
  return { ...turn, ...told, showing: "rest", left: turn.title };
}

/** What rests under something else: another's turn, or a question it led to. */
function restData(scene: Scene, rest: PlayedStep): RestData {
  const told = stepTold({ ...scene, state: rest.state }, rest);
  const { kicker, title, test, effects, why } = told;
  return { kicker, title: test ? null : title, test, effects, why };
}

/**
 * What the "now" box shows for a scene. The one function that fills it: a
 * step the rules played on their own comes first, while one is being shown;
 * then a prompt waiting for an answer, the turn, and a game that is waiting on
 * no one. What the last command came to rests with it. Something being weighed
 * shows in it for as long as it is pointed at.
 */
export function nowData(scene: Scene): NowData {
  const now = resolvingNow(scene);
  const data = withProposal(scene, now);
  const table = tableData(scene);
  if (table.length === 0) return data;
  const prompt = scene.state.pending;
  const turn = prompt?.kind === "action" && !scene.step && !data.proposal;
  const reading = turn ? readingData(scene, table) : null;
  // A partner reading something is what is happening on their turn: it covers what rests.
  if (turn && reading) {
    return { ...turnNow(scene, prompt), table, reading, stage: readingStage(reading) };
  }
  return { ...data, table, reading: null };
}

/** What a partner is reading, on the stage. It comes and goes as they look around, so nothing opens for it, wherever this player's pointer is. */
function readingStage({ defId, name }: Reading): StagePiece {
  return defId ? { kind: "card", defId, quiet: true } : { kind: "location", name, type: "" };
}

/** What is being resolved now, or whose turn it is. */
function resolvingNow(scene: Scene): NowData {
  const { state, step, rest } = scene;
  if (step) return stepNow(scene, step);
  const prompt = state.pending;
  if (!prompt) return idleNow(scene);
  if (rest && restsOnTurn(state, rest)) return restNow(scene, prompt, rest);
  const now = prompt.kind === "action" ? turnNow(scene, prompt) : promptNow(scene, prompt);
  return rest ? { ...now, rest: restData(scene, rest) } : now;
}

// ── Pieces ───────────────────────────────────────────────────────────────────

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

/** One die; `value` null: not rolled yet, a blank face. */
function Die({ value, size = "small" }: { value: number | null; size?: "small" | "large" }) {
  return (
    <span
      className="r-die"
      data-motion={anchor.die}
      data-size={size}
      data-blank={value === null}
      role="img"
      aria-label={value === null ? "Not rolled" : String(value)}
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

/**
 * A test's sum, beside the stage: "2d6 + 2 Dexterity" before the roll, and
 * after it the dice's values, what's added and the total against the need.
 * `diceOnStage`: the dice are drawn large on stage, so the sum names their
 * values rather than drawing them again.
 */
function TestSum({
  test,
  diceOnStage,
  live = true,
}: {
  test: TestNumbersData;
  diceOnStage: boolean;
  /** It's the roll being made, which moves; not one only being weighed. */
  live?: boolean;
}) {
  const { dice } = test;
  if (!dice) return <span className="r-now-summary">2d6 {test.sum}</span>;
  return (
    <span className="r-now-summary" data-motion={live ? anchor.rollSum : undefined}>
      {diceOnStage ? (
        <span data-motion={live ? anchor.rollFigure : undefined}>{`${dice[0]} + ${dice[1]} `}</span>
      ) : (
        <span className="r-dice" key={test.rollKey}>
          <Die value={dice[0]} />
          <Die value={dice[1]} />
        </span>
      )}
      {test.sum}{" "}
      <span data-motion={live ? anchor.rollFigure : undefined}>
        = <b>{test.total}</b> vs {test.target}
      </span>
    </span>
  );
}

/** What a roll's bar comes to, in words: the chance, how it came out, or what the thing being weighed would make of it. */
function RollWords({ numbers }: { numbers: TestNumbersData }) {
  return (
    <span className="r-roll-words" data-weighed={numbers.weighed} data-motion={anchor.rollSaid}>
      {numbers.words}
    </span>
  );
}

/** The rolls being weighed, across the box, each with its bar, the chance and the sum. Nothing here is anchored for motion: none of it has happened. */
function Proposal({ rolls, more, stakes }: NonNullable<NowData["proposal"]>) {
  return (
    <div className="r-now-proposal">
      {rolls.map(({ head, numbers }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: one bar in each place, whichever roll it shows
        <div key={i} className="r-proposed">
          {head && <span className="r-proposed-head">{head}</span>}
          <RollBar numbers={numbers} live={false} />
          <span className="r-roll-words">{numbers.words}</span>
          <TestSum test={numbers} diceOnStage live={false} />
        </div>
      ))}
      {more > 0 && <span className="r-now-hint">and {more} more</span>}
      {stakes && <div className="r-now-why">{stakes}</div>}
    </div>
  );
}

/** A roll's outcome, at the box's top right: level with what the test is, which leaves it room before the roll too. */
function Outcome({ success }: { success: boolean }) {
  return (
    <span
      className="r-now-outcome"
      data-success={success}
      data-motion={anchor.outcome}
      role="status"
    >
      {success ? "Success" : "Failure"}
    </span>
  );
}

/** A boost's row: its card (or its rogue's) is its details card. */
function boostProps(b: BoostRow) {
  return {
    className: "r-boost",
    "data-uid": b.uid ?? undefined,
    "data-motion": b.uid === null ? undefined : anchor.card(b.uid),
    "data-details":
      b.uid !== null
        ? detailsKey.card(b.uid)
        : b.mark
          ? detailsKey.rogue(b.mark.id)
          : b.art !== null
            ? detailsKey.def(b.art)
            : undefined,
  };
}

function Boosts({ boosts }: { boosts: BoostRow[] }) {
  if (boosts.length === 0) return null;
  return (
    <div className="r-boosts">
      {boosts.map((b, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: boosts are append-only
        <div key={i} {...boostProps(b)}>
          {b.art !== null && <CardThumb defId={b.art} />}
          {b.mark && <RogueToken who={b.mark} size="thumb" />}
          <span className="r-boost-name">{b.label}</span>
          {b.held && <span className="r-held">Held</span>}
          <span className="r-boost-value">{b.value}</span>
        </div>
      ))}
    </div>
  );
}

/** The box's left, under its title: what this is about, at a hand card's size, always in the same place and size. */
function Stage({ piece }: { piece: StagePiece }) {
  switch (piece.kind) {
    case "card": {
      if (piece.quiet) {
        return (
          <span className="r-now-card">
            <CardFace defId={piece.defId} size="hand" />
          </span>
        );
      }
      const marks = {
        "data-details": detailsKey.def(piece.defId),
        "data-motion": piece.uid === undefined ? undefined : anchor.card(piece.uid),
      };
      // The card as in a hand; its details card, large, while it's hovered or focused.
      return (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: focus shows its details card, as hovering does
        <span className="r-now-card" data-held={piece.held ?? false} tabIndex={0} {...marks}>
          <CardFace defId={piece.defId} size="hand" />
          {piece.held && <span className="r-held">Held</span>}
        </span>
      );
    }
    case "rogue":
      return (
        <div
          className="r-stage-tile"
          data-kind="rogue"
          data-details={detailsKey.rogue(piece.who.id)}
        >
          <RogueToken who={piece.who} size="stage" />
        </div>
      );
    case "location":
      return (
        <div className="r-stage-tile" data-kind="location">
          <div className="r-stage-name">{piece.name}</div>
          <div className="r-stage-sub">{piece.type}</div>
        </div>
      );
    case "dice":
      return (
        <div className="r-stage-tile" data-kind="dice" key={piece.rollKey}>
          <span className="r-dice">
            <Die value={piece.dice?.[0] ?? null} size="large" />
            <Die value={piece.dice?.[1] ?? null} size="large" />
          </span>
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

/** What the last command came to, once something else is asked: small, and to be read at leisure. */
function Rest({ rest: { kicker, title, test, effects, why } }: { rest: RestData }) {
  return (
    <div className="r-now-rest" data-motion={anchor.nowRest}>
      <div className="r-now-rest-head">
        <div className="r-now-kicker">
          {kicker.map((part, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts are positional, and two can read the same
            <span key={i}>{part}</span>
          ))}
        </div>
        {test?.outcome && (
          <span className="r-now-outcome" data-success={test.outcome.success}>
            {test.outcome.success ? "Success" : "Failure"}
          </span>
        )}
      </div>
      {title && <div className="r-now-rest-title">{title}</div>}
      {test && (
        <>
          <RollBar numbers={test} live={false} />
          <span className="r-roll-words">{test.words}</span>
        </>
      )}
      {effects.length > 0 && (
        <div className="r-now-effects" data-motion={anchor.nowDid}>
          {effects.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines are in order, and two can read the same
            <div key={i}>{line}</div>
          ))}
        </div>
      )}
      {why && (
        <div className="r-now-why" data-motion={anchor.nowDid}>
          {why}
        </div>
      )}
    </div>
  );
}

function Buttons({
  buttons,
  onHover,
  onPress,
}: {
  buttons: NowButton[];
  onHover: ((button: NowButton | null) => void) | undefined;
  onPress: ((action: NowAction) => void) | undefined;
}) {
  // The first is the default (what Enter picks before anything is highlighted):
  // last in the row, so it sits rightmost, at the box's corner.
  return (
    <ActionRow>
      {[...buttons].reverse().map((b) => (
        <Button
          key={b.key}
          kind={b.primary ? "primary" : "plain"}
          name={b.kind}
          hint={b.hint}
          focused={b.focused}
          attention={b.calling ?? false}
          onPointerEnter={() => b.index >= 0 && onHover?.(b)}
          onPointerLeave={() => onHover?.(null)}
          onPress={() => onPress?.(b.action)}
        >
          {b.view && b.who ? (
            <>
              <RogueName who={b.who} /> {b.label}
            </>
          ) : b.who ? (
            <RogueName who={b.who} />
          ) : (
            b.label
          )}
          <OddsMark odds={b.odds ?? null} />
        </Button>
      ))}
    </ActionRow>
  );
}

// ── The box ──────────────────────────────────────────────────────────────────

/**
 * Its head (the stage, and what this is) and its foot (the actions) never
 * scroll: only what's between them does, and never sideways. A choice with
 * more answers than fit scrolls within the foot, which starts at its bottom,
 * so the default answer is always in view.
 */
export function NowView({
  data,
  drop = "none",
  announced = null,
  onHover,
  onPress,
}: {
  data: NowData;
  drop?: DropState;
  /** What a screen reader is told of what is being weighed, once the player has rested on it. */
  announced?: string | null;
  /** The pointer came onto a button the keyboard can step to, which becomes the highlighted one, or left it (null). */
  onHover?: (button: NowButton | null) => void;
  onPress?: (action: NowAction) => void;
}) {
  const several = (data.proposal?.rolls.length ?? 0) > 1;
  // Under a roll or a partner's side of the table there is only room for it beside the stage, where it scrolls.
  const rest = data.rest && !data.proposal ? <Rest rest={data.rest} /> : null;
  const beside = data.test !== null || (data.table?.length ?? 0) > 0;
  // What a step did, or what rests, is said once it has been seen to happen; a turn's or a prompt's own lines are there at once.
  const told = data.showing === "step" || data.showing === "rest";
  const said = told ? `${anchor.rollSaid} ${anchor.nowDid}` : anchor.rollSaid;
  return (
    <section
      className="r-now r-panel"
      data-showing={data.showing}
      data-proposal={Boolean(data.proposal)}
      data-drop={drop !== "none"}
      data-over={drop === "over"}
      aria-label={data.label}
    >
      <div className="r-now-head" data-test={data.test !== null} data-motion={anchor.nowHead}>
        {/* Always there, so what's under it never moves. */}
        <div className="r-now-kicker">
          {data.kicker.map((part, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the parts are positional, and two can read the same
            <span key={i}>{part}</span>
          ))}
        </div>
        <div className="r-now-title" data-motion={anchor.nowText}>
          {data.title}
        </div>
        {data.test?.outcome && <Outcome success={data.test.outcome.success} />}
      </div>
      {data.table && data.table.length > 0 && <TableView table={data.table} />}
      {data.test && (
        <div className="r-now-roll" data-motion={anchor.nowRoll}>
          <RollBar numbers={data.test} />
          <RollWords numbers={data.test} />
          <TestSum test={data.test} diceOnStage={data.stage.kind === "dice"} />
        </div>
      )}
      {data.proposal && !several && <Proposal {...data.proposal} />}
      {data.proposal && several ? (
        // Each needs the box's width for its bar, so together they have the stage's place too.
        <div className="r-now-scroll">
          <Proposal {...data.proposal} />
        </div>
      ) : (
        <div className="r-now-main" data-motion={anchor.nowMain}>
          <div className="r-now-stage" data-motion={anchor.stage}>
            <Stage piece={data.stage} />
          </div>
          {data.reading ? (
            <div className="r-now-scroll">
              <ReadingView reading={data.reading} />
            </div>
          ) : (
            <div className="r-now-scroll">
              {!data.test && data.summary && (
                <span className="r-now-summary" data-motion={anchor.nowText}>
                  {data.summary}
                </span>
              )}
              <Boosts boosts={data.boosts} />
              {data.effects.length > 0 && (
                <div className="r-now-effects" data-motion={said}>
                  {data.effects.map((line, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the lines are in order, and two can read the same
                    <div key={i}>{line}</div>
                  ))}
                </div>
              )}
              {data.why && (
                <div className="r-now-why" data-motion={said}>
                  {data.why}
                </div>
              )}
              {data.hint && (
                <div className="r-now-hint" data-motion={anchor.rollSaid}>
                  {data.hint}
                </div>
              )}
              {/* Last: it's there to refer to, and the card on stage shows it too. */}
              {data.test && data.summary && <div className="r-now-text">{data.summary}</div>}
              {beside && rest}
            </div>
          )}
        </div>
      )}
      {!beside && rest}
      {data.waitingFor && (
        <div className="r-now-waiting">
          Waiting for <RogueName who={data.waitingFor} />
        </div>
      )}
      {(data.buttons.length > 0 || data.left) && (
        <div className="r-now-foot">
          {data.left && (
            <span className="r-now-left" data-motion={anchor.nowDid}>
              {data.left}
            </span>
          )}
          {data.buttons.length > 0 && (
            <Buttons buttons={data.buttons} onHover={onHover} onPress={onPress} />
          )}
        </div>
      )}
      <span className="r-spoken" aria-live="polite">
        {announced}
      </span>
    </section>
  );
}
