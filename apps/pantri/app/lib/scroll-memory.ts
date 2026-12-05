import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Remembers scroll positions of in-page scroll panes (the home tabs and the
 * shell's main pane). React Router's <ScrollRestoration> only covers the window,
 * and these panes remount at the top when you come back to a page.
 *
 * Positions live in sessionStorage so they also survive pull-to-refresh reloads.
 */
const STORAGE_KEY = "pantri:scroll-positions";
const MAX_ENTRIES = 50;
/** Frames to keep retrying a restore while the list is still laying out. */
const RESTORE_FRAMES = 10;

let memory: Map<string, number> | null = null;

function load(): Map<string, number> {
  if (memory) return memory;
  memory = new Map();
  try {
    const raw = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (Array.isArray(parsed)) {
      for (const entry of parsed) {
        if (
          Array.isArray(entry) &&
          typeof entry[0] === "string" &&
          typeof entry[1] === "number" &&
          Number.isFinite(entry[1])
        ) {
          memory.set(entry[0], entry[1]);
        }
      }
    }
  } catch {
    // Unreadable storage: start empty.
  }
  return memory;
}

function persist() {
  if (!memory || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...memory]));
  } catch {
    // Storage full or blocked: positions still work for this page load.
  }
}

export function readScrollPosition(key: string): number {
  return load().get(key) ?? 0;
}

export function saveScrollPosition(key: string, top: number) {
  const positions = load();
  positions.delete(key);
  if (top > 0) positions.set(key, Math.round(top));
  // Keep the newest entries only.
  while (positions.size > MAX_ENTRIES) {
    const oldest = positions.keys().next().value;
    if (oldest === undefined) break;
    positions.delete(oldest);
  }
  persist();
}

/** Test helper. */
export function resetScrollMemoryForTests() {
  memory = null;
  if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(STORAGE_KEY);
}

/** Set scrollTop, retrying for a few frames until the content is tall enough. */
export function restoreScroll(element: HTMLElement, top: number) {
  if (top <= 0) {
    element.scrollTop = 0;
    return () => {};
  }
  let frames = 0;
  let raf = 0;
  const attempt = () => {
    element.scrollTop = top;
    const reached = Math.abs(element.scrollTop - top) < 2;
    if (reached || frames >= RESTORE_FRAMES) return;
    frames += 1;
    raf = requestAnimationFrame(attempt);
  };
  attempt();
  return () => cancelAnimationFrame(raf);
}

/**
 * Ref callback for a scroll pane whose position should be remembered under `key`.
 * Pass `null` to stop remembering (e.g. while a pane is not keyed to a page).
 */
export function useRememberedScroll(key: string | null) {
  const elementRef = useRef<HTMLElement | null>(null);
  const keyRef = useRef(key);

  const track = useCallback((element: HTMLElement | null, nextKey: string | null) => {
    if (!element || !nextKey) return () => {};
    const cancelRestore = restoreScroll(element, readScrollPosition(nextKey));
    // Save from scroll events only. Reading scrollTop at teardown is unreliable:
    // a detached pane reads 0, and a re-keyed pane may already show the next page.
    let latest = element.scrollTop;
    let raf = 0;
    const onScroll = () => {
      latest = element.scrollTop;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        saveScrollPosition(nextKey, latest);
      });
    };
    // A touch or wheel means the user took over: stop fighting them with restores.
    const stopRestore = () => cancelRestore();
    element.addEventListener("scroll", onScroll, { passive: true });
    element.addEventListener("touchstart", stopRestore, { passive: true });
    element.addEventListener("wheel", stopRestore, { passive: true });
    return () => {
      cancelRestore();
      if (raf) {
        cancelAnimationFrame(raf);
        saveScrollPosition(nextKey, latest);
      }
      element.removeEventListener("scroll", onScroll);
      element.removeEventListener("touchstart", stopRestore);
      element.removeEventListener("wheel", stopRestore);
    };
  }, []);

  const cleanupRef = useRef<() => void>(() => {});

  // Re-key the same element (the shell pane outlives page changes). Runs before
  // paint and before the browser reports any scroll clamp from the new content.
  useIsomorphicLayoutEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    cleanupRef.current();
    cleanupRef.current = track(elementRef.current, key);
  }, [key, track]);

  useEffect(() => () => cleanupRef.current(), []);

  return useCallback(
    (element: HTMLElement | null) => {
      if (element === elementRef.current) return;
      cleanupRef.current();
      elementRef.current = element;
      cleanupRef.current = track(element, keyRef.current);
    },
    [track],
  );
}
