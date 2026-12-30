/**
 * The "now" box: the one fixed place, at the bottom of the column on the right,
 * for what is being resolved: a roll, a reaction window, a choice, a threat,
 * a step of the rules' own. When what is happening has a card, the card stands
 * beside it, at its left, and is seen first. The box says only what nothing else
 * on screen does (a number, who it is about, what is asked), and is gone when
 * there is nothing of the kind to say.
 *
 * A pure view: it draws only its props, which `nowData` derives from a scene,
 * and from nothing else, so anything that can make a scene (the live game, an
 * example, a state part-way through an automatic step) can fill it. Every
 * number comes from the engine (`testStatus`, the log).
 *
 * Responses are played from the cards themselves, which light up where they
 * are; the box offers only the decisions with no object: Roll, Pass, a
 * choice's answers that aren't cards (a card answer is chosen on the card),
 * and Continue, for the player who leads a step that waits. They are always at its bottom right, the default rightmost.
 */
import {
  type EffectSource,
  type EnemyVitals,
  enemyVitals,
  type GameEvent,
  type GameState,
  getCardDef,
  getScenario,
  type HeldCosts,
  heldEnemies,
  listed,
  type Option,
  type Prompt,
  type SkillTest,
  type Uid,
  wouldSettle,
  zoneOf,
} from "@rogues/engine";
import { counted, rogueById, rogueName, viewedRogue } from "../game/describe.ts";
import { figures } from "../game/figures.ts";
import { isHeld, mayBackOut } from "../game/held.ts";
import { resultIn } from "../game/lastResult.ts";
import { anchor } from "../game/motions.ts";
import { extras, oddsOf, testsOf } from "../game/odds.ts";
import { type TestNumbersData, testNumbers } from "../game/roll.ts";
import { type RollMoment, rolled, UNROLLED } from "../game/rollPlay.ts";
import { leads, type PlayedStep, restsOnTurn, type StepShown, stepKind } from "../game/steps.ts";
import { keyHint } from "../input/keys.ts";
import type { Aim } from "../ui/acting.ts";
import { answersOnMap, marksFor, type PanelEntry, panelEntries } from "../ui/menuModel.ts";
import { CardFace, type ItemMarks, itemMarks } from "./Card.tsx";
import { ActionRow, Button } from "./kit.tsx";
import { addedBy, type ProposedRoll, withProposal } from "./proposal.ts";
import { ownColour, type RogueBadge, RogueName, RogueToken, rogueBadge } from "./RogueBadge.tsx";
import { RollView } from "./Roll.tsx";
import { nobodyHolds, type Scene, viewerOf } from "./scene.ts";

// ── Data ─────────────────────────────────────────────────────────────────────

/** What pressing one of the box's buttons does. */
export type NowAction =
  | { kind: "entry"; entry: PanelEntry }
  /** Backs out of the action the player is building up to. */
  | { kind: "back" }
  /** Moves everyone on from a step that waits, for the player who leads it. */
  | { kind: "continue" };

export interface NowButton {
  key: string;
  /** Its place among what the keyboard steps through (`panelEntries`), which also has the answers on the map; -1 for Continue. */
  index: number;
  /** The option's kind, "view" for another rogue's hand, or "continue". */
  kind: string;
  /** Roll, and an answer with the cards marked (Replace, Shuffle back): the box's main button. */
  primary: boolean;
  /** Highlighted for the keyboard and gamepad, with the cursor ring shown. */
  focused: boolean;
  /** The key that presses it: confirm on the highlighted button. */
  hint: string | null;
  /** Its words; for another rogue's hand, what follows their name ("can respond"); null for a rogue an answer picks. */
  label: string | null;
  /** The rogue an answer picks, or whose hand it shows. */
  who: RogueBadge | null;
  /** Another rogue's hand ("Lydia can respond"), rather than an answer. */
  view: boolean;
  action: NowAction;
}

/** The card beside the box: the one that asks for this, or that it is up against. */
export interface NowCard {
  defId: string;
  uid: Uid;
  /** It was played for the action, and could still go back to the hand. */
  held: boolean;
  /** One in play: its uses, not its cost. */
  item: ItemMarks | null;
  /** An enemy on the map: the health it has left, and its Defense and Awareness there. */
  enemy: EnemyVitals | null;
}

/** Something in play that a partner could still add to their roll, and the chance it would leave. */
export interface Help {
  label: string;
  /** "+2"; "" for something that helps another way. */
  value: string;
  odds: string;
}

export interface NowData {
  /** What it shows: a roll, a window, a choice, the opening hands, a step the rules played on their own, what rests on a turn that goes on, or a roll only being weighed. */
  showing: "test" | "window" | "choice" | "opening" | "step" | "rest" | "weighed";
  /** Its name for screen readers. */
  label: string;
  /** Whose moment it is; null for one that is everyone's. */
  who: RogueBadge | null;
  /** What they are rolling for, beside their name; "" when the card beside the box says it. */
  about: string;
  /** What is asked: a choice's question; null when the card beside the box asks it. */
  title: string | null;
  card: NowCard | null;
  test: TestNumbersData | null;
  /** The rolls something being weighed could lead to, when it asks something first, and how many more don't fit. */
  rolls: ProposedRoll[];
  more: number;
  /** What came of it, in figures ("−1 health"), or what the Alarm's threshold says. */
  says: string[];
  /** What a partner could still add to the roll that waits. */
  helps: Help[];
  buttons: NowButton[];
  /** The rogue whose player everyone waits for, when that isn't whose moment it is, or they have no player. */
  waitingFor: RogueBadge | null;
  /** Nobody holds that rogue: the game waits until someone takes their seat. */
  vacant: boolean;
  /** What this player is weighing would roll, in one line, for screen readers. */
  spoken: string | null;
}

// ── Deriving it ──────────────────────────────────────────────────────────────

/** A box with nothing in it. */
export const NOTHING: Omit<NowData, "showing" | "label"> = {
  who: null,
  about: "",
  title: null,
  card: null,
  test: null,
  rolls: [],
  more: 0,
  says: [],
  helps: [],
  buttons: [],
  waitingFor: null,
  vacant: false,
  spoken: null,
};

function cardOf({ state, held }: Pick<Scene, "state" | "held">, uid: Uid): NowCard | null {
  const defId = state.cards[uid]?.defId;
  if (defId === undefined) return null;
  const enemy = state.enemies.some((e) => e.uid === uid) ? enemyVitals(state, uid) : null;
  return { defId, uid, held: isHeld(held, uid), item: itemMarks({ state, held }, uid), enemy };
}

function badge(state: GameState, id: string): RogueBadge {
  return rogueBadge(rogueById(state, id));
}

/**
 * The card a test is up against: the threat or the room's card that asks
 * for it, the Spell or Scheme whose price it settles, or the enemy. Any other
 * card the rogue used for it is named in the sum.
 */
export function testCard(
  scene: Pick<Scene, "state" | "held">,
  { source, enemy, price }: SkillTest,
): NowCard | null {
  const asks = source?.kind === "card" ? cardOf(scene, source.card) : null;
  if (asks && (price || getCardDef(asks.defId).category !== "player")) return asks;
  return enemy === null ? null : cardOf(scene, enemy);
}

/** A test: whose, what for, its card and its numbers. */
function testNow(
  scene: Pick<Scene, "state" | "held">,
  test: SkillTest,
  numbers: TestNumbersData = testNumbers(scene.state, test),
): Pick<NowData, "label" | "who" | "about" | "card" | "test" | "says"> {
  const { state } = scene;
  const card = testCard(scene, test);
  // A card that asks for the roll is its name; an enemy isn't what is done to it.
  const asked = card !== null && card.uid !== test.enemy;
  return {
    label: test.label,
    who: badge(state, test.rogue),
    about: asked ? "" : test.label,
    card,
    test: numbers,
    says: numbers.dice
      ? []
      : [
          test.lowerDieTwice === undefined ? null : "The lower die counts twice",
          extras(test),
          wouldSettle(state, test),
        ].flatMap((line) => (line ? [line] : [])),
  };
}

/** The card a prompt belongs to: a threat just drawn, else the effect asking, else the threat being resolved, else the enemy whose blow it answers. */
function promptCard(scene: Scene, { trigger }: Prompt): NowCard | null {
  const { state } = scene;
  if (trigger?.kind === "threatDrawn") return cardOf(scene, trigger.card);
  if (trigger?.kind === "wouldTakeDamage" && trigger.source === "enemy") {
    const attack = state.log.findLast((e) => e.type === "enemyAttacked");
    if (attack?.type === "enemyAttacked") return cardOf(scene, attack.enemy);
  }
  const effect: EffectSource | undefined = state.effects.at(-1);
  if (effect) return effect.kind === "card" ? cardOf(scene, effect.card) : null;
  const threat = state.resolving.at(-1);
  return threat === undefined ? null : cardOf(scene, threat);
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
            who: entryRogue(state, entry),
            view: entry.kind === "view",
            action: { kind: "entry", entry },
          },
        ],
  );
}

/**
 * The opening hands. For a rogue still to settle theirs: the question, and the
 * one button that answers with the cards marked. For one who has, or a player
 * watching: who is still choosing.
 */
function openingNow(scene: Scene, prompt: Prompt): NowData {
  const { state } = scene;
  const viewed = viewedRogue(state, viewerOf(scene));
  const asked = prompt.options.some((o) => o.kind === "replace" && o.player === viewed?.id);
  const waiting = `Waiting for ${listed(prompt.players.map((id) => rogueName(state, id)))}`;
  return {
    ...NOTHING,
    showing: "opening",
    label: prompt.message,
    who: asked && viewed ? rogueBadge(viewed) : null,
    title: asked ? prompt.message : waiting,
    buttons: entryButtons(scene, viewed?.id ?? null),
  };
}

/** What a partner could still add to the roll they are about to make, from the cards they have in play and their own ability; what is in their hand is theirs to know. */
function helpsFor(scene: Scene, test: SkillTest): Help[] {
  const { state, others, previews } = scene;
  return others.flatMap((option): Help[] => {
    if (option.player !== test.rogue || option.kind === "roll") return [];
    if (option.card !== undefined && zoneOf(state, option.card).kind !== "inPlay") return [];
    const tests = testsOf(previews(option));
    if (!tests?.every((t) => t.now)) return [];
    const more = Math.min(...tests.map((t) => t.chosen.modifier - (t.now?.modifier ?? 0)));
    const odds = oddsOf(previews(option))?.text ?? "";
    return [{ label: addedBy(scene, option, tests), value: more > 0 ? `+${more}` : "", odds }];
  });
}

/** Who the box, about `who`, says everyone waits for: nobody when it is about them already, unless they have no player. */
function waitFor(
  scene: Scene,
  rogue: string,
  who: string | undefined,
): Pick<NowData, "waitingFor" | "vacant"> {
  const vacant = nobodyHolds(scene, rogue);
  return { waitingFor: vacant || rogue !== who ? badge(scene.state, rogue) : null, vacant };
}

/** A window, test or choice waiting for an answer. */
function promptNow(scene: Scene, prompt: Prompt): NowData {
  const { state, seats } = scene;
  if (prompt.kind === "mulligan") return openingNow(scene, prompt);
  const viewed = viewedRogue(state, viewerOf(scene));
  const { trigger } = prompt;
  const asked = prompt.players[0];
  const mine = prompt.players.some((id) => seats.includes(id));
  const about = trigger && "test" in trigger ? trigger.test.rogue : trigger?.rogue;
  const who = about ?? asked;
  const shared = {
    ...NOTHING,
    label: prompt.message,
    who: who === undefined ? null : badge(state, who),
    // The default comes first and is drawn rightmost: Back, last, is at the left.
    buttons: [
      ...entryButtons(scene, viewed?.id ?? null),
      ...(mayBackOut(scene.held, seats) ? [backButton(scene)] : []),
    ],
    ...(!mine && asked !== undefined && waitFor(scene, asked, who)),
  };
  if (prompt.kind === "choice") {
    return {
      ...shared,
      showing: "choice",
      title: prompt.message,
      card: promptCard(scene, prompt),
    };
  }
  if (trigger?.kind === "beforeTest" || trigger?.kind === "afterRoll") {
    return {
      ...shared,
      ...testNow(scene, trigger.test),
      showing: prompt.kind === "test" ? "test" : "window",
      helps: trigger.kind === "beforeTest" && !mine ? helpsFor(scene, trigger.test) : [],
    };
  }
  const title =
    trigger?.kind === "wouldTakeDamage"
      ? `${trigger.amount} damage`
      : trigger?.kind === "threatDrawn"
        ? null
        : prompt.message;
  return { ...shared, showing: "window", title, card: promptCard(scene, prompt) };
}

/** A rogue's turn: what rests of their last action. With nothing resting there is no box: the strip and the plate say whose turn it is and what is left of it, and what ends it is on the plate (`Plate.tsx`). */
function turnNow({ state, rest }: Scene): NowData | null {
  const told = rest && restsOnTurn(state, rest) ? restTold(rest) : null;
  return told && { ...NOTHING, ...told, showing: "rest" };
}

/** The button that moves everyone on from a step that waits: its leader's default action. */
function moveOn(scene: Scene): NowButton {
  const { ui } = scene;
  return {
    key: "continue",
    index: -1,
    kind: "continue",
    primary: true,
    focused: ui.cursorVisible,
    hint: keyHint("confirm", ui.device),
    label: "Continue",
    who: null,
    view: false,
    action: { kind: "continue" },
  };
}

/**
 * A step the rules played on their own, shown before the game moves on. On one
 * that waits, the player who leads it has one action, which moves everyone on,
 * and anyone else is told who they wait for, and when that rogue has no player.
 * One that passes, and has nothing to say that the map or a card doesn't show,
 * has no box.
 */
function stepNow(scene: Scene, step: StepShown): NowData | null {
  const told = stepTold(scene.state, step);
  if (!step.hold) return told && { ...NOTHING, ...told, showing: "step" };
  const leading = leads(step, scene.seats);
  const leader = step.leader === null ? null : badge(scene.state, step.leader);
  const shown = { ...NOTHING, label: "What happened", who: leader, ...told };
  return {
    ...shown,
    showing: "step",
    buttons: leading ? [moveOn(scene)] : [],
    ...(!leading && leader && waitFor(scene, leader.id, shown.who?.id)),
  };
}

/** What a step, or what rests, has to say; null for one that has nothing. */
type Told = Pick<NowData, "label"> & Partial<NowData>;

/** What happened in a step, from the events it logged, with the game as it stood then. */
function stepTold(
  state: GameState,
  { events, ahead }: Pick<StepShown, "events" | "ahead">,
): Told | null {
  const last = <T extends GameEvent["type"]>(type: T) =>
    events.findLast((e): e is Extract<GameEvent, { type: T }> => e.type === type);
  const after = (e: GameEvent) => events.slice(events.indexOf(e) + 1);
  const on = { state, held: null };
  // What a Spell does, with its roll still to come: the map shows it.
  if (ahead) return testNow(on, ahead);
  /** Someone's, with a card or without; nothing when there is nothing to say of it. */
  const told = (
    label: string,
    who: string | null,
    card: Uid | null,
    did: readonly GameEvent[],
  ): Told | null => {
    const says = figures(state, did, who);
    if (says.length === 0) return null;
    return {
      label,
      who: who === null ? null : badge(state, who),
      card: card === null ? null : cardOf(on, card),
      says,
    };
  };
  switch (stepKind(events)) {
    case "roll": {
      // The step is the dice's landing, and passes with it.
      const rolled = last("rolled");
      return rolled ? testNow(on, rolled.test) : null;
    }
    case "result": {
      const result = resultIn([...events]);
      if (!result) return null;
      const { test, effects } = result;
      return {
        ...testNow(on, test, testNumbers(state, test, result.result)),
        says: figures(state, effects, test.rogue),
      };
    }
    case "reveal": {
      const revealed = last("revealed");
      if (!revealed) return null;
      return told("Room revealed", last("moved")?.rogue ?? null, null, after(revealed));
    }
    case "threat": {
      const drawn = last("threatResolved");
      if (!drawn) return null;
      // What it did: everything since it was drawn (a card cancelled before it is in the step too).
      const since = events.findLast((e) => e.type === "threatDrawn" && e.card === drawn.card);
      return {
        label: "Threat",
        who: badge(state, drawn.rogue),
        card: cardOf(on, drawn.card),
        says: figures(state, since ? after(since) : events, drawn.rogue),
      };
    }
    case "enemyAttacked": {
      const attack = last("enemyAttacked");
      return attack ? told("Attack", attack.rogue, attack.enemy, after(attack)) : null;
    }
    case "dangerActed": {
      const acted = last("dangerActed");
      return acted ? told("Danger", acted.rogue, acted.card, after(acted)) : null;
    }
    case "threshold": {
      const [reached] = events;
      if (reached?.type !== "alarmThreshold") return null;
      const { alarmThresholds } = getScenario(state.scenario);
      const text = alarmThresholds.find((t) => t.level === reached.level)?.text;
      const brought = events.find((e) => e.type === "cardMoved" && e.to.kind === "enemies");
      const card = brought?.type === "cardMoved" ? cardOf(on, brought.card) : null;
      return {
        label: `Alarm ${reached.level}`,
        who: null,
        title: `Alarm ${reached.level}`,
        card,
        says: text ? [text] : [],
      };
    }
    case "death": {
      const died = last("died");
      return died ? told("Death", died.rogue, null, [died]) : null;
    }
    case "handReplaced": {
      const replaced = last("handReplaced");
      if (!replaced) return null;
      const who = badge(state, replaced.rogue);
      return { label: "Hand", who, says: [`${counted(replaced.count, "new card")}`] };
    }
    case "phaseEnd": {
      // The cards attached to rooms that took effect: each leaves its room as it does.
      const spent = events.find((e) => e.type === "cardMoved" && e.from.kind === "attached");
      const card = spent?.type === "cardMoved" ? spent.card : null;
      // Its own way to the pile isn't a card anyone lost.
      const did = events.filter((e) => e !== spent);
      return told("Phase end", null, card, did);
    }
    case "noMove":
    case "enemyMoved": {
      // Who didn't move is what the map can't show, and why.
      const held = heldEnemies(state, events);
      if (held.length === 0) return null;
      const names = listed(held.map((e) => e.name));
      return {
        label: "Enemies move",
        title: `${names} ${held.length === 1 ? "stays" : "stay"}`,
        says: [...new Set(held.map((e) => e.why))],
      };
    }
    case "refresh":
      // What Refresh always gives is seen as it comes: only what it cost someone is news.
      return told(
        "Refresh",
        null,
        null,
        events.filter((e) => ["damage", "damagePrevented", "died"].includes(e.type)),
      );
    default:
      return told("What happened", null, null, events);
  }
}

/** What rests, as it was told when it happened, less the card played for it: that is done with, and in its pile. */
function restTold({ state, events }: PlayedStep): Told | null {
  const told = stepTold(state, { events });
  if (!told?.card || getCardDef(told.card.defId).category !== "player") return told;
  return { ...told, card: null, about: told.label };
}

/**
 * What the "now" box shows for a scene; null when it is gone. The one function
 * that fills it: a step the rules played on their own comes first, while one is
 * being shown; then a prompt waiting for an answer, and the turn. Something
 * being weighed shows in it for as long as it is pointed at.
 */
export function nowData(scene: Scene): NowData | null {
  return withProposal(scene, resolvingNow(scene));
}

/** What is being resolved now. */
function resolvingNow(scene: Scene): NowData | null {
  const { state, step } = scene;
  if (step) return stepNow(scene, step);
  const prompt = state.pending;
  if (!prompt) return null;
  return prompt.kind === "action" ? turnNow(scene) : promptNow(scene, prompt);
}

// ── Pieces ───────────────────────────────────────────────────────────────────

/** Whose moment it is, and what they are rolling for. A card played for it goes here. */
function Who({ who, about }: { who: RogueBadge; about: string }) {
  return (
    <div className="r-now-who" style={ownColour(who.defId)} data-motion={anchor.stage}>
      <RogueToken who={who} size="thumb" />
      <b>{who.name}</b>
      <span>{about}</span>
    </div>
  );
}

function Rolls({ rolls, more }: Pick<NowData, "rolls" | "more">) {
  return (
    <div className="r-now-rolls">
      {rolls.map((roll) => (
        <div key={roll.label}>
          <span>{roll.label}</span>
          <span>
            Need <b>{roll.target}</b>
          </span>
          <em>{roll.chance}</em>
        </div>
      ))}
      {more > 0 && <span>and {more} more</span>}
    </div>
  );
}

function Helps({ helps }: { helps: Help[] }) {
  return (
    <div className="r-now-helps">
      {helps.map((help, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two of a card read the same
        <div key={i}>
          <span>{help.label}</span>
          <span>{help.value}</span>
          <b>{help.odds}</b>
        </div>
      ))}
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
          hint={b.hint}
          focused={b.focused}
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
        </Button>
      ))}
    </ActionRow>
  );
}

// ── The box ──────────────────────────────────────────────────────────────────

/**
 * Two things, each always in the one place and at the one size: the card, when
 * there is one, and the box to its right. Only a choice with more answers than
 * fit scrolls, within the foot, which starts at its bottom, so the default
 * answer is always in view.
 */
export function NowView({
  data,
  at,
  held = null,
  drop = null,
  announced = null,
  onHover,
  onPress,
}: {
  data: NowData | null;
  /** How much of the roll has been told; all of it, unless the motion layer is playing it. */
  at?: RollMoment | null;
  /** What the action being built up to would cost: a card in the sum that is only held is marked. */
  held?: HeldCosts | null;
  drop?: Aim;
  /** What a screen reader is told of what is being weighed, once the player has rested on it. */
  announced?: string | null;
  /** The pointer came onto a button the keyboard can step to, which becomes the highlighted one, or left it (null). */
  onHover?: (button: NowButton | null) => void;
  onPress?: (action: NowAction) => void;
}) {
  const spoken = (
    <span className="r-spoken" aria-live="polite">
      {announced}
    </span>
  );
  if (!data) return <div className="r-now-place">{spoken}</div>;
  const { test, card, buttons, showing, says, helps, waitingFor, vacant } = data;
  const moment = test && ((test.dice && (at ?? rolled(test.terms.length))) || UNROLLED);
  const foot = buttons.length > 0 && (
    <Buttons buttons={buttons} onHover={onHover} onPress={onPress} />
  );
  // What a step did is said once it has been seen to happen; what a prompt asks is there at once.
  const did = showing === "step" || showing === "rest" ? anchor.nowDid : undefined;
  return (
    <div className="r-now-place">
      {card && (
        <div
          key={card.uid}
          className="r-now-card"
          data-held={card.held}
          data-motion={`${anchor.nowCard} ${anchor.card(card.uid)}`}
        >
          <CardFace
            defId={card.defId}
            size="full"
            {...(card.item && { item: card.item })}
            {...(card.enemy && { enemy: card.enemy })}
          />
        </div>
      )}
      <section
        className="r-now r-panel"
        data-showing={showing}
        data-beside={card !== null}
        data-rolling={Boolean(moment?.thrown && !moment.settled)}
        data-aim={drop ?? undefined}
        data-motion={anchor.now}
        aria-label={data.label}
      >
        {data.who && <Who who={data.who} about={data.about} />}
        {test && moment ? (
          <RollView
            numbers={test}
            at={moment}
            held={(uid) => isHeld(held, uid)}
            crowded={helps.length > 0}
          />
        ) : (
          data.title && <div className="r-now-title">{data.title}</div>
        )}
        {data.rolls.length > 0 && <Rolls rolls={data.rolls} more={data.more} />}
        {helps.length > 0 && <Helps helps={helps} />}
        {says.length > 0 && (!test?.dice || moment?.settled) && (
          <div className="r-now-says" data-motion={did}>
            {says.map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines are in order, and two can read the same
              <p key={i}>{line}</p>
            ))}
          </div>
        )}
        <div className="r-now-foot" data-motion={showing === "step" ? anchor.nowDid : undefined}>
          {waitingFor && (
            <div className="r-now-waiting">
              Waiting for <RogueName who={waitingFor} />
              {vacant && <span className="r-frame-open">No player</span>}
            </div>
          )}
          {foot}
        </div>
      </section>
      {spoken}
    </div>
  );
}
