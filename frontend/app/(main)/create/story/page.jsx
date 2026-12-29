import React, { Suspense } from "react";
import CreateStory from "../../../../src/views/CreateStory";

const PageFallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-label="Loading page">
    <div className="size-8 animate-spin rounded-full border-2 border-border-default border-t-brand-primary" />
  </div>
);

export default function Page() {
  return (
    <Suspense fallback={<PageFallback />}>
      <CreateStory />
    </Suspense>
  );
}
