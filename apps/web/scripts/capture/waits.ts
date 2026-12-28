/** What a clip can wait for on screen, looking on every frame so its caption changes with it. */
import type { Director } from "./director.ts";

// Every step passes by itself, so a phase with many of them takes a while.
const FRAMES = { polling: "raf", timeout: 90_000 } as const;

/** Waits for the lit phase in the round strip to be this one. */
export const reaches = async (d: Director, phase: string) => {
  await d.page.waitForFunction(
    (id) => document.querySelector(`.r-strip [data-phase="${id}"][data-step="now"]`) !== null,
    phase,
    FRAMES,
  );
};

/** Waits for this card to stand beside the "now" box. */
export const stands = async (d: Director, name: string) => {
  await d.page.waitForFunction(
    (t) => {
      const card = document.querySelector<HTMLElement>(".r-now-card");
      // Names on cards have soft hyphens.
      const text = card?.textContent?.replaceAll("\u00ad", "");
      return card?.style.visibility !== "hidden" && text?.includes(t);
    },
    name,
    FRAMES,
  );
};
