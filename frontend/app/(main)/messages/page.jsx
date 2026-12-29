import { Suspense } from "react";
import Messages from "../../../src/views/Messages";

function MessagesFallback() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div
        role="status"
        aria-label="Loading messages"
        className="size-8 rounded-full border-2 border-border-default border-t-brand-primary animate-spin"
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<MessagesFallback />}>
      <Messages />
    </Suspense>
  );
}
