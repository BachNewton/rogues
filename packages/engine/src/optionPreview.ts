/**
 * What choosing an option leads to, for a player still deciding: the roll it
 * would start, the roll it would change, or, once the dice are down, the
 * outcome as it would then stand.
 *
 * Built on replay, so it is exact for every card and rule with nothing said
 * here about any of them: a copy of the game takes the option, and the test
 * then waiting is read from it (`testStatus`). It says what the option leads
 * to; what is worth showing of it is a UI's to decide.
 *
 * It never tells what a player couldn't know before choosing. An option that
 * brings out anything random or hidden before its roll (a die, a shuffle, a
 * drawn card, a room revealed: `reveals` in `backOut.ts`) has no preview, whatever
 * came out.
 */
import { reveals } from "./backOut.ts";
import { type Command, Game } from "./game.ts";
import { type TestStatus, testStatus } from "./preview.ts";
import type { GameEvent, GameState, Option, RogueId, SkillTest } from "./types.ts";

/** How a rolled test stands, and what that does to the testing rogue. */
export interface Outcome {
  status: TestStatus;
  /** The damage it deals the testing rogue, before anyone responds to the damage: 0 for none. */
  damage: number;
}

/** What a success of a test does beyond the usual one damage or one lock. */
export type SuccessGains = Pick<SkillTest, "bonusDamage" | "extraLocks">;

export type OptionPreview =
  /**
   * A test waits for its roll: `chosen`, with what is added and its chance.
   * `now` is the same test as it stands without the option; null when the
   * option is what starts it. `gains` is what the option adds to a success,
   * beside its chance.
   */
  | {
      kind: "test";
      test: SkillTest;
      now: TestStatus | null;
      chosen: TestStatus;
      gains: SuccessGains;
    }
  /** The dice are down: the outcome with the option, and as it stands. Nothing is left to chance. */
  | { kind: "outcome"; test: SkillTest; now: Outcome; chosen: Outcome }
  /**
   * Another choice comes before any roll. Each of its answers has its own
   * preview, null for one that leads to no roll; at least one leads to one.
   */
  | {
      kind: "choice";
      message: string;
      answers: { option: Option; preview: OptionPreview | null }[];
    };

/**
 * Previews an option of the prompt that was pending when it was made. Null for
 * one that leads to no roll, or to one that can't be told of beforehand. Each
 * option is worked out the first time it is asked about, and then kept.
 */
export type OptionPreviews = (option: Option) => OptionPreview | null;

/** The previews of a game's pending prompt. What the game does afterwards doesn't change them. */
export function optionPreviews(game: Game): OptionPreviews {
  const known = new Map<string, OptionPreview | null>();
  const at = new LookAhead(game.setup, [...game.commands]);
  return (option) => {
    const key = `${option.player}:${option.id}`;
    const seen = known.get(key);
    if (seen !== undefined) return seen;
    const preview = at.after(option);
    known.set(key, preview);
    return preview;
  };
}

/**
 * What an option asks next: the answers it will offer, before anything else
 * happens. None for one that asks nothing, or whose question can't be told of
 * beforehand (something random or hidden comes out first).
 */
export type OptionAsks = (option: Option) => readonly Option[];

/** What the options of a game's pending prompt ask. What the game does afterwards doesn't change it. */
export function optionAsks(game: Game): OptionAsks {
  const known = new Map<string, readonly Option[]>();
  const at = new LookAhead(game.setup, [...game.commands]);
  return (option) => {
    const key = `${option.player}:${option.id}`;
    const answers = known.get(key) ?? at.asks(option);
    known.set(key, answers);
    return answers;
  };
}

/** What each of these always leads to: dice, or a card off a face-down deck. */
const ALWAYS_REVEALS: ReadonlySet<Option["kind"]> = new Set(["roll", "draw"]);

/** A test waiting for its roll: where it stands. */
interface Waiting {
  status: TestStatus;
  gains: SuccessGains;
}

/** Where the game stood at the pending prompt. */
interface Base {
  log: number;
  rng: number;
  nextTestId: number;
  /** The prompt is a choice itself. */
  choosing: boolean;
  /** The test waiting for its roll, as it stands. */
  waiting: Waiting | null;
  /** The test whose roll the pending window is about. */
  rolled: SkillTest | null;
}

/** The game at its pending prompt, to be taken further on copies. */
class LookAhead {
  private readonly setup: Game["setup"];
  private readonly commands: readonly Command[];
  private base: Base | null = null;
  private outcomeNow: Outcome | null = null;

  constructor(setup: Game["setup"], commands: readonly Command[]) {
    this.setup = setup;
    this.commands = commands;
  }

  after(option: Option): OptionPreview | null {
    if (ALWAYS_REVEALS.has(option.kind) || option.pick) return null;
    const { game, base } = this.fork();
    return this.follow(game, base, [option], !base.choosing);
  }

  asks(option: Option): readonly Option[] {
    if (ALWAYS_REVEALS.has(option.kind) || option.pick) return [];
    const { game, base } = this.fork();
    if (!offers(game, option)) return [];
    game.choose(option.player, option.id);
    const { pending, rng, log } = game.state;
    const asked = pending?.kind === "choice" && rng === base.rng;
    return asked && !log.slice(base.log).some(reveals) ? pending.options : [];
  }

  /** A copy of the game at the prompt. */
  private fork(): { game: Game; base: Base } {
    const game = Game.replay(this.setup, this.commands);
    const { state } = game;
    const waiting = testWaiting(state);
    this.base ??= {
      log: state.log.length,
      rng: state.rng,
      nextTestId: state.nextTestId,
      choosing: state.pending?.kind === "choice",
      waiting: waiting && standing(state, waiting),
      rolled: structuredClone(rolledTest(state)),
    };
    return { game, base: this.base };
  }

  /**
   * Where the last answer of a path leads, on a copy that has taken the rest
   * of it. Looks into the answers of one choice at most, the prompt itself
   * included: no roll is further off, and a card that asks several things in a
   * row (Cool Head) would branch without end.
   */
  private follow(
    game: Game,
    base: Base,
    path: readonly Option[],
    intoChoice: boolean,
  ): OptionPreview | null {
    const option = path.at(-1);
    if (!option || !offers(game, option)) return null;
    game.record = base.rolled !== null;
    game.choose(option.player, option.id);
    const { state } = game;
    const prompt = state.pending;

    if (base.rolled && prompt?.kind !== "choice") {
      const chosen = outcomeOf(game, base.rolled, base);
      this.outcomeNow ??= outcomeOf(this.fork().game, base.rolled, base);
      const now = this.outcomeNow;
      return chosen && now && { kind: "outcome", test: base.rolled, now, chosen };
    }
    if (state.rng !== base.rng || state.log.slice(base.log).some(reveals)) return null;

    const test = testWaiting(state);
    if (test) {
      const before = this.before(base, test);
      return {
        kind: "test",
        test,
        now: before?.status ?? null,
        chosen: testStatus(state, test),
        gains: {
          bonusDamage: test.bonusDamage - (before?.gains.bonusDamage ?? 0),
          extraLocks: test.extraLocks - (before?.gains.extraLocks ?? 0),
        },
      };
    }
    if (prompt?.kind !== "choice" || !intoChoice) return null;
    const { message, options } = prompt;
    const answers = options.map((answer, i) => {
      // The first answer goes on from this copy; each of the others needs its own.
      const copy = i === 0 ? game : this.fork().game;
      if (i > 0) for (const step of path) copy.choose(step.player, step.id);
      return { option: answer, preview: this.follow(copy, base, [...path, answer], false) };
    });
    return answers.some((a) => a.preview) ? { kind: "choice", message, answers } : null;
  }

  /** How a test stood when the pending prompt came; null for one that hadn't started. */
  private before(base: Base, test: SkillTest): Waiting | null {
    if (test.id >= base.nextTestId) return null;
    if (base.waiting) return base.waiting;
    // A boost is asking something before it takes effect: the test is as its own prompt had it.
    const asked = this.commands.findLastIndex((c) => c.type === "choose");
    const { state } = Game.replay(this.setup, this.commands.slice(0, Math.max(0, asked)));
    const waiting = testWaiting(state);
    this.base = { ...base, waiting: waiting && standing(state, waiting) };
    return this.base.waiting;
  }
}

function offers(game: Game, option: Option): boolean {
  return (
    game.state.pending?.options.some((o) => o.id === option.id && o.player === option.player) ??
    false
  );
}

function testWaiting(state: GameState): SkillTest | null {
  const trigger = state.pending?.trigger;
  return trigger?.kind === "beforeTest" ? trigger.test : null;
}

/** Where a test waiting for its roll stands, with nothing that changes as the game goes on. */
function standing(state: GameState, test: SkillTest): Waiting {
  const { bonusDamage, extraLocks } = test;
  return { status: testStatus(state, test), gains: { bonusDamage, extraLocks } };
}

/** The test whose roll the pending window is about. */
function rolledTest(state: GameState): SkillTest | null {
  const trigger = state.pending?.trigger;
  return trigger?.kind === "afterRoll" ? trigger.test : null;
}

/**
 * How a rolled test comes out from here with no further response, played on in
 * a copy: every rogue passes. Null if anything random came first.
 */
function outcomeOf(game: Game, rolled: SkillTest, base: Base): Outcome | null {
  let resolved = resolution(game, rolled);
  while (!resolved && rolledTest(game.state)?.id === rolled.id) {
    const player = game.state.pending?.players[0] as RogueId;
    game.record = true;
    game.choose(player, `pass:${player}`);
    resolved = resolution(game, rolled);
  }
  if (!resolved) return null;
  const { log } = game.state;
  const at = resolved.state.log.length;
  if (resolved.state.rng !== base.rng || log.slice(base.log, at).some(reveals)) return null;
  return {
    status: testStatus(resolved.state, resolved.test),
    damage: damageFrom(game.state, log.slice(at), rolled.rogue),
  };
}

/** The test as it resolved in the last command, with the game as it stood then; null if it didn't. */
function resolution(game: Game, rolled: SkillTest): { test: SkillTest; state: GameState } | null {
  for (const { event, state } of game.updates) {
    if (event.type === "testResolved" && event.test.id === rolled.id)
      return { test: event.test, state };
  }
  return null;
}

/** Whether an event is past what a test's result did: the game going on, or something coming to light. */
function movesOn(event: GameEvent): boolean {
  switch (event.type) {
    case "encounterResolved":
    case "turnStarted":
    case "phase":
    case "threatStep":
      return true;
    default:
      return reveals(event);
  }
}

/** The damage a test's result dealt the testing rogue: what was logged of it, or what waits on a response. */
function damageFrom(state: GameState, after: readonly GameEvent[], rogue: RogueId): number {
  const end = after.findIndex(movesOn);
  const events = end < 0 ? after : after.slice(0, end);
  const dealt = events.reduce(
    (sum, e) => (e.type === "damage" && e.rogue === rogue ? sum + e.amount : sum),
    0,
  );
  const trigger = state.pending?.trigger;
  const waiting =
    end < 0 && trigger?.kind === "wouldTakeDamage" && trigger.rogue === rogue ? trigger.amount : 0;
  return dealt + waiting;
}
