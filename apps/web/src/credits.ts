/**
 * Who made the game, how AI was used, and the artists whose work ships with it.
 * Any third-party art added to the game (icons, illustrations, fonts, sounds,
 * music) gets an entry in ART.
 */

/** Shown on the title screen, beside the studio's lockup (`view/Brand.tsx`). The Credits screen is for AI use and third-party work. */
export const PEOPLE = [
  { role: "Game design", name: "Dice" },
  { role: "Engineering", name: "Kyle Hutchinson" },
] as const;

export const AI_USE =
  "The game's code was written with AI, under Kyle's direction. The game design, rules and cards are by Dice.";

export interface ArtCredit {
  /** The work, or the collection it comes from. */
  name: string;
  /** What it is in the game: "Icons", "Font", "Music"… */
  what: string;
  author: string;
  licence: string;
  url: string;
}

export const ART: ArtCredit[] = [
  {
    name: "Bebas Neue",
    what: "The wordmark's font",
    author: "The Bebas Neue Project Authors (Dharma Type)",
    licence: "SIL Open Font License 1.1",
    url: "https://github.com/dharmatype/Bebas-Neue",
  },
  {
    name: "JetBrains Mono",
    what: "The studio's name",
    author: "The JetBrains Mono Project Authors",
    licence: "SIL Open Font License 1.1",
    url: "https://github.com/JetBrains/JetBrainsMono",
  },
  {
    name: "Barlow Condensed",
    what: "The titles on cards",
    author: "The Barlow Project Authors",
    licence: "SIL Open Font License 1.1",
    url: "https://github.com/jpt/barlow",
  },
  {
    name: "Lucide",
    what: "The report button's bug icon",
    author: "Lucide Icons and Contributors",
    licence: "ISC",
    url: "https://lucide.dev/icons/bug",
  },
  {
    name: "game-icons.net",
    what: "Card icons and interface glyphs",
    author: "Lorc, Delapouite and Carl Olsen",
    licence: "CC BY 3.0",
    url: "https://game-icons.net",
  },
  {
    name: "Carceri d'invenzione and Vedute di Roma",
    what: "Room art",
    author: "Giovanni Battista Piranesi (scans: The Metropolitan Museum of Art)",
    licence: "Public domain",
    url: "https://www.metmuseum.org/art/collection/search?q=Piranesi",
  },
  {
    name: "London: A Pilgrimage",
    what: "Room art",
    author: "Gustave Doré (scans: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/Category:London_by_Gustave_Dor%C3%A9",
  },
  {
    name: "London: A Pilgrimage",
    what: "Room art",
    author: "Gustave Doré (scans: Wellcome Collection)",
    licence: "CC BY 4.0",
    url: "https://wellcomecollection.org",
  },
  {
    name: "The Old Closes and Streets of Glasgow",
    what: "Room art",
    author: "Thomas Annan (scans: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/Category:Thomas_Annan",
  },
  {
    name: "Foot Operation",
    what: "The Surgeon's room art",
    author: "School of David Teniers the Younger, 1663 (scan: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/File:Teniers_school_Foot_operation_1663.jpg",
  },
  {
    name: "Witches' Sabbath",
    what: "The Pact Altar's room art",
    author: "Joseph Heintz the Younger (scan: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/File:Witches_Sabbath.jpg",
  },
  {
    name: "Early Poems of William Morris",
    what: "Jailbreak's picture in the storybook",
    author: "Florence Harrison, 1914 (scan: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/File:Early_poems_of_William_Morris_-_Florence_Harrison_color_plate_to_page_182.jpg",
  },
  {
    name: "Early Poems of William Morris",
    what: "The Warrens' picture in the storybook",
    author: "Florence Harrison, 1914 (scan: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/File:Early_poems_of_William_Morris_-_Florence_Harrison_color_plate_to_page_166.jpg",
  },
  {
    name: "Casino Audio and RPG Audio",
    what: "Sounds",
    author: "Kenney",
    licence: "CC0",
    url: "https://kenney.nl/assets/category:Audio",
  },
  {
    name: "Key Twist in lock",
    what: "Sound",
    author: "KieranKeegan",
    licence: "CC0",
    url: "https://freesound.org/people/KieranKeegan/sounds/418846/",
  },
  {
    name: "snd_footsteps_concrete",
    what: "Sound",
    author: "gristi",
    licence: "CC0",
    url: "https://freesound.org/people/gristi/sounds/562192/",
  },
  {
    name: "enkhuizen catholic church",
    what: "Sound",
    author: "odilonmarcenaro",
    licence: "CC0",
    url: "https://freesound.org/people/odilonmarcenaro/sounds/120833/",
  },
  {
    name: "R04-59-Short Bell Tolls",
    what: "Sound",
    author: "craigsmith",
    licence: "CC0",
    url: "https://freesound.org/people/craigsmith/sounds/479985/",
  },
  {
    name: "Knife Slash Spike Trap sharp sound 4",
    what: "Sound",
    author: "rtyrtyrtyrtyrtyrtyrtyrty",
    licence: "CC0",
    url: "https://freesound.org/people/rtyrtyrtyrtyrtyrtyrtyrty/sounds/766480/",
  },
  {
    name: "Sword sound 1",
    what: "Sound",
    author: "Merrick079",
    licence: "CC0",
    url: "https://freesound.org/people/Merrick079/sounds/568170/",
  },
  {
    name: "Sword Hit",
    what: "Sound",
    author: "qubodup",
    licence: "CC0",
    url: "https://freesound.org/people/qubodup/sounds/442769/",
  },
  {
    name: "Crossbow Firing and Hitting Target",
    what: "Sound",
    author: "Ali_6868",
    licence: "CC0",
    url: "https://freesound.org/people/Ali_6868/sounds/384919/",
  },
  {
    name: "Magic Smite",
    what: "Sound",
    author: "spookymodem",
    licence: "CC0",
    url: "https://freesound.org/people/spookymodem/sounds/249819/",
  },
  {
    name: "Arrow Impact",
    what: "Sound",
    author: "Twisted_Euphoria",
    licence: "CC0",
    url: "https://freesound.org/people/Twisted_Euphoria/sounds/205938/",
  },
  {
    name: "Punch_02",
    what: "Sound",
    author: "thefsoundman",
    licence: "CC0",
    url: "https://freesound.org/people/thefsoundman/sounds/118513/",
  },
  {
    name: "Fall Impacts",
    what: "Sound",
    author: "SeanPorio",
    licence: "CC0",
    url: "https://freesound.org/people/SeanPorio/sounds/519262/",
  },
  {
    name: "Sword Impact",
    what: "Sound",
    author: "velcronator",
    licence: "CC0",
    url: "https://freesound.org/people/velcronator/sounds/733887/",
  },
  {
    name: "Stamp",
    what: "Sound",
    author: "kermite607",
    licence: "CC0",
    url: "https://freesound.org/people/kermite607/sounds/362624/",
  },
  {
    name: "tearing paper4",
    what: "Sound",
    author: "keweldog",
    licence: "CC0",
    url: "https://freesound.org/people/keweldog/sounds/181773/",
  },
  {
    name: "Dice Gambling",
    what: "Sound",
    author: "JonCon_Library",
    licence: "CC0",
    url: "https://freesound.org/people/JonCon_Library/sounds/483920/",
  },
];
