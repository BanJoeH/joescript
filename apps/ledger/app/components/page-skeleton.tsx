import { useEffect, useState } from "react";
import { useLocation, useNavigation } from "react-router";

import { cn } from "~/lib/utils";

function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-2xl bg-foreground/[0.07]", className)} />;
}

/** Placeholder for the page being loaded: the dashboard's shape, or a list. */
export function PageSkeleton({ dashboard }: { dashboard: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="flex flex-col gap-6" role="status">
      <div className="flex flex-col gap-2">
        <Bone className="h-7 w-44 rounded-full" />
        <Bone className="h-3 w-64 rounded-full" />
      </div>
      {dashboard ? (
        <>
          <Bone className="h-60 rounded-[20px]" />
          <Bone className="h-10 w-full max-w-[38rem] rounded-full" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((key) => (
              <Bone className="h-28 rounded-[20px]" key={key} />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Bone className="h-72 rounded-[20px]" />
            <Bone className="h-72 rounded-[20px]" />
          </div>
        </>
      ) : (
        <>
          <Bone className="h-10 w-full max-w-[30rem] rounded-full" />
          <div className="flex flex-col divide-y divide-border rounded-[20px] border border-border bg-card px-4">
            {[0, 1, 2, 3, 4, 5].map((key) => (
              <div className="flex items-center gap-3 py-4" key={key}>
                <Bone className="size-8 shrink-0 rounded-full" />
                <div className="flex flex-1 flex-col gap-2">
                  <Bone className="h-3.5 w-2/5 rounded-full" />
                  <Bone className="h-3 w-3/5 rounded-full" />
                </div>
                <Bone className="h-3.5 w-16 rounded-full" />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function section(pathname: string) {
  return pathname.split("/")[1] ?? "";
}

/** True only once `flag` has held for `ms`, so quick loads show nothing. */
function useDelayed(flag: boolean, ms: number) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!flag) {
      setShown(false);
      return;
    }
    const timer = setTimeout(() => setShown(true), ms);
    return () => clearTimeout(timer);
  }, [flag, ms]);
  return shown;
}

/**
 * Loading state for the main column: a thin bar for any slow load, and a
 * placeholder page when moving to another section (not for filters, or the
 * rules panel, which keep the current page in view).
 */
export function usePageLoading() {
  const navigation = useNavigation();
  const location = useLocation();
  const target = navigation.location;
  const loading = navigation.state !== "idle";
  const changingSection =
    navigation.state === "loading" &&
    target !== undefined &&
    navigation.formMethod === undefined &&
    section(target.pathname) !== section(location.pathname);
  return {
    busy: useDelayed(loading, 150),
    skeleton: useDelayed(changingSection, 150)
      ? { dashboard: section(target?.pathname ?? "") === "" }
      : null,
  };
}

export function ProgressBar() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden"
    >
      <div className="h-full w-2/5 bg-foreground/70 motion-safe:animate-[progress_1.1s_ease-in-out_infinite]" />
    </div>
  );
}
