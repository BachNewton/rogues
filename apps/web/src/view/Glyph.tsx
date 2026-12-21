/** Small interface glyphs, named by what they mean, drawn in the text colour. */
import type { WaitingFor } from "@rogues/engine";

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const PATHS = {
  /** A location's Defense. */
  defense: <path d="M12 2.5 19.5 5v6c0 5-3.2 8.8-7.5 10.5C7.7 19.8 4.5 16 4.5 11V5Z" />,
  /** A locked room: a padlock with room on its body for the Defense (game-icons.net, Delapouite's "plain padlock"). */
  locked: (
    <g transform="scale(0.046875)">
      <path d="M256 18.15c-81.1 0-146.6 65.51-146.6 146.45v72.3H159v-69.1c0-53.7 43.4-97.24 97-97.24 53.5 0 97 44.84 97 97.24v69.1h49.6v-72.3c0-78.94-65.7-146.45-146.6-146.45zM86.9 255.6C72.3 278.4 64 304.7 64 332.4c0 88.3 85 161.5 192 161.5s192-73.2 192-161.5c0-27.7-8.3-54-22.9-76.8z" />
    </g>
  ),
  /** An exhausted card, which readies at the next Refresh. */
  recharge: (
    <>
      <path
        d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path d="M20.5 3v6.5H14Z" />
    </>
  ),
  /** A test that succeeded. */
  success: (
    <path
      d="M4.5 12.5 9.5 17.5 19.5 6.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  /** A test that failed. */
  failure: (
    <path
      d="M6 6 18 18M18 6 6 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
    />
  ),
  /** Damage to a rogue: a heart. */
  damage: (
    <path d="M12 20.5S3 15 3 8.8C3 6 5.1 4 7.6 4c1.8 0 3.4 1 4.4 2.6C13 5 14.6 4 16.4 4 18.9 4 21 6 21 8.8c0 6.2-9 11.7-9 11.7Z" />
  ),
  /** A rogue moving: footsteps. */
  move: (
    <>
      <path d="M7.2 3c1.9 0 3 1.9 3 4.4 0 2.3-.8 4-1 5.3H5.3C5 11.2 4.4 9.6 4.4 7.6 4.4 5 5.4 3 7.2 3Z" />
      <path d="M5.4 14.4h3.8l-.2 1.9c-.2 1.4-1 2.2-1.9 2.2s-1.8-.9-1.8-2.3Z" />
      <path d="M16.8 7.5c1.8 0 2.8 2 2.8 4.6 0 2-.6 3.6-.9 5.1h-3.9c-.2-1.3-1-3-1-5.3 0-2.5 1.1-4.4 3-4.4Z" />
      <path d="M14.8 18.9h3.8l-.1 1.2c-.1 1.2-.9 1.9-1.8 1.9s-1.8-.8-1.9-2.1Z" />
    </>
  ),
  /** A skill test or its roll: a die. */
  test: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" {...STROKE} />
      <circle cx="8.5" cy="8.5" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="15.5" cy="15.5" r="1.7" />
    </>
  ),
  /** An attack: a sword. */
  attack: (
    <>
      <path d="M20 4 9.5 14.5M20 4v4.2L10.6 17.6M20 4h-4.2L6.4 13.4" {...STROKE} />
      <path d="M5.5 12.5 11.5 18.5M8 16 4 20" {...STROKE} />
    </>
  ),
  /** Picking a lock: a padlock. */
  lock: (
    <>
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" {...STROKE} />
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
    </>
  ),
  /** An encounter card being drawn: a card. */
  encounter: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="2" {...STROKE} />
      <path d="M12 8.5 14.5 12 12 15.5 9.5 12Z" />
    </>
  ),
  /** The start of a round: the sun rising. */
  round: (
    <>
      <path d="M6.5 17a5.5 5.5 0 0 1 11 0Z" />
      <path d="M3 20h18M12 4.5v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11M2.5 16h1.5M20 16h1.5" {...STROKE} />
    </>
  ),
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name }: { name: GlyphName }) {
  return (
    <svg className="r-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

/**
 * The icon for what a waiting card waits for. Mostly its timing; a card that
 * waits for one kind of test (an attack, a lock pick) shows that kind, which
 * only its words say.
 */
export function waitingGlyph(waitingFor: WaitingFor): GlyphName {
  switch (waitingFor.trigger) {
    case "startOfRound":
      return "round";
    case "beforeTest":
    case "afterRoll":
      if (/\battack/i.test(waitingFor.label)) return "attack";
      if (/\block/i.test(waitingFor.label)) return "lock";
      return "test";
    case "wouldTakeDamage":
      return "damage";
    case "encounterDrawn":
      return "encounter";
    case "afterMove":
      return "move";
  }
}
