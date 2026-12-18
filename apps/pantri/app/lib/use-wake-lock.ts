import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "pantri:keep-screen-on";

function readPreference(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function writePreference(on: boolean) {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(on));
  } catch {
    // Private mode: the choice just isn't remembered.
  }
}

/**
 * "Keep screen on" with the Screen Wake Lock API. The choice is remembered across
 * visits. The browser drops the lock whenever the page is hidden, so it is asked
 * for again when the page comes back, and released when the component unmounts.
 * `supported` is null until mounted (the server can't tell), then whether the API is
 * there: callers draw the control from the start so it doesn't pop in and move the page.
 */
export function useWakeLock() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [enabled, setEnabledState] = useState(false);

  useEffect(() => {
    const available = "wakeLock" in navigator;
    setSupported(available);
    if (!available) return;
    setEnabledState(readPreference());
  }, []);

  useEffect(() => {
    if (!supported || !enabled) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    async function acquire() {
      if (document.visibilityState !== "visible" || (sentinel && !sentinel.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (cancelled) void next.release();
        else sentinel = next;
      } catch {
        // Refused (battery saver, permissions policy): leave the screen to sleep as usual.
      }
    }

    function onVisibilityChange() {
      void acquire();
    }

    void acquire();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void sentinel?.release().catch(() => {});
    };
  }, [supported, enabled]);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    writePreference(on);
  }, []);

  return { supported, enabled, setEnabled };
}
