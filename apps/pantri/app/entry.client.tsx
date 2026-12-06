import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { HydratedRouter } from "react-router/dom";

import { installClientErrorReporting, reportClientError } from "~/lib/report-client-errors";

installClientErrorReporting();

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter />
    </StrictMode>,
    {
      onUncaughtError: (error, info) => {
        reportClientError("react-uncaught", error, info.componentStack);
        console.error(error);
      },
      onCaughtError: (error, info) => {
        reportClientError("react-caught", error, info.componentStack);
        console.error(error);
      },
      onRecoverableError: (error, info) => {
        reportClientError("react-recoverable", error, info.componentStack);
      },
    },
  );
});
