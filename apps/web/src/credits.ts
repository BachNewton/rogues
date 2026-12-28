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
    author: "Gustave Doré (scan: Wikimedia Commons)",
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
    name: "Early Poems of William Morris",
    what: "Jailbreak's picture in the storybook",
    author: "Florence Harrison, 1914 (scan: Wikimedia Commons)",
    licence: "Public domain",
    url: "https://commons.wikimedia.org/wiki/File:Early_poems_of_William_Morris_-_Florence_Harrison_color_plate_to_page_182.jpg",
  },
];
