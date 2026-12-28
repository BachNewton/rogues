/** Small interface glyphs, named by what they mean, drawn in the text colour. */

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
  /** Kept in a room: an anchor. */
  kept: (
    <>
      <circle cx="12" cy="5" r="2.4" {...STROKE} />
      <path d="M12 7.4V21M7.5 11h9M3.5 13.5c.4 4.4 3.8 7.5 8.5 7.5s8.100-3.1 8.5-7.5" {...STROKE} />
    </>
  ),
  /** A card played that has more to do as its rogue's turn ends: a card, and a clock on its corner. */
  owed: (
    <>
      <path
        d="M8.5 20H6a1.5 1.5 0 0 1-1.5-1.5v-14A1.5 1.5 0 0 1 6 3h8.5A1.5 1.5 0 0 1 16 4.5V7"
        {...STROKE}
      />
      <circle cx="15.5" cy="15.5" r="5.5" {...STROKE} />
      <path d="M15.5 12.5v3.200l2 1.400" {...STROKE} />
    </>
  ),
  /** Where something goes: an arrow, pointing right until turned. */
  toward: <path d="M4 12h14.5M12.5 5.5 19 12l-6.5 6.5" {...STROKE} strokeWidth={3} />,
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
  /** A round beginning: the sun rising. */
  round: (
    <>
      <path d="M6.5 17a5.5 5.5 0 0 1 11 0Z" />
      <path d="M3 20h18M12 4.5v3M4.9 8.9l2.1 2.1M19.1 8.9 17 11M2.5 16h1.5M20 16h1.5" {...STROKE} />
    </>
  ),
  /** Might: a dumbbell. */
  might: <path d="M6.5 6v12M17.5 6v12M3 9v6M21 9v6M6.5 12h11" {...STROKE} />,
  /** Dexterity: a key. */
  dexterity: (
    <>
      <circle cx="7.5" cy="12" r="4" {...STROKE} />
      <path d="M11.5 12H21M18.5 12v4M15.5 12v3" {...STROKE} />
    </>
  ),
  /** Agility: two chevrons, quick. */
  agility: <path d="M4.5 5.5 11 12l-6.5 6.5M12.5 5.5 19 12l-6.5 6.5" {...STROKE} />,
  /** Will: a flame. */
  will: (
    <path
      d="M12 2.5c1 4.4 7 6.8 7 12.3a7 7 0 0 1-14 0c0-3.7 2.5-5 3.3-7.7 1.5 1.7 2.1 3.5 1.9 5.2C12.3 10.5 13 7 12 2.5Z"
      {...STROKE}
    />
  ),
  /** Gear, the currency cards cost: a cog. */
  gear: (
    <>
      <circle cx="12" cy="12" r="4.2" {...STROKE} />
      <path
        d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"
        {...STROKE}
      />
    </>
  ),
  /** A hidden rogue: an eye struck through. */
  hidden: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" {...STROKE} />
      <circle cx="12" cy="12" r="2.7" {...STROKE} />
      <path d="M4 20.5 20 3.5" {...STROKE} />
    </>
  ),
  /** An injury in play (Sprained Ankle): a bandage. */
  injury: (
    <>
      <rect x="1.5" y="7" width="21" height="10" rx="5" transform="rotate(-45 12 12)" {...STROKE} />
      <rect x="9" y="9" width="6" height="6" rx="1" transform="rotate(-45 12 12)" />
    </>
  ),
  /** An ally travelling with a rogue (Barlo): a figure with a plus. */
  ally: (
    <>
      <circle cx="8.5" cy="7.2" r="3.6" {...STROKE} />
      <path d="M2 21c0-4 2.9-7 6.5-7s6.5 3 6.5 7M19 7.5v7M15.5 11h7" {...STROKE} />
    </>
  ),
  /** Every rogue together: three figures. */
  everyone: (
    <>
      <circle cx="12" cy="7" r="3.2" {...STROKE} />
      <path d="M6.5 20c0-4 2.4-6.6 5.5-6.6s5.5 2.6 5.5 6.6" {...STROKE} />
      <path d="M5.2 6.2a2.6 2.6 0 0 0 0 5M1.5 18c0-2.2.8-3.9 2.3-4.9" {...STROKE} />
      <path d="M18.8 6.2a2.6 2.6 0 0 1 0 5M22.5 18c0-2.2-.8-3.9-2.3-4.9" {...STROKE} />
    </>
  ),
  /** Sparing lives: a heart, in outline. */
  life: (
    <path
      d="M12 20S3.5 14.8 3.5 9C3.5 6.3 5.5 4.5 7.8 4.5c1.7 0 3.3 1 4.2 2.6.9-1.6 2.5-2.6 4.2-2.6 2.3 0 4.3 1.8 4.3 4.5C20.5 14.8 12 20 12 20Z"
      {...STROKE}
    />
  ),
  /** Justice done: a pair of scales. */
  justice: (
    <path
      d="M12 3v17.5M7.5 20.5h9M4.5 6.5h15M5 6.5 2 13.5a3.2 3.2 0 0 0 6 0ZM19 6.5l-3 7a3.2 3.2 0 0 0 6 0Z"
      {...STROKE}
    />
  ),
  /** An objective with no glyph of its own: a flag. */
  objective: <path d="M5.5 21V3.5h12.5l-3 4.5 3 4.5H5.5" {...STROKE} />,
  /** The players who hold a rogue's seat: a figure. */
  player: (
    <>
      <circle cx="12" cy="7.5" r="3.8" {...STROKE} />
      <path d="M4.5 21c0-4.2 3.4-7.3 7.5-7.3s7.5 3.1 7.5 7.3" {...STROKE} />
    </>
  ),
  /** A dead rogue: a skull. */
  dead: (
    <>
      <path d="M5 17v-5.7a7 7 0 0 1 14 0V17l-2 1v3.5H7V18Z" {...STROKE} />
      <circle cx="9.2" cy="12.3" r="1.7" />
      <circle cx="14.8" cy="12.3" r="1.7" />
    </>
  ),
  /** A rogue who escaped: out through a door. */
  escaped: (
    <>
      <path d="M13.5 3.5h-9v17h9" {...STROKE} />
      <path d="M9.5 12h12M17.5 8l4 4-4 4" {...STROKE} />
    </>
  ),
  /** The Alarm. */
  alarm: (
    <path d="M12 2.5a1.5 1.5 0 0 1 1.5 1.5v.6A6 6 0 0 1 18 10.5V15l2 2.5v1H4v-1L6 15v-4.500A6 6 0 0 1 10.5 4.600V4A1.500 1.500 0 0 1 12 2.500ZM9.800 20h4.400a2.200 2.200 0 0 1-4.400 0Z" />
  ),
  /** A card to be replaced: two arrows going round. */
  swap: (
    <path
      d="M4.5 9.500A8 8 0 0 1 19 8M19 3.500V8h-4.500M19.500 14.500A8 8 0 0 1 5 16M5 20.500V16h4.500"
      {...STROKE}
    />
  ),
  /** A rogue who held their turn, and is still to act: an hourglass. */
  held: (
    <path
      d="M5.5 3h13M5.5 21h13M7.5 3v3.5L12 12l4.5-5.5V3M7.5 21v-3.5L12 12l4.5 5.5V21"
      {...STROKE}
    />
  ),
  /** A bug to report: Lucide's bug icon (ISC), drawn as Lucide draws it. */
  bug: (
    <path
      d="M12 20v-9M14 7a4 4 0 0 1 4 4v3a6 6 0 0 1-12 0v-3a4 4 0 0 1 4-4zM14.12 3.88 16 2M21 21a4 4 0 0 0-3.81-4M21 5a4 4 0 0 1-3.55 3.97M22 13h-4M3 21a4 4 0 0 1 3.81-4M3 5a4 4 0 0 0 3.55 3.97M6 13H2M8 2l1.88 1.88M9 7.13V6a3 3 0 1 1 6 0v1.13"
      {...STROKE}
      strokeWidth={2}
    />
  ),
  /** The log: a clock running back. */
  turnLeft: <path d="M15 4 7 12l8 8" {...STROKE} />,

  turnRight: <path d="m9 4 8 8-8 8" {...STROKE} />,

  log: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5V9h4.5M12 8v4.3l2.8 1.9" {...STROKE} />,
  /** Picking a lock, as an action: three lockpicks side by side, each with its own tip. */
  lockpick: (
    <>
      <path
        d="M4.5 15v6M12 15v6M19.5 15v6"
        fill="none"
        stroke="currentColor"
        strokeWidth="4.8"
        strokeLinecap="round"
      />
      <path
        d="M4.5 14V3.500q0-1.8 2.7-1.300M12 14V9.500l-2-2 2-2-2-2 2-2M19.5 14V2.200h-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  /** Sneaking, as an action: a hooded figure. */
  sneak: (
    <>
      <path
        fillRule="evenodd"
        d="M12 1.8C7.4 3.8 5 8 5 12.6L2.4 21.8h19.2L19 12.6C19 8 16.6 3.8 12 1.8ZM12 7.2c2.9 1.3 4.2 3.6 4.2 6.2 0 2.9-1.8 4.9-4.2 5.6-2.4-.7-4.2-2.7-4.2-5.6 0-2.6 1.3-4.9 4.2-6.200Z"
      />
      <path d="M9 12.300l2.3 1.100M15 12.300l-2.3 1.1" {...STROKE} strokeWidth="1.7" />
    </>
  ),
  /** What a card is, on its type line: an event, */
  event: <path d="M12 1.5 14.6 9.4 22.5 12 14.6 14.6 12 22.5 9.4 14.6 1.5 12 9.4 9.4Z" />,
  /** an item (an ally's is above), */
  item: (
    <>
      <path d="M8.5 7.5V5.8a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.7" {...STROKE} />
      <path
        fillRule="evenodd"
        d="M4.5 7h15a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM10 11v3.4h4V11Z"
      />
    </>
  ),
  /** an enemy, */
  enemy: (
    <path
      fillRule="evenodd"
      d="M12 2C6.8 2 4 5.8 4 11v8l5 3v-7H6.8v-3h10.4v3H15v7l5-3v-8c0-5.2-2.8-9-8-9Z"
    />
  ),
  /** a danger, */
  danger: (
    <path
      fillRule="evenodd"
      d="M12 2.2 23 21.5H1ZM10.7 9l.5 6h1.6l.5-6ZM12 16.5a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z"
    />
  ),
  /** a room. */
  room: (
    <path
      fillRule="evenodd"
      d="M4 22V10.5a8 8 0 0 1 16 0V22ZM15.2 13a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Z"
    />
  ),
  /** An enemy's Awareness. */
  awareness: (
    <>
      <path d="M2 12S5.8 5.5 12 5.5 22 12 22 12 18.2 18.5 12 18.5 2 12 2 12Z" {...STROKE} />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  /** A card that costs no action. */
  fast: <path d="M14.5 1 4 14h6.5L8.5 23 20 9.5h-7Z" />,
  /** The game menu, on a touch screen. */
  menu: <path d="M4 6.5h16M4 12h16M4 17.5h16" {...STROKE} />,
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name }: { name: GlyphName }) {
  return (
    <svg className="r-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
