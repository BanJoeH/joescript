import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router";

type SidePanelProps = {
  label: string;
  /** Where closing goes: the page underneath. */
  closeTo: string;
  children: React.ReactNode;
};

/**
 * A nested route shown over its parent page: slides in from the right on
 * larger screens, full screen on phones. Closes on ✕, the backdrop or Escape.
 */
export function SidePanel({ label, closeTo, children }: SidePanelProps) {
  const navigate = useNavigate();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = () => navigate(closeTo, { preventScrollReset: true });
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      // Leave Escape to a dialog on top (the ⌘K palette).
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) close();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [navigate, closeTo]);

  const close = () => navigate(closeTo, { preventScrollReset: true });
  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] motion-safe:animate-[fade-in_160ms_ease-out]"
        onClick={close}
      />
      <div
        aria-label={label}
        aria-modal="true"
        className="fixed inset-y-0 right-0 z-50 flex w-full flex-col overflow-y-auto bg-background shadow-[-24px_0_60px_rgba(20,22,26,0.22)] outline-none sm:w-[min(44rem,94vw)] sm:rounded-l-[28px] sm:border-l sm:border-border motion-safe:animate-[panel-in_240ms_cubic-bezier(0.2,0.8,0.2,1)]"
        ref={panel}
        role="dialog"
        tabIndex={-1}
      >
        <div className="sticky top-0 z-10 flex justify-end bg-background/85 px-3 pt-3 pb-1 backdrop-blur">
          <button
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full bg-muted text-foreground hover:bg-accent"
            onClick={close}
            type="button"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </div>
        <div className="px-4 pb-10 sm:px-7">{children}</div>
      </div>
    </>
  );
}
