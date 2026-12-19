/**
 * Skins. A skin is a stylesheet that sets the `--r-*` tokens under
 * `[data-skin="<id>"]`, and may restyle any `r-*` part under the same selector.
 * Layout lives in base.css and never changes per skin. Every skin must keep the
 * class colours (`--r-class-*`).
 */
import "./base.css";
import "./null.css";

export const SKINS = [{ id: "null", name: "Null" }] as const;

export function skinExists(id: string): boolean {
  return SKINS.some((s) => s.id === id);
}
