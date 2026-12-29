import { Suspense } from "react";
import EditProfile from "../../../src/views/EditProfile";

function EditProfileFallback() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div
        role="status"
        aria-label="Loading profile editor"
        className="size-8 rounded-full border-2 border-border-default border-t-brand-primary animate-spin"
      />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<EditProfileFallback />}>
      <EditProfile />
    </Suspense>
  );
}
