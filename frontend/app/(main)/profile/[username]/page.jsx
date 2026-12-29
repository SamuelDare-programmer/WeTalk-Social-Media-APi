import { Suspense } from "react";
import Profile from "../../../../src/views/Profile";

function ProfileFallback() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div
        role="status"
        aria-label="Loading profile"
        className="size-8 rounded-full border-2 border-border-default border-t-brand-primary animate-spin"
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ProfileFallback />}>
      <Profile />
    </Suspense>
  );
}
