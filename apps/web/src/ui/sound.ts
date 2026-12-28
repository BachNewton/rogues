/**
 * The one place the game makes a sound. The motion layer says what to play and
 * when (`game/sounds.ts`); nothing here knows about the game, and no view plays
 * a sound itself.
 *
 * A browser allows no sound until the player has clicked or pressed something,
 * so the first click or key press starts it, unasked: until then the game is
 * silent. A sound that can't be played (not loaded yet, the page out of sight)
 * is skipped, never kept for later, since it would come after what it was about.
 */
import alarmUrl from "../assets/sounds/alarm.mp3";
import boltHitUrl from "../assets/sounds/bolt-hit.mp3";
import boltShotUrl from "../assets/sounds/bolt-shot.mp3";
import defeatUrl from "../assets/sounds/defeat.mp3";
import diceUrl from "../assets/sounds/dice.mp3";
import drawUrl from "../assets/sounds/draw.mp3";
import enemyHitUrl from "../assets/sounds/enemy-hit.mp3";
import enemyKilledUrl from "../assets/sounds/enemy-killed.mp3";
import equipUrl from "../assets/sounds/equip.mp3";
import knifeUrl from "../assets/sounds/knife.mp3";
import lanceCastUrl from "../assets/sounds/lance-cast.mp3";
import lanceHitUrl from "../assets/sounds/lance-hit.mp3";
import lockUrl from "../assets/sounds/lock.mp3";
import moveUrl from "../assets/sounds/move.mp3";
import objectiveDoneUrl from "../assets/sounds/objective-done.mp3";
import objectiveLostUrl from "../assets/sounds/objective-lost.mp3";
import rogueHurtUrl from "../assets/sounds/rogue-hurt.mp3";
import swordHitUrl from "../assets/sounds/sword-hit.mp3";
import swordSwingUrl from "../assets/sounds/sword-swing.mp3";
import thresholdUrl from "../assets/sounds/threshold.mp3";
import victoryUrl from "../assets/sounds/victory.mp3";
import type { SoundName } from "../game/sounds.ts";
import { useSettings } from "./settings.ts";

/** Each sound's file, and how loud it is beside the others: what happens often is quieter. */
const CLIPS: Record<SoundName, { url: string; gain: number }> = {
  draw: { url: drawUrl, gain: 0.76 },
  equip: { url: equipUrl, gain: 0.7 },
  lock: { url: lockUrl, gain: 0.8 },
  dice: { url: diceUrl, gain: 1.32 },
  move: { url: moveUrl, gain: 0.6 },
  alarm: { url: alarmUrl, gain: 0.41 },
  threshold: { url: thresholdUrl, gain: 0.41 },
  rogueHurt: { url: rogueHurtUrl, gain: 1.41 },
  enemyHit: { url: enemyHitUrl, gain: 0.95 },
  knife: { url: knifeUrl, gain: 0.73 },
  swordSwing: { url: swordSwingUrl, gain: 0.64 },
  swordHit: { url: swordHitUrl, gain: 0.64 },
  boltShot: { url: boltShotUrl, gain: 1.12 },
  boltHit: { url: boltHitUrl, gain: 1.12 },
  lanceCast: { url: lanceCastUrl, gain: 1.41 },
  lanceHit: { url: lanceHitUrl, gain: 1.41 },
  enemyKilled: { url: enemyKilledUrl, gain: 1.88 },
  objectiveDone: { url: objectiveDoneUrl, gain: 1.68 },
  objectiveLost: { url: objectiveLostUrl, gain: 1.05 },
  victory: { url: victoryUrl, gain: 0.68 },
  defeat: { url: defeatUrl, gain: 0.65 },
};

let out: { context: AudioContext; volume: GainNode } | null = null;
const loaded = new Map<SoundName, AudioBuffer>();

/** The volume as it is played: squared, since loudness is heard that way, so half the slider sounds half as loud. */
function level(): number {
  const { volume, muted } = useSettings.getState();
  return muted ? 0 : volume ** 2;
}

async function load(context: AudioContext, name: SoundName): Promise<void> {
  try {
    const file = await fetch(CLIPS[name].url);
    loaded.set(name, await context.decodeAudioData(await file.arrayBuffer()));
  } catch {
    // This one stays silent: the game says everything on screen too.
  }
}

/** The player clicked or pressed something: sound may start, or start again after the browser paused it. */
function wake(): void {
  if (!out) {
    const context = new AudioContext();
    const volume = context.createGain();
    volume.gain.value = level();
    volume.connect(context.destination);
    out = { context, volume };
    for (const name of Object.keys(CLIPS) as SoundName[]) void load(context, name);
  }
  if (out.context.state !== "running") out.context.resume().catch(() => {});
}

if (typeof window !== "undefined" && "AudioContext" in window) {
  for (const type of ["pointerdown", "pointerup", "keydown"])
    window.addEventListener(type, wake, { capture: true });
  useSettings.subscribe(() => {
    if (out) out.volume.gain.value = level();
  });
}

/** Plays a sound now, `pitch` semitones above its own. */
export function playSound(name: SoundName, pitch = 0): AudioBufferSourceNode | null {
  const buffer = loaded.get(name);
  if (!out || !buffer || out.context.state !== "running" || document.hidden) return null;
  const source = out.context.createBufferSource();
  const gain = out.context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 2 ** (pitch / 12);
  gain.gain.value = CLIPS[name].gain;
  source.connect(gain).connect(out.volume);
  source.start();
  return source;
}

let sample: AudioBufferSourceNode | null = null;

/** Lets the player hear the volume they just set, in place of the last they heard. */
export function sampleSound(): void {
  sample?.stop();
  sample = playSound("lock");
}
