import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  readScrollPosition,
  resetScrollMemoryForTests,
  restoreScroll,
  saveScrollPosition,
} from "./scroll-memory";

beforeEach(() => resetScrollMemoryForTests());

describe("scroll position memory", () => {
  it("saves and reads positions per key, defaulting to the top", () => {
    expect(readScrollPosition("p1:home:recipes")).toBe(0);
    saveScrollPosition("p1:home:recipes", 640.4);
    saveScrollPosition("p1:home:shopping", 120);
    expect(readScrollPosition("p1:home:recipes")).toBe(640);
    expect(readScrollPosition("p1:home:shopping")).toBe(120);
  });

  it("forgets a position when scrolled back to the top", () => {
    saveScrollPosition("main:abc", 300);
    saveScrollPosition("main:abc", 0);
    expect(readScrollPosition("main:abc")).toBe(0);
  });

  it("keeps only the newest 50 positions", () => {
    for (let i = 0; i < 60; i++) saveScrollPosition(`main:${i}`, 100 + i);
    expect(readScrollPosition("main:0")).toBe(0);
    expect(readScrollPosition("main:9")).toBe(0);
    expect(readScrollPosition("main:10")).toBe(110);
    expect(readScrollPosition("main:59")).toBe(159);
  });
});

describe("restoreScroll", () => {
  let frames: FrameRequestCallback[] = [];

  beforeEach(() => {
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames = [];
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  /** A pane whose scrollTop is clamped to how much content has rendered. */
  function pane(contentHeight: number) {
    const el = { clientHeight: 500, scrollHeight: contentHeight, _top: 0 } as {
      clientHeight: number;
      scrollHeight: number;
      _top: number;
      scrollTop: number;
    };
    Object.defineProperty(el, "scrollTop", {
      get: () => el._top,
      set: (value: number) => {
        el._top = Math.max(0, Math.min(value, el.scrollHeight - el.clientHeight));
      },
    });
    return el;
  }

  function runFrames(count: number) {
    for (let i = 0; i < count && frames.length; i++) frames.shift()?.(0);
  }

  it("restores straight away when the content is already there", () => {
    const el = pane(3000);
    restoreScroll(el as unknown as HTMLElement, 1200);
    expect(el.scrollTop).toBe(1200);
    expect(frames).toHaveLength(0);
  });

  it("retries while the list is still growing", () => {
    const el = pane(900);
    restoreScroll(el as unknown as HTMLElement, 1200);
    expect(el.scrollTop).toBe(400);
    el.scrollHeight = 3000;
    runFrames(1);
    expect(el.scrollTop).toBe(1200);
  });

  it("gives up after a few frames, and can be cancelled", () => {
    const el = pane(900);
    const cancel = restoreScroll(el as unknown as HTMLElement, 1200);
    cancel();
    el.scrollHeight = 3000;
    runFrames(20);
    expect(el.scrollTop).toBe(400);
  });
});
