import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHold, HOLD_MS, HOLD_SHOWS_MS } from "./hold.ts";
import { MenuItem } from "./kit.tsx";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function held() {
  const done = vi.fn();
  let filling = false;
  const hold = createHold((on) => {
    filling = on;
  }, done);
  return { hold, done, filling: () => filling };
}

describe("a long press", () => {
  it("shows no bar for a click, which stays a press", () => {
    const { hold, done, filling } = held();
    hold.press();
    vi.advanceTimersByTime(HOLD_SHOWS_MS - 1);
    expect(filling()).toBe(false);
    hold.letGo();
    vi.advanceTimersByTime(5000);
    expect(filling()).toBe(false);
    expect(hold.wasPress()).toBe(true);
    expect(done).not.toHaveBeenCalled();
  });

  it("let go once the bar shows, does nothing, and is no press either", () => {
    const { hold, done, filling } = held();
    hold.press();
    vi.advanceTimersByTime(HOLD_SHOWS_MS);
    expect(filling()).toBe(true);
    vi.advanceTimersByTime(HOLD_MS - HOLD_SHOWS_MS - 1);
    hold.letGo();
    expect(filling()).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(done).not.toHaveBeenCalled();
    expect(hold.wasPress()).toBe(false);
    // The next press starts afresh.
    hold.press();
    hold.letGo();
    expect(hold.wasPress()).toBe(true);
  });

  it("does its thing once, at the end, however long it's held after", () => {
    const { hold, done, filling } = held();
    hold.press();
    vi.advanceTimersByTime(HOLD_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(filling()).toBe(false);
    vi.advanceTimersByTime(5000);
    hold.letGo();
    expect(done).toHaveBeenCalledTimes(1);
    expect(hold.wasPress()).toBe(false);
  });

  it("has its bar only on a row that can be held", () => {
    const row = (props: ComponentProps<typeof MenuItem>) =>
      renderToStaticMarkup(createElement(MenuItem, props));
    expect(row({ children: "K7QM", onLongPress: () => {} })).toContain('class="r-hold"');
    expect(row({ children: "K7QM" })).not.toContain("r-hold");
  });
});
