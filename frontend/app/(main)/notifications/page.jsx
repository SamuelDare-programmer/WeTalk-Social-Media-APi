import { Suspense } from "react";
import Notifications from "../../../src/views/Notifications";

function NotificationsFallback() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div
        role="status"
        aria-label="Loading notifications"
        className="size-8 rounded-full border-2 border-border-default border-t-brand-primary animate-spin"
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<NotificationsFallback />}>
      <Notifications />
    </Suspense>
  );
}
