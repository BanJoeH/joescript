import { useEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";

/**
 * A small count, e.g. how many copies of a recipe are on the menu. It pops when
 * the count goes up (not when the page first shows it).
 */
export function CountBadge({ count, className }: { count: number; className?: string }) {
  const [pops, setPops] = useState(0);
  const previous = useRef(count);

  useEffect(() => {
    if (count > previous.current) setPops((value) => value + 1);
    previous.current = count;
  }, [count]);

  if (count <= 0) return null;
  return (
    <span aria-hidden className={cn(className, pops > 0 && "badge-pop")} key={pops}>
      {count}
    </span>
  );
}
