/**
 * What a change on screen sounds like: the sounds that go with its motions,
 * planned from the same events and the same plan (`game/motions.ts`), so each
 * lands with the thing it belongs to: a card as it leaves its deck, a blow as
 * it reaches the rogue, a lock as the room's marks change.
 *
 * It is pure, like the plan. `view/Motion.tsx` keeps the time and `ui/sound.ts`
 * plays. An objective's own sound isn't here: its card keeps its own time
 * (`view/settledObjectives.ts`).
 */
import { type GameEvent, type GameState, getCardDef, type Uid } from "@rogues/engine";
import { anchor, type Beat, MOTION_MS, type Motion, type Plan } from "./motions.ts";
import { strikeOf, struckWith } from "./weapons.ts";

/** Every sound the game makes. */
export type SoundName =
  | "draw"
  | "equip"
  | "lock"
  | "move"
  | "dice"
  | "alarm"
  | "threshold"
  | "rogueHurt"
  | "enemyHit"
  | "knife"
  | "swordSwing"
  | "swordHit"
  | "boltShot"
  | "boltHit"
  | "lanceCast"
  | "lanceHit"
  | "enemyKilled"
  | "objectiveDone"
  | "objectiveLost"
  | "victory"
  | "defeat";

/** A sound, when it starts from the start of the plan, as designed, and how far above its own pitch it is played, in semitones. */
export interface Cue {
  sound: SoundName;
  at: number;
  pitch: number;
}

export interface Sounds {
  cues: Cue[];
  /** How the game ended in this change: heard once the objectives it settled have been seen, with the game-over panel. None when the death bell rang as the Alarm killed the last of them. */
  ending: "victory" | "defeat" | null;
}

/** How long after one lock the next is heard coming off, as designed: once the last has been heard out. */
export const LOCK_APART_MS = 380;

/** How long after the blow that killed it is heard an enemy's body is heard falling, as designed. */
export const FALL_AFTER_MS = 330;

/** When the body hits the ground, from the blow: into its recording, that is the thud. The token is down with it. */
export const FALL_LANDS_MS = FALL_AFTER_MS + 40;

/** How long after a roll's dice are thrown their sound starts, as designed: the first is heard as it lands (`view/diceThrow.ts`), and the second is in the same recording. */
export const DICE_TOUCH_MS = 390;

/** Into its recording, how long a lock's click comes: its marks change with it. */
export const LOCK_CLICK_MS = 90;

/** How long before an item's card stops its sound starts: the card slows into its place, so it looks landed about 110 ms before it stops, and the recording takes 100 ms to be heard. */
export const EQUIP_LEAD_MS = 210;

/** Cards drawn one after another differ a little, so several don't sound like one repeated. */
const DRAW_PITCHES = [0, 1, -1, 0.5] as const;

function isItem(state: GameState, card: Uid): boolean {
  const id = state.cards[card]?.defId;
  const def = id === undefined ? null : getCardDef(id);
  return def?.category === "player" && def.type === "item";
}

/** Whether the last Alarm threshold reached killed the rogues still in, which it does at once. */
function alarmKilled(events: readonly GameEvent[]): boolean {
  const reached = events.findLastIndex((e) => e.type === "alarmThreshold");
  return reached >= 0 && events[reached + 1]?.type === "died";
}

/** The sounds that go with a plan, given the events it was planned from and the state it leads to. */
export function soundsOf(events: readonly GameEvent[], plan: Plan, after: GameState): Sounds {
  const cues: Cue[] = [];
  /** Things that sound the same at the same moment are heard once: every rogue's draw at Refresh. */
  const add = (sound: SoundName, at: number, pitch = 0) => {
    if (!cues.some((c) => c.sound === sound && c.at === at)) cues.push({ sound, at, pitch });
  };

  const rogues = new Set(after.rogues.map((r) => anchor.rogue(r.id)));
  /** The enemies defeated, killed or spared: a spared one doesn't fall, but it was struck. */
  const defeated = new Set(
    events.flatMap((e) => (e.type === "enemyDefeated" ? [anchor.enemy(e.enemy)] : [])),
  );
  /** What each enemy damaged was struck with. */
  const blows = new Map(
    events.flatMap((e) =>
      e.type === "enemyDamaged" || e.type === "enemyDefeated"
        ? [[anchor.enemy(e.enemy), struckWith(after, e.enemy)] as const]
        : [],
    ),
  );
  /** Each change to a room's locks is one motion, in the same order. */
  const locks = events.filter((e) => e.type === "locks");

  /** An enemy struck: the blow as it lands, and the swing before it, for which the plan left time. */
  const strike = (piece: string, at: number) => {
    const blow = blows.get(piece);
    if (blow?.swing) add(blow.swing.sound, at - blow.swing.lead);
    add(blow?.hit ?? "enemyHit", at - (blow?.rise ?? 0));
  };

  const one = (m: Motion, beat: Beat, drawn: { n: number }) => {
    switch (m.kind) {
      case "card": {
        const at = beat.at + (m.after ?? 0);
        // A card lost from a deck isn't drawn, and going to a discard pile makes no sound.
        if (m.back.from && !m.back.to && !m.lost) {
          add("draw", at, DRAW_PITCHES[drawn.n % DRAW_PITCHES.length]);
          drawn.n++;
        }
        if (m.to?.startsWith("inplay:") && isItem(after, m.card))
          add("equip", at + MOTION_MS.card - EQUIP_LEAD_MS);
        return;
      }
      case "carry":
        if (rogues.has(m.piece)) add("move", beat.at);
        return;
      case "hit":
        if (!rogues.has(m.piece)) strike(m.piece, beat.at);
        else if (m.amount > 0) add("rogueHurt", beat.at);
        return;
      case "leave": {
        if (!defeated.has(m.piece)) return;
        strike(m.piece, beat.at);
        if (m.fall) add("enemyKilled", beat.at + FALL_AFTER_MS);
        return;
      }
      case "dice":
        add("dice", beat.at + DICE_TOUCH_MS);
        return;
      default:
        return;
    }
  };

  for (const beat of plan.beats) {
    const drawn = { n: 0 };
    let off = 0;
    for (const m of beat.motions) {
      if (m.kind !== "locks") {
        one(m, beat, drawn);
        continue;
      }
      // One for each lock that comes off, one after another.
      const change = locks.shift()?.change ?? 0;
      for (let i = 0; i < -change; i++, off++) add("lock", beat.at + off * LOCK_APART_MS);
    }
  }

  // An attack that missed: the swing alone, with its result.
  for (const e of events) {
    if (e.type !== "testResolved" || e.test.kind !== "attack" || e.result.success) continue;
    const { swing } = strikeOf(after, e.test);
    if (swing) add(swing.sound, 0);
  }

  // One bell for both: the clock strikes the hour when the Alarm reaches a threshold, and chimes when it only rises.
  const threshold = events.some((e) => e.type === "alarmThreshold");
  if (alarmKilled(events)) {
    // The death bell in its place, once, as they fall.
    const falls = plan.beats.find((b) =>
      b.motions.some((m) => m.kind === "leave" && rogues.has(m.piece)),
    );
    add("defeat", falls?.at ?? 0);
  } else if (threshold || events.some((e) => e.type === "alarm")) {
    // The Alarm has no motion of its own: its number changes as the last thing before it lands.
    const hold = plan.holds.find((h) => h.anchor === anchor.alarm);
    const beat = hold && plan.beats[hold.beat];
    add(threshold ? "threshold" : "alarm", beat ? beat.at + beat.ms : 0);
  }

  const over = events.find((e) => e.type === "gameOver");
  if (!over) return { cues, ending: null };
  if (over.result.escaped.length > 0) return { cues, ending: "victory" };
  // The Alarm's own death bell has rung already.
  return { cues, ending: alarmKilled(after.log) ? null : "defeat" };
}
