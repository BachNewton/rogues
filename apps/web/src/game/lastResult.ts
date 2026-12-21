/** The test an answer resolved, read from the events it logged: what the Resolution panel shows as the result. */
import type { GameEvent, SkillTest, TestResult } from "@rogues/engine";

/** A test the last answer resolved, as the engine logged it, and what followed it. */
export interface LastResult {
  test: SkillTest;
  result: TestResult;
  /** The events the same answer logged after the test resolved: its effects. */
  effects: GameEvent[];
}

/** The last test resolved in the events an answer logged, with the events after it. */
export function resultIn(events: GameEvent[]): LastResult | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e?.type === "testResolved") {
      return { test: e.test, result: e.result, effects: events.slice(i + 1) };
    }
  }
  return null;
}
