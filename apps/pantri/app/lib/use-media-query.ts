import { useSyncExternalStore } from "react";

/** The `lg` breakpoint: the desktop layouts start here. */
export const DESKTOP_QUERY = "(min-width: 1024px)";

/** Live result of a CSS media query; false on the server and before hydration. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function useIsDesktop(): boolean {
  return useMediaQuery(DESKTOP_QUERY);
}
