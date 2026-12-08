import { type Context, createContext, useContext, useEffect } from "react";
import { createPortal } from "react-dom";

/**
 * A place in the app shell (outside the scrolling page) that a page can fill: the shell
 * passes the element, or null where the slot isn't shown, and learns whether it's filled.
 */
type ShellSlotValue = {
  node: HTMLElement | null;
  setShown: (shown: boolean) => void;
};
type ShellSlot = Context<ShellSlotValue | null>;

/** A page's main action (Start shopping), joined to the top of the phone dock as one panel. */
export const DockActionSlot: ShellSlot = createContext<ShellSlotValue | null>(null);

/**
 * The page's back link, in the shell's fixed header on phone pages without the dock (a
 * recipe, its form), so a way out stays in reach however far down you've scrolled.
 */
export const HeaderBackSlot: ShellSlot = createContext<ShellSlotValue | null>(null);

/** Whether the shell shows this slot on the current page. */
export function useHasShellSlot(slot: ShellSlot) {
  return Boolean(useContext(slot)?.node);
}

/** Renders its children into the slot, or nothing where the shell doesn't show it. */
export function ShellSlotFill({ slot, children }: { slot: ShellSlot; children: React.ReactNode }) {
  const value = useContext(slot);
  const node = value?.node ?? null;
  const setShown = value?.setShown;

  useEffect(() => {
    if (!node || !setShown) return;
    setShown(true);
    return () => setShown(false);
  }, [node, setShown]);

  return node ? createPortal(children, node) : null;
}
