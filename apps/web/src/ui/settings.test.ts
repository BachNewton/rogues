import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  SPEED,
  scaled,
  speedLabel,
  useSettings,
  VOLUME,
  validSpeed,
  validVolume,
  volumeLabel,
} from "./settings.ts";

const SRC = join(import.meta.dirname, "..");

/** Every file under a folder with one of these endings. */
function files(dir: string, endings: string[]): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path, endings);
    return endings.some((ending) => entry.name.endsWith(ending)) ? [path] : [];
  });
}

/** A call's arguments, as text, from just after its opening bracket: split at the commas that are its own. */
function argumentsFrom(text: string, start: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let from = start;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "{" || c === "[") depth++;
    else if (c === ")" || c === "}" || c === "]") {
      if (depth === 0) return [...args, text.slice(from, i).trim()].filter((a) => a !== "");
      depth--;
    } else if (c === "," && depth === 0) {
      args.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  return args;
}

afterEach(() => useSettings.getState().setGameSpeed(SPEED.normal));

describe("game speed", () => {
  it("starts as designed, and reads as the player would say it", () => {
    expect(useSettings.getState().gameSpeed).toBe(1);
    expect(speedLabel(1)).toBe("1×");
    expect(speedLabel(1.25)).toBe("1.25×");
  });

  it("keeps to the slider's range and steps, whatever it's given", () => {
    expect(validSpeed(0.1)).toBe(0.5);
    expect(validSpeed(9)).toBe(3);
    expect(validSpeed(1.3)).toBe(1.25);
    expect(validSpeed("fast")).toBe(1);
    expect(validSpeed(Number.NaN)).toBe(1);
  });

  it("moves a step at a time and stops at either end", () => {
    const { stepGameSpeed } = useSettings.getState();
    stepGameSpeed(1);
    expect(useSettings.getState().gameSpeed).toBe(1.25);
    stepGameSpeed(20);
    expect(useSettings.getState().gameSpeed).toBe(3);
    stepGameSpeed(-20);
    expect(useSettings.getState().gameSpeed).toBe(0.5);
  });

  it("scales a duration: twice the speed, half the time", () => {
    expect(scaled(400)).toBe(400);
    useSettings.getState().setGameSpeed(2);
    expect(scaled(400)).toBe(200);
    useSettings.getState().setGameSpeed(0.5);
    expect(scaled(400)).toBe(800);
  });
});

describe("the sound", () => {
  afterEach(() => useSettings.getState().setVolume(VOLUME.normal));

  it("is on as the game starts, and reads as the player would say it", () => {
    expect(useSettings.getState()).toMatchObject({ volume: 0.7, muted: false });
    expect(volumeLabel({ volume: 0.7, muted: false })).toBe("70%");
    expect(volumeLabel({ volume: 0.7, muted: true })).toBe("Muted");
  });

  it("keeps to the slider's range and steps, whatever it's given", () => {
    expect(validVolume(-1)).toBe(0);
    expect(validVolume(4)).toBe(1);
    expect(validVolume(0.34)).toBe(0.3);
    expect(validVolume("loud")).toBe(0.7);
  });

  it("keeps its volume while muted, and is heard again once the volume is changed", () => {
    const { toggleMuted, stepVolume } = useSettings.getState();
    toggleMuted();
    expect(useSettings.getState()).toMatchObject({ volume: 0.7, muted: true });
    stepVolume(1);
    expect(useSettings.getState()).toMatchObject({ volume: 0.8, muted: false });
  });
});

describe("every duration goes through the speed", () => {
  it("in the stylesheets: no transition or animation names a time but in --r-ms", () => {
    const bare: string[] = [];
    for (const path of files(join(SRC, "styles"), [".css"])) {
      const css = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [declaration] of css.matchAll(/(?:animation|transition)[a-z-]*\s*:[^;}]*/g)) {
        // What's left once every scaled duration is taken out must hold no time.
        const rest = declaration.replace(/calc\([^;]*?var\(--r-ms\)\)/g, "");
        if (/(?<![\w.-])\d*\.?\d+m?s\b/.test(rest)) bare.push(`${path}: ${declaration.trim()}`);
      }
    }
    expect(bare).toEqual([]);
  });

  it("in scripts: every animation's duration and delay, and every timer but the ones for input, is scaled", () => {
    // Timers that aren't for show: how long a press is held, how long the pointer rests on a thing before its card shows, and tidying up after a download.
    const notForShow = ["HOLD_SHOWS_MS", "HOLD_MS", "rest", "1000"];
    const bare: string[] = [];
    const sources = files(SRC, [".ts", ".tsx"]).filter((path) => !/\.test\.tsx?$/.test(path));
    for (const path of sources) {
      const code = readFileSync(path, "utf8");
      for (const match of code.matchAll(/\b(duration|delay):\s*([^,}\n]+)/g)) {
        const value = (match[2] ?? "").trim();
        if (!value.startsWith("scaled(")) bare.push(`${path}: ${match[0].trim()}`);
      }
      for (const match of code.matchAll(/\bsetTimeout\(/g)) {
        const delay = argumentsFrom(code, (match.index ?? 0) + match[0].length).at(-1) ?? "";
        if (!delay.startsWith("scaled(") && !notForShow.includes(delay)) {
          bare.push(`${path}: setTimeout(…, ${delay})`);
        }
      }
    }
    expect(bare).toEqual([]);
  });
});
