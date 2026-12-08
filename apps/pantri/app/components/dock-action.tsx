import { createContext, useContext, useEffect } from "react";
import { createPortal } from "react-dom";

type DockActionSlot = {
  node: HTMLElement | null;
  setShown: (shown: boolean) => void;
};

const DockActionContext = createContext<DockActionSlot | null>(null);

export const DockActionProvider = DockActionContext.Provider;

/** Whether the phone dock has room for a page's main action (it's shown on this page). */
export function useHasDockAction() {
  return Boolean(useContext(DockActionContext)?.node);
}

/**
 * A page's main action (Start shopping), joined to the top of the phone dock as one
 * floating panel. Renders nothing without a dock; desktop pages keep their own bar.
 */
export function DockAction({ children }: { children: React.ReactNode }) {
  const slot = useContext(DockActionContext);
  const node = slot?.node ?? null;
  const setShown = slot?.setShown;

  useEffect(() => {
    if (!node || !setShown) return;
    setShown(true);
    return () => setShown(false);
  }, [node, setShown]);

  return node ? createPortal(children, node) : null;
}
