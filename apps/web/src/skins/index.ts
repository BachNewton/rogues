/**
 * Skins. A skin is a stylesheet that sets the `--r-*` tokens under
 * `[data-skin="<id>"]`, and may restyle any `r-*` part under the same selector.
 * Layout lives in `base/`, a stylesheet per part of the UI, which base.css
 * imports in cascade order; it never changes per skin. Every skin must keep the
 * class colours (`--r-class-*`).
 */
import "@fontsource/bebas-neue/400.css";
import "./base.css";
import "./null.css";
import "./clean.css";
import "./clean-dark.css";

export const SKINS = [
  { id: "clean-dark", name: "Clean Dark" },
  { id: "clean", name: "Clean" },
  { id: "null", name: "Null" },
] as const;

/** The skin a new player gets, and the fallback for an unknown one. */
export const DEFAULT_SKIN = "clean-dark";

export function skinExists(id: string): boolean {
  return SKINS.some((s) => s.id === id);
}
