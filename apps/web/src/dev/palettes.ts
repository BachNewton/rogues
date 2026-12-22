/**
 * Dev only: the sets of class and rogue colours to choose between, each a
 * full set of the tokens `look.css` gives. The isolation route's `Colours`
 * draws one over the game's own components.
 */
export interface Palette {
  about: string;
  tokens: Record<`--r-${string}`, string>;
}

export const PALETTES: Record<string, Palette> = {
  violet: {
    about:
      "Mage in violet. The four classes and the four rogues are as they were; Whisper is sky, Grav is orange.",
    tokens: {
      "--r-class-mastermind": "#2f62c8",
      "--r-class-brute": "#c4352c",
      "--r-class-burglar": "#23874a",
      "--r-class-grifter": "#d49b17",
      "--r-class-mage": "#7339af",
      "--r-class-neutral": "#7c8592",
      "--r-rogue-spider": "#37c0ad",
      "--r-rogue-lydia": "#ec7fae",
      "--r-rogue-zara": "#cad94e",
      "--r-rogue-falo": "#b48cff",
      "--r-rogue-whisper": "#62bbf5",
      "--r-rogue-grav": "#f49752",
    },
  },
  teal: {
    about:
      "Mage in teal. The classes a touch calmer; the six rogues evenly round the wheel, all as light as each other.",
    tokens: {
      "--r-class-mastermind": "#325cbd",
      "--r-class-brute": "#ba3728",
      "--r-class-burglar": "#2f8543",
      "--r-class-grifter": "#d59224",
      "--r-class-mage": "#047781",
      "--r-class-neutral": "#7c8592",
      "--r-rogue-spider": "#5ed7b5",
      "--r-rogue-lydia": "#f99dc6",
      "--r-rogue-zara": "#bec667",
      "--r-rogue-falo": "#ccabfe",
      "--r-rogue-whisper": "#80c5ff",
      "--r-rogue-grav": "#f9a870",
    },
  },
  plum: {
    about: "Mage in plum. Each rogue is a mix of their two classes, made light.",
    tokens: {
      "--r-class-mastermind": "#2f62c8",
      "--r-class-brute": "#c0392b",
      "--r-class-burglar": "#23874a",
      "--r-class-grifter": "#d49b17",
      "--r-class-mage": "#97297b",
      "--r-class-neutral": "#7c8592",
      "--r-rogue-spider": "#a39ef9",
      "--r-rogue-lydia": "#bddd66",
      "--r-rogue-zara": "#e8cf83",
      "--r-rogue-falo": "#4dcbc4",
      "--r-rogue-whisper": "#da92e6",
      "--r-rogue-grav": "#fda578",
    },
  },
};
