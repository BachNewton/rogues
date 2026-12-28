import { describe, expect, it } from "vitest";
import { HINTS, intentFor, keyHint } from "./keys.ts";

/** What the browser calls the keys whose names on screen aren't a letter. */
const CODES: Record<string, string> = {
  Enter: "Enter",
  Backspace: "Backspace",
  Space: "Space",
  Esc: "Escape",
  "1": "Digit1",
  "2": "Digit2",
  "3": "Digit3",
};

describe("the key a control names", () => {
  it.each(Object.entries(HINTS))("%s: is the one that does it", (intent, { key }) => {
    const code = CODES[key] ?? `Key${key}`;
    const does = intentFor({ code, key, repeat: false });
    expect(does?.type === "act" ? does.action : does?.type).toBe(intent);
  });

  it("is said by a keyboard and mouse alike, and not on touch", () => {
    expect(keyHint("back", "mouse")).toBe(keyHint("back", "keyboard"));
    expect(keyHint("back", "touch")).toBeNull();
  });
});
