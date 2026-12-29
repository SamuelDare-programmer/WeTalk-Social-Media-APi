import { Suspense } from "react";
import Relationships from "../../../src/views/Relationships";

function RelationshipsFallback() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div
        role="status"
        aria-label="Loading connections"
        className="size-8 rounded-full border-2 border-border-default border-t-brand-primary animate-spin"
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<RelationshipsFallback />}>
      <Relationships />
    </Suspense>
  );
}
