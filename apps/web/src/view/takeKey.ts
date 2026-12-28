/**
 * What on screen can be picked up: a view puts `data-take` on it, holding this
 * key, and the pointer's one listener (`input/useTaking.ts`) reads it back.
 */
import type { Uid } from "@rogues/engine";
import type { Source } from "../ui/acting.ts";
import type { BasicAction } from "../ui/basicActions.ts";

export const takeKey = {
  key(source: Source): string {
    switch (source.kind) {
      case "card":
        return `card:${source.card}`;
      case "action":
        return `action:${source.rogue}:${source.action}`;
      case "ability":
      case "rogue":
      case "deck":
        return `${source.kind}:${source.rogue}`;
    }
  },
  /** What an element is part of that can be picked up; null for anything else. */
  source(el: Element): Source | null {
    const key = el.closest("[data-take]")?.getAttribute("data-take");
    if (!key) return null;
    const at = key.indexOf(":");
    const kind = key.slice(0, at);
    const id = key.slice(at + 1);
    switch (kind) {
      case "card":
        return { kind, card: Number(id) as Uid };
      case "action": {
        const [rogue = "", action] = id.split(":");
        return { kind, rogue, action: action as BasicAction };
      }
      case "ability":
      case "rogue":
      case "deck":
        return { kind, rogue: id };
      default:
        return null;
    }
  },
};
