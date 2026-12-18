import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { capitalizeFirst } from "~/lib/display-case";

/**
 * An ingredient's full line (amount, unit, notes) in a small popup beside what was
 * tapped: an ingredient in a step, or an ingredient cell in the chart. Closes on a
 * tap elsewhere or Escape.
 */
export function IngredientQuantityTooltip({
  anchor,
  label,
  onClose,
}: {
  anchor: HTMLElement;
  label: string;
  onClose: () => void;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    function updatePosition() {
      const tooltip = tooltipRef.current;
      if (!tooltip) return;

      const rect = anchor.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();
      const gap = 8;
      const padding = 12;

      let top = rect.top - tipRect.height - gap;
      if (top < padding) {
        top = rect.bottom + gap;
      }

      let left = rect.left + rect.width / 2 - tipRect.width / 2;
      left = Math.min(Math.max(left, padding), window.innerWidth - tipRect.width - padding);

      setPosition({ top, left });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchor]);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (anchor.contains(target) || tooltipRef.current?.contains(target)) return;
      onClose();
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchor, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="pointer-events-auto fixed z-50 max-w-[min(18rem,calc(100vw-1.5rem))] rounded-md border border-border bg-card px-3 py-2 text-sm leading-snug text-card-foreground shadow-lg"
      id="ingredient-quantity-tooltip"
      ref={tooltipRef}
      role="tooltip"
      style={{
        top: position?.top ?? -9999,
        left: position?.left ?? -9999,
        visibility: position ? "visible" : "hidden",
      }}
    >
      {capitalizeFirst(label)}
    </div>,
    document.body,
  );
}
