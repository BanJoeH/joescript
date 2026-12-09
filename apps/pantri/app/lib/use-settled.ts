import { useEffect, useState } from "react";

function isThenable<T>(value: unknown): value is PromiseLike<T> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PromiseLike<T>).then === "function"
  );
}

/**
 * A loader value that may still be on its way (a streamed promise): undefined until it
 * lands, then the value. A plain value comes straight back. While a newer promise for the
 * same `key` is on its way (the page revalidating), the last value stays; a new key (another
 * recipe) starts empty. A promise that fails leaves it as it was.
 */
export function useSettled<T>(value: T | PromiseLike<T>, key: string): T | undefined {
  const [settled, setSettled] = useState<{ key: string; value: T } | null>(null);

  useEffect(() => {
    if (!isThenable<T>(value)) return;
    let live = true;
    value.then(
      (result) => {
        if (live) setSettled({ key, value: result });
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [value, key]);

  if (!isThenable<T>(value)) return value;
  return settled?.key === key ? settled.value : undefined;
}
